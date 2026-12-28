/**
 * HTTP routes over the Postgres repository (mounted at /api/v2).
 *
 * The router never trusts a uid from the URL or body for who is asking. The caller is built from
 * the verified session by `resolveSession` and `loadCaller`, and every repository function checks
 * it. Feedback is the one route a signed-out visitor may use, under a guest id.
 */
import express, { Router, type Request, type Response, type NextFunction } from 'express';
import type { Pool } from 'pg';
import { AccessDenied, InvalidInput, type Caller, isAnyStaff } from '../repo/access';
import { loadCaller, type SessionFacts } from '../repo/ops';
import * as social from '../repo/social';
import * as gameLogs from '../repo/gameLogs';
import * as content from '../repo/content';
import * as users from '../repo/users';
import * as stats from '../repo/stats';
import * as live from '../repo/liveDocs';

/** Returns the verified session for a request, or null when the visitor is signed out. */
export type SessionResolver = (req: Request) => (SessionFacts & { uid: string }) | null;

const caller = (res: Response): Caller => res.locals.caller as Caller;
const param = (req: Request, name: string): string => String(req.params[name]);
const idParam = (req: Request, name: string): number => {
  const n = Number(req.params[name]);
  if (!Number.isInteger(n) || n < 1) throw new InvalidInput(`${name} must be a positive integer`);
  return n;
};
const body = (req: Request): Record<string, unknown> => (req.body && typeof req.body === 'object' ? req.body : {});

type Handler = (req: Request, res: Response) => Promise<void>;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

/** Maps repository and database errors to HTTP status codes without leaking internals. */
export function apiErrorStatus(err: unknown): { status: number; error: string } {
  if (err instanceof AccessDenied) return { status: 403, error: 'permission denied' };
  if (err instanceof InvalidInput) return { status: 400, error: err.message };
  if (err instanceof stats.TooSoon) return { status: 429, error: err.message };
  if (err instanceof stats.NotFound) return { status: 404, error: err.message };
  if (err instanceof live.Conflict) return { status: 409, error: 'conflict' };
  if (err instanceof live.NotFoundDoc) return { status: 404, error: 'not found' };
  const code = (err as { code?: string })?.code;
  if (code === '23505') return { status: 409, error: 'already exists' };
  if (code === '23503') return { status: 404, error: 'not found' };
  if (code === '23514' || (typeof code === 'string' && code.startsWith('22'))) return { status: 400, error: 'invalid value' };
  return { status: 500, error: 'server error' };
}

/** Tells subscribers a room changed. Payloads carry ids only; clients read the data through the API. */
export type Publisher = (room: string, event: string, payload: unknown) => void;

/** Returns the guest id a signed-out visitor's guest token proves, or null. */
export type GuestResolver = (req: Request) => string | null;

/** Whether a signed-in player is staff in the main staff list (Postgres staff table aside). */
export type StaffCheck = (uid: string) => Promise<boolean>;

const LIST_SHARED_MS = 1000;

/**
 * The two lists everybody browses: open games marked public, and games being played. Neither
 * depends on who asks (a player's own private game is not something to browse). Any other list
 * is answered for the person asking.
 */
function isBrowseList(q: live.LiveQuery): boolean {
  if (q?.collection !== 'online_matches' || q.afterPath !== undefined || !Array.isArray(q.where)) return false;
  const status = q.where.find((w) => Array.isArray(w) && w[0] === 'status' && (w[1] === '==' || w[1] === 'in'));
  if (!status || !q.where.every((w) => Array.isArray(w) && (w[0] === 'status' || w[0] === 'visibility'))) return false;
  const isPublic = q.where.some((w) => w[0] === 'visibility' && w[1] === '==' && w[2] === 'public');
  return isPublic || !JSON.stringify(status[2] ?? null).includes('waiting');
}

export function createApiRouter(opts: {
  pool: Pool; resolveSession: SessionResolver; resolveGuest?: GuestResolver; isStaff?: StaffCheck; ready?: Promise<boolean>; publish?: Publisher;
}): Router {
  const { pool, resolveSession, ready } = opts;
  const publish: Publisher = opts.publish ?? (() => undefined);
  const router = Router();
  router.use(express.json({ limit: '64kb' }));

  // Requests wait for startup migrations. If they failed, answer 503 rather than fail on missing tables.
  router.use(async (_req, res, next) => {
    if (ready && !(await ready)) return res.status(503).json({ error: 'database not ready' });
    next();
  });

  // Session for every request. Routes that need a signed-in caller call requireCaller.
  router.use(async (req, res, next) => {
    try {
      const session = resolveSession(req);
      res.locals.caller = session ? await loadCaller(pool, session.uid, session) : null;
      res.locals.guestUid = session ? null : (opts.resolveGuest?.(req) ?? null);
      next();
    } catch (err) {
      next(err);
    }
  });

  const requireCaller = (req: Request, res: Response, next: NextFunction) => {
    if (!res.locals.caller) return res.status(401).json({ error: 'sign in required' });
    next();
  };

  // ---------- The signed-in player ----------
  router.put('/me', requireCaller, wrap(async (req, res) => {
    const b = body(req);
    await users.ensureOwnUser(pool, caller(res), { displayName: b.displayName, photoURL: b.photoURL });
    res.json({ ok: true });
  }));

  router.put('/me/presence', requireCaller, wrap(async (req, res) => {
    await users.setOwnPresence(pool, caller(res), body(req).status);
    res.json({ ok: true });
  }));

  // sendBeacon posts with no JSON body when the page closes.
  router.post('/me/presence-offline', requireCaller, wrap(async (_req, res) => {
    await users.setOwnPresence(pool, caller(res), 'offline');
    res.status(204).end();
  }));

  // ---------- Live games: matches, matchmaking tickets, rooms (public reads; guests may write) ----------
  router.get('/live/doc', wrap(async (req, res) => {
    const d = await live.getLiveDoc(pool, String(req.query.path ?? ''));
    res.json(d ? { exists: true, ...d } : { exists: false, version: 0 });
  }));
  // The open-games and live-games lists are the same for every player, and everyone looking at
  // one asks again when it changes. One answer a second serves them all.
  const lists = new Map<string, { until: number; body: Promise<string> }>();
  const browseList = (q: live.LiveQuery): Promise<string> => {
    const now = Date.now();
    const key = JSON.stringify([q.where, q.orderBy ?? [], q.limit ?? null]);
    const kept = lists.get(key);
    if (kept && kept.until > now) return kept.body;
    for (const [k, v] of lists) if (v.until <= now) lists.delete(k);
    const body = live.queryLiveDocs(pool, q, { caller: null, guestUid: null }, true).then((d) => JSON.stringify(d));
    if (lists.size < 50) lists.set(key, { until: now + LIST_SHARED_MS, body });
    body.catch(() => { if (lists.get(key)?.body === body) lists.delete(key); });
    return body;
  };
  // Private rooms are hidden from lists and counts unless the reader is staff; ask the staff list only then.
  const viewerStaff = async (q: live.LiveQuery, caller: Caller | null): Promise<boolean> => {
    const mayHide = (q?.collection === 'online_matches' || q?.collection === 'rooms') && caller && !isAnyStaff(caller);
    return mayHide && opts.isStaff ? opts.isStaff(caller.uid).catch(() => false) : false;
  };
  router.post('/live/query', wrap(async (req, res) => {
    const q = body(req) as unknown as live.LiveQuery;
    const caller = res.locals.caller ?? null;
    const staff = await viewerStaff(q, caller);
    if (!staff && !(caller && isAnyStaff(caller)) && isBrowseList(q)) {
      res.type('application/json').send(await browseList(q));
      return;
    }
    res.json(await live.queryLiveDocs(pool, q, { caller, guestUid: res.locals.guestUid ?? null, staff }));
  }));
  router.post('/live/count', wrap(async (req, res) => {
    const q = body(req) as unknown as live.LiveQuery;
    const caller = res.locals.caller ?? null;
    res.json({ count: await live.countLiveDocs(pool, q, { caller, guestUid: res.locals.guestUid ?? null, staff: await viewerStaff(q, caller) }) });
  }));
  router.post('/live/write', wrap(async (req, res) => {
    const results = await live.writeLiveDocs(pool, res.locals.caller ?? null, body(req), res.locals.guestUid ?? null);
    for (const r of results) {
      publish(`livedoc:${r.path}`, 'live:doc', { path: r.path, data: r.data, version: r.version });
      // Collection listeners only need to know that something changed: the path (a room code)
      // is left out so watching a collection does not reveal private room codes.
      publish(`live:${r.parent}`, 'live:col', { parent: r.parent });
    }
    res.json({ results: results.map((r) => ({ path: r.path, version: r.version })) });
  }));

  // ---------- Ratings, respect and leaderboards ----------
  router.get('/me/stats', requireCaller, wrap(async (_req, res) => {
    res.json(await stats.getOwnStats(pool, caller(res)));
  }));
  router.post('/me/stats', requireCaller, wrap(async (req, res) => {
    res.json(await stats.applyOwnStats(pool, caller(res), body(req)));
  }));
  const boardSort = (v: unknown): stats.BoardSort => {
    if (v === 'elo' || v === 'respect') return v;
    throw new InvalidInput('sort must be elo or respect');
  };
  router.get('/leaderboard', requireCaller, wrap(async (req, res) => {
    res.json(await stats.listLeaderboard(pool, boardSort(req.query.sort ?? 'elo'), Number(req.query.limit ?? 200)));
  }));
  router.get('/leaderboard/rank', requireCaller, wrap(async (req, res) => {
    res.json({ rank: await stats.rankForScore(pool, boardSort(req.query.sort ?? 'elo'), Number(req.query.score)) });
  }));

  // ---------- Friends and blocks ----------
  router.get('/friend-requests', requireCaller, wrap(async (_req, res) => {
    res.json(await social.listFriendRequests(pool, caller(res)));
  }));
  router.post('/friend-requests', requireCaller, wrap(async (req, res) => {
    const toUid = String(body(req).toUid ?? '');
    const result = await social.requestFriendship(pool, caller(res), toUid);
    if (result === 'sent') publish(`user:${toUid}`, 'friend:request', {});
    if (result === 'accepted') publish(`user:${toUid}`, 'friends:changed', {});
    if (result === 'sent' || result === 'accepted') publish(`user:${caller(res).uid}`, 'friends:changed', {});
    res.status(result === 'sent' || result === 'accepted' ? 201 : 200).json({ result, sent: result === 'sent' });
  }));
  router.post('/friend-requests/:id/answer', requireCaller, wrap(async (req, res) => {
    const accept = body(req).accept === true;
    const fromUid = await social.answerFriendRequest(pool, caller(res), param(req, 'id'), accept);
    publish(`user:${fromUid}`, accept ? 'friends:changed' : 'friend:request', {});
    publish(`user:${caller(res).uid}`, 'friends:changed', {});
    res.json({ ok: true });
  }));
  router.delete('/friend-requests/:id', requireCaller, wrap(async (req, res) => {
    const id = param(req, 'id');
    const removed = await social.deleteFriendRequest(pool, caller(res), id);
    // Request ids are "<from>_<to>"; Firebase uids never contain "_". Both sides refresh.
    if (removed) for (const uid of id.split('_')) publish(`user:${uid}`, 'friend:request', {});
    res.status(removed ? 200 : 404).json({ removed });
  }));
  router.get('/users/directory', requireCaller, wrap(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = Number(req.query.limit ?? 60);
    res.json(await users.searchDirectory(pool, q, Number.isFinite(limit) ? limit : 60));
  }));
  router.get('/users/:uid/friends', requireCaller, wrap(async (req, res) => {
    res.json(await social.listFriends(pool, caller(res), param(req, 'uid')));
  }));
  router.delete('/friends/:friendUid', requireCaller, wrap(async (req, res) => {
    const friendUid = param(req, 'friendUid');
    await social.removeFriend(pool, caller(res), friendUid);
    publish(`user:${friendUid}`, 'friends:changed', {});
    publish(`user:${caller(res).uid}`, 'friends:changed', {});
    res.json({ ok: true });
  }));
  router.get('/users/:uid/blocks', requireCaller, wrap(async (req, res) => {
    res.json(await social.listBlocks(pool, caller(res), param(req, 'uid')));
  }));
  router.post('/blocks', requireCaller, wrap(async (req, res) => {
    const blockedUid = String(body(req).uid ?? '');
    await social.blockPlayer(pool, caller(res), blockedUid);
    publish(`user:${blockedUid}`, 'friends:changed', {});
    publish(`user:${caller(res).uid}`, 'friends:changed', {});
    res.status(201).json({ ok: true });
  }));
  router.delete('/blocks/:uid', requireCaller, wrap(async (req, res) => {
    await social.unblockPlayer(pool, caller(res), param(req, 'uid'));
    publish(`user:${caller(res).uid}`, 'friends:changed', {});
    res.json({ ok: true });
  }));

  // ---------- Notifications ----------
  router.get('/users/:uid/notifications', requireCaller, wrap(async (req, res) => {
    res.json(await social.listNotifications(pool, caller(res), param(req, 'uid')));
  }));
  router.post('/notifications', requireCaller, wrap(async (req, res) => {
    const b = body(req);
    const toUid = String(b.toUid ?? '');
    const id = await social.sendNotification(pool, caller(res), toUid, {
      type: String(b.type ?? ''),
      title: String(b.title ?? ''),
      message: String(b.message ?? ''),
      actionData: (b.actionData as Record<string, unknown> | null) ?? null,
    });
    publish(`user:${toUid}`, 'notification:new', { id });
    res.status(201).json({ id });
  }));
  router.patch('/users/:uid/notifications/:id/read', requireCaller, wrap(async (req, res) => {
    await social.markNotificationRead(pool, caller(res), param(req, 'uid'), param(req, 'id'));
    res.json({ ok: true });
  }));
  router.post('/users/:uid/notifications/:id/answer', requireCaller, wrap(async (req, res) => {
    const status = body(req).status;
    if (status !== 'accepted' && status !== 'declined') throw new InvalidInput('status must be accepted or declined');
    const ok = await social.answerNotification(pool, caller(res), param(req, 'uid'), param(req, 'id'), status);
    if (!ok) { res.status(404).json({ error: 'not found' }); return; }
    publish(`user:${param(req, 'uid')}`, 'notification:new', {});
    res.json({ ok: true });
  }));
  router.delete('/users/:uid/notifications/:id', requireCaller, wrap(async (req, res) => {
    await social.deleteNotification(pool, caller(res), param(req, 'uid'), param(req, 'id'));
    res.json({ ok: true });
  }));

  // ---------- Game history ----------
  router.get('/users/:uid/game-logs', requireCaller, wrap(async (req, res) => {
    res.json(await gameLogs.listGameLogs(pool, caller(res), param(req, 'uid')));
  }));
  router.post('/users/:uid/game-logs', requireCaller, wrap(async (req, res) => {
    const b = body(req);
    await gameLogs.saveGameLog(pool, caller(res), {
      ...(b as unknown as gameLogs.GameLogInput),
      userId: param(req, 'uid'),
      date: new Date(String(b.date ?? '')),
    });
    res.status(201).json({ ok: true });
  }));
  router.delete('/users/:uid/game-logs/:logId', requireCaller, wrap(async (req, res) => {
    const removed = await gameLogs.deleteGameLog(pool, caller(res), param(req, 'uid'), param(req, 'logId'));
    res.status(removed ? 200 : 404).json({ removed });
  }));

  // ---------- Match chat ----------
  router.get('/matches/:id/chat', requireCaller, wrap(async (req, res) => {
    res.json(await content.listMatchChat(pool, param(req, 'id')));
  }));
  router.post('/matches/:id/chat', requireCaller, wrap(async (req, res) => {
    const b = body(req);
    const matchId = param(req, 'id');
    await content.postMatchChat(pool, caller(res), matchId, {
      text: String(b.text ?? ''),
      kind: b.kind as 'text' | 'canned' | 'emote' | undefined,
    });
    publish(`match:${matchId}`, 'chat:message', { matchId });
    res.status(201).json({ ok: true });
  }));
  router.delete('/match-chat/:id', requireCaller, wrap(async (req, res) => {
    await content.deleteMatchChat(pool, caller(res), idParam(req, 'id'));
    res.json({ ok: true });
  }));

  // ---------- Direct messages ----------
  router.get('/direct-chats/:chatId/messages', requireCaller, wrap(async (req, res) => {
    res.json(await content.listDirectMessages(pool, caller(res), param(req, 'chatId')));
  }));
  router.post('/direct-messages', requireCaller, wrap(async (req, res) => {
    const b = body(req);
    const toUid = String(b.toUid ?? '');
    const chatId = await content.sendDirectMessage(pool, caller(res), toUid, {
      senderAvatar: typeof b.senderAvatar === 'string' ? b.senderAvatar.slice(0, 2048) : null,
      senderBadge: typeof b.senderBadge === 'string' ? b.senderBadge.slice(0, 20) : null,
      text: String(b.text ?? ''),
      senderName: typeof b.senderName === 'string' ? b.senderName : undefined,
      kind: b.kind as content.DirectMessageInput['kind'],
      audio: typeof b.audio === 'string' ? b.audio : undefined,
      audioMs: typeof b.audioMs === 'number' ? b.audioMs : undefined,
      challengeData: (b.challengeData as Record<string, unknown> | undefined) ?? undefined,
    });
    publish(`dm:${chatId}`, 'dm:message', { chatId });
    publish(`user:${toUid}`, 'dm:message', { chatId });
    res.status(201).json({ chatId });
  }));
  router.post('/direct-chats/:chatId/typing', requireCaller, wrap(async (req, res) => {
    const chatId = param(req, 'chatId');
    const me = caller(res);
    content.assertChatMember(me, chatId);
    // Typing is not stored: it is sent to the chat room only, and expires on the client.
    publish(`dm:${chatId}`, 'dm:typing', { uid: me.uid, typing: body(req).typing === true });
    res.json({ ok: true });
  }));
  router.get('/direct-chats', requireCaller, wrap(async (_req, res) => {
    res.json(await content.listDirectChats(pool, caller(res)));
  }));
  router.post('/direct-chats/:chatId/read', requireCaller, wrap(async (req, res) => {
    await content.markDirectChatRead(pool, caller(res), param(req, 'chatId'));
    res.json({ ok: true });
  }));
  router.post('/direct-chats/:chatId/messages/:messageId/challenge', requireCaller, wrap(async (req, res) => {
    const data = body(req).challengeData;
    if (!data || typeof data !== 'object') throw new InvalidInput('challengeData is required');
    await content.answerChallenge(pool, caller(res), param(req, 'chatId'), idParam(req, 'messageId'), data as Record<string, unknown>);
    res.json({ ok: true });
  }));

  // ---------- Tournaments ----------
  router.post('/tournaments', requireCaller, wrap(async (req, res) => {
    const b = body(req);
    await content.createTournament(pool, caller(res), {
      id: String(b.id ?? ''),
      name: String(b.name ?? ''),
      maxPlayers: Number(b.maxPlayers),
      timeControl: (b.timeControl as Record<string, unknown> | undefined) ?? undefined,
    });
    res.status(201).json({ ok: true });
  }));
  router.post('/tournaments/:id/join', requireCaller, wrap(async (req, res) => {
    // full: true when this join filled the last seat. A join into a full tournament is a 400.
    res.json(await content.joinTournament(pool, caller(res), param(req, 'id')));
  }));
  router.delete('/tournaments/:id', requireCaller, wrap(async (req, res) => {
    await content.deleteTournament(pool, caller(res), param(req, 'id'));
    res.json({ ok: true });
  }));

  // ---------- Puzzles ----------
  router.post('/puzzles', requireCaller, wrap(async (req, res) => {
    await content.createPuzzle(pool, caller(res), body(req) as unknown as content.PuzzleInput);
    res.status(201).json({ ok: true });
  }));
  router.put('/puzzles/:id', requireCaller, wrap(async (req, res) => {
    await content.updatePuzzle(pool, caller(res), { ...(body(req) as unknown as content.PuzzleInput), id: param(req, 'id') });
    res.json({ ok: true });
  }));
  router.post('/puzzles/:id/like', requireCaller, wrap(async (req, res) => {
    res.json({ added: await content.likePuzzle(pool, caller(res), param(req, 'id')) });
  }));
  router.post('/puzzles/:id/solve', requireCaller, wrap(async (req, res) => {
    await content.recordPuzzleSolve(pool, caller(res), param(req, 'id'));
    res.json({ ok: true });
  }));
  router.delete('/puzzles/:id', requireCaller, wrap(async (req, res) => {
    await content.deletePuzzle(pool, caller(res), param(req, 'id'));
    res.json({ ok: true });
  }));

  // ---------- Feedback (signed in or guest) ----------
  router.post('/feedback', wrap(async (req, res) => {
    const b = body(req);
    const f = {
      category: b.category as content.FeedbackInput['category'],
      rating: Number(b.rating),
      title: String(b.title ?? ''),
      message: String(b.message ?? ''),
      userName: String(b.userName ?? ''),
      userEmail: typeof b.userEmail === 'string' ? b.userEmail : undefined,
      appealFor: typeof b.appealFor === 'string' ? b.appealFor : undefined,
      technical: typeof b.technical === 'string' ? b.technical : undefined,
      page: typeof b.page === 'string' ? b.page : undefined,
      userAgent: typeof b.userAgent === 'string' ? b.userAgent : undefined,
    };
    const sender = res.locals.caller ? caller(res) : { guestId: String(b.guestId ?? '') };
    const id = await content.submitFeedback(pool, sender, f);
    res.status(201).json({ id });
  }));
  router.get('/feedback', requireCaller, wrap(async (_req, res) => {
    res.json(await content.listFeedback(pool, caller(res)));
  }));
  router.patch('/feedback/:id', requireCaller, wrap(async (req, res) => {
    await content.setFeedbackStatus(pool, caller(res), idParam(req, 'id'), String(body(req).status ?? ''));
    res.json({ ok: true });
  }));
  router.delete('/feedback/:id', requireCaller, wrap(async (req, res) => {
    await content.deleteFeedback(pool, caller(res), idParam(req, 'id'));
    res.json({ ok: true });
  }));

  // ---------- Announcements ----------
  router.get('/announcements', wrap(async (_req, res) => {
    res.json(await content.listAnnouncements(pool));
  }));
  router.post('/announcements', requireCaller, wrap(async (req, res) => {
    const b = body(req);
    const id = await content.postAnnouncement(pool, caller(res), { title: String(b.title ?? ''), body: String(b.body ?? '') });
    res.status(201).json({ id });
  }));

  // Last: map errors to status codes. The message never includes SQL or stack traces.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const { status, error } = apiErrorStatus(err);
    if (status === 500) console.error('api error:', err);
    res.status(status).json({ error });
  });

  return router;
}
