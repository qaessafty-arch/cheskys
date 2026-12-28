/**
 * What of an error may be sent to a visitor. The game code throws plain `Error` with a message
 * written for players; anything else (a TypeError, a library or database error) stays in the log.
 */
export function publicMessage(e: unknown, fallback: string): string {
  if (e instanceof Error && e.constructor === Error && !('code' in e)) return e.message;
  console.error('[api]', fallback, (e as { message?: string })?.message ?? e);
  return fallback;
}
