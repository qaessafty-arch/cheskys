/**
 * The game server and the match document use different words for a game's state.
 * The document (Firestore) owns the status the app shows and acts on; the server's
 * status only fills it in before the document has loaded, translated to the
 * document's words. Copying the server's word directly froze the board: the server
 * calls a game that has not had its first move 'starting', which the app does not
 * treat as a live game.
 */
import type { OnlineMatchStatus } from '../types/chess';

const SERVER_LIVE = new Set(['starting', 'active', 'in_progress']);
const DOCUMENT_STATUSES = new Set<string>(['waiting', 'ready', 'in_progress', 'active', 'checkmate', 'resigned', 'draw', 'timeout', 'aborted', 'completed', 'abandoned', 'awaiting_fate']);

export function sessionStatusFromServer(serverStatus: unknown, current: OnlineMatchStatus | undefined | null): OnlineMatchStatus {
  if (current) return current;
  if (typeof serverStatus === 'string' && SERVER_LIVE.has(serverStatus)) return 'in_progress';
  return typeof serverStatus === 'string' && DOCUMENT_STATUSES.has(serverStatus) ? serverStatus as OnlineMatchStatus : 'waiting';
}
