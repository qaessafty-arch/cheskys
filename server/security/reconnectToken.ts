import crypto from 'crypto';

// Signs reconnect tickets. RECONNECT_SECRET wins when set. Without it the key is derived from
// SESSION_SECRET (a separate key for this purpose, never the session key itself), so tickets keep
// working after a restart and across processes that share SESSION_SECRET. Only when neither is
// set does each process pick a random key at start; a ticket then works only on the process that
// issued it, and a player rejoins from the lobby after a restart. There is no built-in fallback:
// a secret in the source code would let anyone sign tickets.
export function reconnectSecretFrom(env: { RECONNECT_SECRET?: string; SESSION_SECRET?: string }): string {
  if (env.RECONNECT_SECRET) return env.RECONNECT_SECRET;
  if (env.SESSION_SECRET) return crypto.createHash('sha256').update(`${env.SESSION_SECRET}|reconnect-ticket`).digest('hex');
  return crypto.randomBytes(32).toString('hex');
}

const SECRET = reconnectSecretFrom(process.env);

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
