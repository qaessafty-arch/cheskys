/**
 * Keeps what the session check needs to know about ended sessions in memory, from two live
 * Firestore watches, so checking a signed-in player no longer reads their profile every minute.
 *
 *  - players whose sessions staff ended (users/{uid}.sessionsRevokedAt is set);
 *  - signed-out session ids (revoked_sessions/{sid}).
 *
 * A watch costs one read per matching document when it starts and one per change after, instead
 * of a read per player per minute. Until a watch has its first answer, or after it fails, the
 * lookups return undefined and the caller reads Firestore directly, as before.
 */

export interface WatchSnapshot {
  docs: { id: string; get(field: string): unknown }[];
}

/** Starts a live watch; returns a function that stops it. */
export type Subscribe = (onNext: (snap: WatchSnapshot) => void, onError: (err: unknown) => void) => () => void;

const toMs = (v: unknown): number | null => {
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') return (v as { toMillis(): number }).toMillis();
  if (typeof v === 'string') { const n = Date.parse(v); return Number.isFinite(n) ? n : null; }
  return null;
};

export class RevocationWatch {
  private revokedAt: Map<string, number> | null = null;
  private sids: Set<string> | null = null;
  private readonly stops: (() => void)[] = [];

  constructor(watchUsers: Subscribe, watchSids: Subscribe, private readonly log: (msg: string) => void = () => {}) {
    this.stops.push(watchUsers(
      (snap) => {
        const m = new Map<string, number>();
        for (const d of snap.docs) { const ms = toMs(d.get('sessionsRevokedAt')); if (ms !== null) m.set(d.id, ms); }
        if (!this.revokedAt) this.log(`[security] watching ended sessions (${m.size} players)`);
        this.revokedAt = m;
      },
      (err) => { this.revokedAt = null; this.log(`[security] ended-sessions watch stopped, reading directly: ${(err as Error)?.message ?? err}`); },
    ));
    this.stops.push(watchSids(
      (snap) => { this.sids = new Set(snap.docs.map(d => d.id)); },
      (err) => { this.sids = null; this.log(`[security] signed-out sessions watch stopped, reading directly: ${(err as Error)?.message ?? err}`); },
    ));
  }

  /** When staff ended this player's sessions (ms), null if never; undefined when not known yet. */
  sessionsRevokedAtMs(uid: string): number | null | undefined {
    if (!this.revokedAt) return undefined;
    return this.revokedAt.get(uid) ?? null;
  }

  /** Whether this session id was signed out; undefined when not known yet. */
  sidRevoked(sid: string): boolean | undefined {
    if (!this.sids) return undefined;
    return this.sids.has(sid);
  }

  /** A sign-out on this server counts at once, before the watch reports it. */
  noteSidRevoked(sid: string): void {
    this.sids?.add(sid);
  }

  stop(): void {
    for (const s of this.stops.splice(0)) { try { s(); } catch { /* already stopped */ } }
  }
}
