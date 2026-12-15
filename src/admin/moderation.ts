import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, where, type WriteBatch,
} from 'firebase/firestore';
import { db } from '../utils/firebase';
import * as live from '../services/liveDb';
import { contactRef, loadContactEmails } from '../services/privateContact';
import { auditedBatch, type Actor } from './audit';
import type { AccountRestriction, RestrictionCategory } from '../system/restrictions';

/**
 * Player moderation. Every action changes users/{uid} and appends to
 * moderation_events in one audited batch; firestore.rules checks the role,
 * the restriction's shape and the audit link. Internal notes live only in
 * moderation_events (staff-only), never on the player's public profile.
 */

export type SanctionType = 'warning' | 'suspension' | 'ban' | 'limit';
export type LimitScope = 'chat' | 'matchmaking' | 'tournaments' | 'friends';
export type ModerationAction = 'warn' | 'suspend' | 'ban' | 'limit' | 'lift' | 'appeal_accept' | 'appeal_reject'
  | 'note' | 'revoke_sessions' | 'investigate' | 'close_investigation'
  /** A player's report about another player, written by the server (server/profile/reports.ts). */
  | 'report';

export const LIMIT_SCOPES: { id: LimitScope; label: string }[] = [
  { id: 'chat', label: 'Chat' },
  { id: 'matchmaking', label: 'Matchmaking and online games' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'friends', label: 'Friend requests' },
];

export interface PlayerSummary {
  uid: string;
  displayName: string;
  email: string | null;
  photoURL: string | null;
  elo: number | null;
  gamesPlayed: number | null;
  wins: number | null;
  losses: number | null;
  role: string | null;
  createdAt: Date | null;
  lastSeen: string | null;
  restriction: (AccountRestriction & { scopes?: LimitScope[] }) | null;
  restrictionAppeal: { submittedAt: string; message: string } | null;
  sessionsRevokedAt: Date | null;
}

export interface ModerationEvent {
  id: string;
  targetUid: string;
  action: ModerationAction;
  actorUid: string;
  actorEmail?: string;
  at: Date | null;
  note?: string;
  restriction?: unknown;
  reason?: string;
}

const ts = (v: any): Date | null => (v && typeof v.toDate === 'function' ? v.toDate() : typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

export function toPlayer(uid: string, d: Record<string, any>): PlayerSummary {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    uid,
    displayName: typeof d.displayName === 'string' ? d.displayName : '(no name)',
    email: typeof d.email === 'string' ? d.email : null,
    photoURL: typeof d.photoURL === 'string' ? d.photoURL : null,
    elo: num(d.elo), gamesPlayed: num(d.gamesPlayed), wins: num(d.wins), losses: num(d.losses),
    role: typeof d.role === 'string' ? d.role : null,
    createdAt: ts(d.createdAt),
    lastSeen: typeof d.presence?.lastSeen === 'string' ? d.presence.lastSeen : null,
    restriction: d.restriction && typeof d.restriction === 'object' ? d.restriction : null,
    restrictionAppeal: d.restrictionAppeal && typeof d.restrictionAppeal === 'object' ? d.restrictionAppeal : null,
    sessionsRevokedAt: ts(d.sessionsRevokedAt),
  };
}

/**
 * Finds players by exact id, exact email, or display-name prefix (case-sensitive,
 * as Firestore range queries are). Each search costs at most ~25 reads.
 */
export async function searchPlayers(term: string): Promise<PlayerSummary[]> {
  const t = term.trim();
  if (!t) return [];
  const found = new Map<string, PlayerSummary>();
  const users = collection(db, 'users');
  const tasks: Promise<void>[] = [];
  if (/^[A-Za-z0-9_-]{6,128}$/.test(t)) {
    tasks.push(getDoc(doc(db, 'users', t)).then(s => { if (s.exists()) found.set(s.id, toPlayer(s.id, s.data())); }).catch(() => {}));
  }
  // Emails are in each player's private contact document (staff can read them), not on profiles.
  if (t.includes('@')) {
    const wanted = t.toLowerCase();
    tasks.push(loadContactEmails().then(async emails => {
      const uids = [...emails].filter(([, e]) => e.toLowerCase() === wanted).map(([uid]) => uid).slice(0, 5);
      await Promise.all(uids.map(async uid => {
        const s = await getDoc(doc(db, 'users', uid));
        if (s.exists()) found.set(s.id, toPlayer(s.id, s.data()));
      }));
    }).catch(() => {}));
  }
  const prefixes = Array.from(new Set([t, t.charAt(0).toUpperCase() + t.slice(1)]));
  for (const p of prefixes) {
    tasks.push(getDocs(query(users, orderBy('displayName'), where('displayName', '>=', p), where('displayName', '<=', p + ''), limit(10)))
      .then(s => s.forEach(d => found.set(d.id, toPlayer(d.id, d.data())))).catch(() => {}));
  }
  await Promise.all(tasks);
  const players = [...found.values()].slice(0, 25);
  await Promise.all(players.map(withContactEmail));
  return players;
}

/** Fills in a player's email from their private contact document (readable by staff). */
async function withContactEmail(p: PlayerSummary): Promise<PlayerSummary> {
  try {
    const c = await getDoc(contactRef(p.uid));
    const email = c.exists() ? c.data().email : null;
    if (typeof email === 'string') p.email = email;
  } catch {
    // not staff, or no contact document yet
  }
  return p;
}

export async function getPlayer(uid: string): Promise<PlayerSummary | null> {
  const s = await getDoc(doc(db, 'users', uid));
  return s.exists() ? withContactEmail(toPlayer(s.id, s.data())) : null;
}

export async function listModerationEvents(targetUid: string, max = 50): Promise<ModerationEvent[]> {
  const snap = await getDocs(query(collection(db, 'moderation_events'), where('targetUid', '==', targetUid), orderBy('at', 'desc'), limit(max)));
  return snap.docs.map(d => ({ ...(d.data() as any), id: d.id, at: ts(d.data().at) }));
}

export async function listRecentModeration(max = 50): Promise<ModerationEvent[]> {
  const snap = await getDocs(query(collection(db, 'moderation_events'), orderBy('at', 'desc'), limit(max)));
  return snap.docs.map(d => ({ ...(d.data() as any), id: d.id, at: ts(d.data().at) }));
}

/** Pending appeals: profiles that carry an appeal on a restriction without a decision. */
export async function listPendingAppeals(max = 50): Promise<PlayerSummary[]> {
  const snap = await getDocs(query(collection(db, 'users'), where('restrictionAppeal.submittedAt', '>', ''), limit(max)));
  return snap.docs.map(d => toPlayer(d.id, d.data())).filter(p => p.restriction && !(p.restriction as any).appeal);
}

export interface SanctionInput {
  type: SanctionType;
  category: RestrictionCategory;
  /** Shown to the player. */
  reason: string;
  /** null = no end date (not allowed for warnings, which never expire anyway). */
  durationMs: number | null;
  scopes?: LimitScope[];
  /** Staff-only note, kept in moderation_events. */
  note?: string;
}

const ACTION_FOR: Record<SanctionType, ModerationAction> = { warning: 'warn', suspension: 'suspend', ban: 'ban', limit: 'limit' };

export function buildRestriction(input: SanctionInput, actorUid: string, now = Date.now()) {
  const reason = input.reason.trim();
  if (reason.length < 5) throw Object.assign(new Error('Give the player a reason of at least 5 characters.'), { code: 'invalid' });
  if (input.type === 'limit' && !input.scopes?.length) throw Object.assign(new Error('Choose at least one thing to limit.'), { code: 'invalid' });
  const ms = input.type === 'warning' ? null : input.durationMs;
  if (ms !== null && (!Number.isFinite(ms) || ms <= 0)) throw Object.assign(new Error('The duration must be positive.'), { code: 'invalid' });
  return {
    type: input.type, category: input.category, reason: reason.slice(0, 300),
    issuedAt: new Date(now).toISOString(),
    expiresAt: ms === null ? null : new Date(now + ms).toISOString(),
    expiresAtMs: ms === null ? null : Math.round(now + ms),
    issuedBy: actorUid,
    ...(input.type === 'limit' ? { scopes: input.scopes } : {}),
  };
}

function eventDoc(batch: WriteBatch, auditId: string, actor: Actor, targetUid: string, action: ModerationAction, extra: Record<string, unknown>) {
  batch.set(doc(db, 'moderation_events', `${auditId}_e`), {
    targetUid, action, actorUid: actor.uid, actorEmail: actor.email, at: serverTimestamp(), auditId,
    note: '', ...extra,
  });
}

export async function applySanction(actor: Actor, player: PlayerSummary, input: SanctionInput): Promise<void> {
  const restriction = buildRestriction(input, actor.uid);
  const action = ACTION_FOR[input.type];
  await auditedBatch(actor, {
    action: `moderation.${action}`, category: 'moderation', target: `users/${player.uid}`, targetLabel: player.displayName,
    reason: restriction.reason, before: player.restriction, after: restriction,
    details: input.note ? { notePresent: true } : undefined,
  }, (batch, auditId) => {
    batch.update(doc(db, 'users', player.uid), { restriction, restrictionAppeal: null, auditId });
    eventDoc(batch, auditId, actor, player.uid, action, { restriction, reason: restriction.reason, note: (input.note || '').slice(0, 2000) });
  });
}

export async function liftRestriction(actor: Actor, player: PlayerSummary, reason: string): Promise<void> {
  await auditedBatch(actor, {
    action: 'moderation.lift', category: 'moderation', target: `users/${player.uid}`, targetLabel: player.displayName,
    reason, before: player.restriction, after: null,
  }, (batch, auditId) => {
    batch.update(doc(db, 'users', player.uid), { restriction: null, restrictionAppeal: null, auditId });
    eventDoc(batch, auditId, actor, player.uid, 'lift', { reason: reason.slice(0, 300), restriction: player.restriction });
  });
}

export async function decideAppeal(actor: Actor, player: PlayerSummary, status: 'accepted' | 'rejected', note: string): Promise<void> {
  if (!player.restriction) throw Object.assign(new Error('This player has no restriction to appeal.'), { code: 'invalid' });
  const restriction = { ...player.restriction, appeal: { status, decidedAt: new Date().toISOString(), ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}) } };
  await auditedBatch(actor, {
    action: `moderation.appeal_${status === 'accepted' ? 'accept' : 'reject'}`, category: 'moderation',
    target: `users/${player.uid}`, targetLabel: player.displayName, reason: note, before: player.restriction, after: restriction,
  }, (batch, auditId) => {
    batch.update(doc(db, 'users', player.uid), { restriction, auditId });
    eventDoc(batch, auditId, actor, player.uid, status === 'accepted' ? 'appeal_accept' : 'appeal_reject', { note: note.slice(0, 2000), appeal: player.restrictionAppeal });
  });
}

/** Staff-only note on a player; nothing on the player's profile changes. */
export async function addNote(actor: Actor, player: PlayerSummary, note: string): Promise<void> {
  if (!note.trim()) throw Object.assign(new Error('Write a note first.'), { code: 'invalid' });
  await auditedBatch(actor, {
    action: 'moderation.note', category: 'moderation', target: `users/${player.uid}`, targetLabel: player.displayName, reason: 'Internal note',
  }, (batch, auditId) => eventDoc(batch, auditId, actor, player.uid, 'note', { note: note.trim().slice(0, 2000) }));
}

/**
 * Ends every session of a player: from now on the rules refuse their writes until
 * they sign in again, and the app signs them out when it next checks. Firebase
 * refresh tokens themselves can only be revoked with the Admin SDK (not set up).
 */
export async function revokeSessions(actor: Actor, player: PlayerSummary, reason: string): Promise<void> {
  await auditedBatch(actor, {
    action: 'session.revoke_all', category: 'session', target: `users/${player.uid}`, targetLabel: player.displayName, reason,
    before: { sessionsRevokedAt: player.sessionsRevokedAt?.toISOString() ?? null },
  }, (batch, auditId) => {
    batch.update(doc(db, 'users', player.uid), { sessionsRevokedAt: serverTimestamp(), auditId });
    eventDoc(batch, auditId, actor, player.uid, 'revoke_sessions', { reason: reason.slice(0, 300) });
  });
}

export async function setInvestigation(actor: Actor, player: PlayerSummary, open: boolean, note: string): Promise<void> {
  await auditedBatch(actor, {
    action: open ? 'moderation.investigate' : 'moderation.close_investigation', category: 'moderation',
    target: `users/${player.uid}`, targetLabel: player.displayName, reason: note,
  }, (batch, auditId) => {
    batch.set(doc(db, 'investigations', player.uid), {
      status: open ? 'open' : 'closed', note: note.slice(0, 2000), displayName: player.displayName,
      updatedBy: actor.uid, updatedAt: serverTimestamp(), auditId,
    });
    eventDoc(batch, auditId, actor, player.uid, open ? 'investigate' : 'close_investigation', { note: note.slice(0, 2000) });
  });
}

export async function getInvestigation(uid: string): Promise<{ status: 'open' | 'closed'; note: string; updatedAt: Date | null } | null> {
  const s = await getDoc(doc(db, 'investigations', uid));
  if (!s.exists()) return null;
  const d = s.data();
  return { status: d.status, note: d.note || '', updatedAt: ts(d.updatedAt) };
}

export async function listOpenInvestigations(max = 50) {
  const snap = await getDocs(query(collection(db, 'investigations'), where('status', '==', 'open'), limit(max)));
  return snap.docs.map(d => ({ uid: d.id, displayName: d.data().displayName || d.id, note: d.data().note || '', updatedAt: ts(d.data().updatedAt) }));
}

/** Recent online games of one player (white or black), newest first. */
export async function listPlayerMatches(uid: string, max = 20) {
  const col = live.collection(db, 'online_matches');
  const [w, b] = await Promise.all([
    live.getDocs(live.query(col, live.where('whitePlayer.uid', '==', uid), live.limit(max))).catch(() => null),
    live.getDocs(live.query(col, live.where('blackPlayer.uid', '==', uid), live.limit(max))).catch(() => null),
  ]);
  const rows = [...(w?.docs ?? []), ...(b?.docs ?? [])].map((d: any) => {
    const x = d.data();
    return {
      id: d.id, status: x.status as string, winner: x.winner as string | null,
      white: x.whitePlayer?.displayName || x.whitePlayer?.uid || '?', black: x.blackPlayer?.displayName || x.blackPlayer?.uid || '?',
      color: x.whitePlayer?.uid === uid ? 'w' : 'b', createdAt: ts(x.createdAt),
    };
  });
  return rows.sort((a, b2) => (b2.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)).slice(0, max);
}

/** Reports (feedback entries) filed by or naming this player. */
export async function listPlayerReports(uid: string, max = 20) {
  const snap = await getDocs(query(collection(db, 'feedbacks'), where('userId', '==', uid), limit(max))).catch(() => null);
  return (snap?.docs ?? []).map(d => ({ id: d.id, title: d.data().title || d.data().category || 'Report', status: d.data().status || 'new', createdAt: ts(d.data().createdAt) }));
}
