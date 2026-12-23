import type { OnlineMatchSession } from '../types/chess';

/** A saved time (ISO text, a number, or a database timestamp) in milliseconds; 0 when there is none. */
export function savedMs(v: unknown): number {
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') return (v as { toMillis: () => number }).toMillis();
  const ms = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(ms) ? ms : 0;
}

export const lastSaved = (m: Pick<OnlineMatchSession, 'createdAt' | 'updatedAt' | 'lastMoveTimestamp'>): number =>
  Math.max(savedMs(m.lastMoveTimestamp), savedMs(m.updatedAt), savedMs(m.createdAt));

const MINUTE = 60_000;

/**
 * Whether a game marked as in progress can still be being played. A game both players left before
 * the first move is never closed by the server, and used to be listed as live for good.
 */
export function canStillBePlayed(m: OnlineMatchSession, now = Date.now()): boolean {
  const saved = lastSaved(m);
  if (!saved) return true;
  const idle = now - saved;
  const [, turn, , , , move] = (m.fen || '').split(' ');
  if (move === '1' && turn === 'w') return idle < 5 * MINUTE;
  if (!m.timeControl?.initialSeconds) return idle < 24 * 60 * MINUTE;
  const left = turn === 'b' ? m.blackSecondsRemaining : m.whiteSecondsRemaining;
  return idle < (Number(left) || m.timeControl.initialSeconds) * 1000 + 2 * MINUTE;
}
