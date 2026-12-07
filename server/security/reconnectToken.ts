import crypto from 'crypto';

// Signs reconnect tickets. Set RECONNECT_SECRET when several server processes must accept each
// other's tickets; without it each process picks a random secret at start, so a ticket only
// works on the process that issued it (and stops working after a restart, which only means the
// player rejoins from the lobby). There is no built-in fallback: a secret in the source code
// would let anyone sign tickets.
const SECRET = process.env.RECONNECT_SECRET || crypto.randomBytes(32).toString('hex');

export interface ReconnectTicket {
  matchId: string;
  uid: string;
  color: 'w' | 'b';
  seq: number;
  exp: number;
}

function sign(payload: string): Buffer {
  return crypto.createHmac('sha256', SECRET).update(payload).digest();
}

export function generateReconnectTicket(
  matchId: string,
  uid: string,
  color: 'w' | 'b',
  seq: number
): string {
  const payload: ReconnectTicket = {
    matchId,
    uid,
    color,
    seq,
    exp: Date.now() + 90_000, // 90-second ticket lifetime
  };
  const str = JSON.stringify(payload);
  return Buffer.from(`${str}::${sign(str).toString('hex')}`).toString('base64url');
}

export function verifyReconnectTicket(ticketString: string): ReconnectTicket | null {
  try {
    if (typeof ticketString !== 'string' || ticketString.length > 2048) return null;
    const raw = Buffer.from(ticketString, 'base64url').toString('utf-8');
    const [payloadStr, signature] = raw.split('::');
    if (!payloadStr || !signature || !/^[0-9a-f]{64}$/.test(signature)) return null;

    // Constant-time comparison, so the signature cannot be guessed byte by byte from timing.
    if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), sign(payloadStr))) return null;

    const payload: ReconnectTicket = JSON.parse(payloadStr);
    if (Date.now() > payload.exp) return null;

    return payload;
  } catch {
    return null;
  }
}
