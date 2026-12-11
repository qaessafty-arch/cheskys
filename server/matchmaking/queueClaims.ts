/**
 * What a client says about itself when it joins the queue or opens a room. None of it is
 * trusted: numbers are clamped to a sane range and anything malformed falls back to a
 * default, so one bad message cannot break pairing for everyone else.
 */
export const RATING_MIN = 100;
export const RATING_MAX = 3500;

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export const claimedRating = (v: unknown, fallback = 1200): number => clampInt(v, RATING_MIN, RATING_MAX, fallback);

export interface QueueClaims {
  rating: number;
  rd: number;
  ping: number;
  pool: string;
  rated: boolean;
  recentColors: ('w' | 'b')[];
}

export function sanitizeQueueClaims(data: unknown): QueueClaims {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const pool = typeof d.pool === 'string' && /^[a-z0-9_-]{1,24}$/i.test(d.pool) ? d.pool : 'rapid';
  const colors = Array.isArray(d.recentColors)
    ? d.recentColors.filter((c): c is 'w' | 'b' => c === 'w' || c === 'b').slice(-10)
    : [];
  return {
    rating: claimedRating(d.rating),
    rd: clampInt(d.rd, 30, 350, 200),
    ping: clampInt(d.ping, 0, 5000, 50),
    pool,
    rated: d.rated === true,
    recentColors: colors,
  };
}
