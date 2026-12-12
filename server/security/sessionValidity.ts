/**
 * Server-side validity of the signed session cookie (Stage D1, H3).
 *
 * The cookie's signature proves the server issued it; it does not prove the session is
 * still good. Before a request may act as the cookie's player, the session is checked against:
 *
 *  - the Firebase account: it must exist and not be disabled;
 *  - the account's `tokensValidAfterTime`: Firebase moves it forward when refresh tokens are
 *    revoked (sign-out-everywhere, the Admin SDK) and when the password changes, so a
 *    session whose sign-in is older is refused;
 *  - `users/{uid}.sessionsRevokedAt`, set when staff end a player's sessions;
 *  - the session id (`sid`) the cookie carries: sign-out revokes that one session.
 *
 * Results are cached briefly (60 s for account facts, 10 min for session ids; a sign-out on this
 * server takes effect at once), so a page full of requests costs one lookup, not one each.
 * When Firebase cannot be reached, a session checked recently enough stays usable; otherwise the
 * request is treated as signed out for now, but the cookie is kept, so the player is not logged
 * out by an outage.
 */
import crypto from 'node:crypto';

export const SESSION_COOKIE = 'chesskys_auth_session';

export interface SessionCookie {
  uid: string;
  /** Session id, added at sign-in; cookies issued before Stage D1 have none. */
  sid?: string;
  /** Firebase sign-in time (the ID token's auth_time), ms. */
  authTimeMs?: number;
  issuedAt?: number;
  expiresAt?: number;
  [key: string]: unknown;
}

export interface AccountFacts {
  disabled: boolean;
  /** Sessions that started before this are revoked (Firebase tokensValidAfterTime), ms. */
  tokensValidAfterMs: number | null;
  /** Staff ended this player's sessions at this time (users/{uid}.sessionsRevokedAt), ms. */
  sessionsRevokedAtMs: number | null;
}

export type Verdict =
  | { state: 'valid'; session: SessionCookie }
  | { state: 'invalid'; reason: InvalidReason }
  | { state: 'unverifiable' };

export type InvalidReason = 'malformed' | 'expired' | 'no-account' | 'disabled' | 'revoked' | 'signed-out' | 'no-start-time';

export function newSessionId(): string {
  return crypto.randomBytes(18).toString('base64url');
}

/** The cookie's contents, or null when it is missing, malformed or expired. */
export function parseSessionCookie(raw: unknown, now = Date.now()): SessionCookie | null {
  if (!raw) return null;
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!s || typeof s !== 'object' || typeof s.uid !== 'string' || s.uid.length === 0 || s.uid.length > 128) return null;
    if (typeof s.expiresAt === 'number' && now > s.expiresAt) return null;
    if (s.sid !== undefined && (typeof s.sid !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(s.sid))) return null;
    return s as SessionCookie;
  } catch {
    return null;
  }
}

/** When this session started: the Firebase sign-in time, or for old cookies the issue time. */
export function sessionStartMs(s: SessionCookie): number | null {
  if (typeof s.authTimeMs === 'number' && Number.isFinite(s.authTimeMs)) return s.authTimeMs;
  if (typeof s.issuedAt === 'number' && Number.isFinite(s.issuedAt)) return s.issuedAt;
  return null;
}

/** The decision itself, with every fact already looked up. */
export function judgeSession(s: SessionCookie, facts: AccountFacts | null, sidRevoked: boolean, now: number): Verdict {
  if (typeof s.expiresAt === 'number' && now > s.expiresAt) return { state: 'invalid', reason: 'expired' };
  if (!facts) return { state: 'invalid', reason: 'no-account' };
  if (facts.disabled) return { state: 'invalid', reason: 'disabled' };
  const start = sessionStartMs(s);
  if (start === null) return { state: 'invalid', reason: 'no-start-time' };
  if (facts.tokensValidAfterMs !== null && start < facts.tokensValidAfterMs) return { state: 'invalid', reason: 'revoked' };
  if (facts.sessionsRevokedAtMs !== null && start < facts.sessionsRevokedAtMs) return { state: 'invalid', reason: 'revoked' };
  if (sidRevoked) return { state: 'invalid', reason: 'signed-out' };
  return { state: 'valid', session: s };
}

export interface SessionValidatorDeps {
  /** null when there is no such account. Throws when Firebase cannot be reached. */
  account(uid: string): Promise<AccountFacts | null>;
  isSidRevoked(sid: string): Promise<boolean>;
  revokeSid(sid: string, uid: string, expiresAtMs: number): Promise<void>;
  now?: () => number;
  accountTtlMs?: number;
  sidTtlMs?: number;
  /** How long a past successful check may stand in while Firebase is unreachable. */
  staleOkMs?: number;
  maxEntries?: number;
}

interface Cached<T> { value: T; at: number }

export class SessionValidator {
  private accounts = new Map<string, Cached<AccountFacts | null>>();
  private sids = new Map<string, Cached<boolean>>();
  private inflight = new Map<string, Promise<AccountFacts | null>>();
  private lastGood = new Map<string, number>();
  private now: () => number;
  private accountTtl: number;
  private sidTtl: number;
  private staleOk: number;
  private max: number;
  /** Lookups made (for tests and to keep an eye on cost). */
  lookups = { account: 0, sid: 0 };

  constructor(private deps: SessionValidatorDeps) {
    this.now = deps.now ?? Date.now;
    this.accountTtl = deps.accountTtlMs ?? 60_000;
    this.sidTtl = deps.sidTtlMs ?? 10 * 60_000;
    this.staleOk = deps.staleOkMs ?? 15 * 60_000;
    this.max = deps.maxEntries ?? 20_000;
  }

  private put<T>(map: Map<string, T>, key: string, value: T) {
    map.delete(key);
    map.set(key, value);
    if (map.size > this.max) map.delete(map.keys().next().value as string);
  }

  private async accountFacts(uid: string): Promise<AccountFacts | null> {
    const hit = this.accounts.get(uid);
    if (hit && this.now() - hit.at < this.accountTtl) return hit.value;
    const pending = this.inflight.get(uid);
    if (pending) return pending;
    const p = (async () => {
      this.lookups.account++;
      const facts = await this.deps.account(uid);
      this.put(this.accounts, uid, { value: facts, at: this.now() });
      return facts;
    })().finally(() => this.inflight.delete(uid));
    this.inflight.set(uid, p);
    return p;
  }

  private async sidRevoked(sid: string | undefined): Promise<boolean> {
    if (!sid) return false;
    const hit = this.sids.get(sid);
    if (hit && (hit.value || this.now() - hit.at < this.sidTtl)) return hit.value;
    this.lookups.sid++;
    const revoked = await this.deps.isSidRevoked(sid);
    this.put(this.sids, sid, { value: revoked, at: this.now() });
    return revoked;
  }

  async check(raw: unknown): Promise<Verdict> {
    const s = parseSessionCookie(raw, this.now());
    if (!s) return { state: 'invalid', reason: 'malformed' };
    const key = s.sid ?? `${s.uid}:${s.issuedAt ?? ''}`;
    try {
      const [facts, revoked] = await Promise.all([this.accountFacts(s.uid), this.sidRevoked(s.sid)]);
      const v = judgeSession(s, facts, revoked, this.now());
      if (v.state === 'valid') this.put(this.lastGood, key, this.now());
      else this.lastGood.delete(key);
      return v;
    } catch {
      const good = this.lastGood.get(key);
      if (good !== undefined && this.now() - good < this.staleOk) return { state: 'valid', session: s };
      return { state: 'unverifiable' };
    }
  }

  /** Sign-out of one session: refused on this server at once, and everywhere once stored. */
  async revoke(s: SessionCookie): Promise<void> {
    if (!s.sid) return;
    this.put(this.sids, s.sid, { value: true, at: this.now() });
    this.lastGood.delete(s.sid);
    await this.deps.revokeSid(s.sid, s.uid, typeof s.expiresAt === 'number' ? s.expiresAt : this.now() + 7 * 864e5);
  }

  /** Drops what is cached about a player, so the next request reads the account afresh. */
  forgetUser(uid: string): void {
    this.accounts.delete(uid);
    for (const k of [...this.lastGood.keys()]) if (k.startsWith(`${uid}:`)) this.lastGood.delete(k);
  }

  /** After sign-out-everywhere or a staff revoke on this server: every session of this player must look again. */
  forgetAllSessionsOf(uid: string): void {
    this.forgetUser(uid);
    this.lastGood.clear();
  }
}
