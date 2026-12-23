import { 
  collection, 
  doc, 
  query,
  limit,
  orderBy,
  onSnapshot,
  safeSetDoc
} from './liveDb';
import { db } from '../utils/firebase';
import { Tournament, TournamentPlayer, TimeControl } from '../types/chess';
export { generateBracket } from '../utils/tournamentBracket';
import { refreshSession } from './pgApi';

export const listenToTournaments = (
  callback: (tournaments: Tournament[]) => void
) => {
  // Newest first: in id order a full list would keep the oldest and never show new ones.
  const q = query(collection(db, 'tournaments'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(q, snap => {
    const t: Tournament[] = [];
    snap.forEach(d => t.push(d.data() as Tournament));
    callback(t);
  }, err => {
    console.warn('Tournaments stream:', err.message);
  });
};

export const createTournament = async (
  name: string,
  creator: TournamentPlayer,
  maxPlayers: number,
  timeControl: TimeControl
): Promise<string> => {
  const id = `tourn_${Date.now()}`;
  const t: Tournament = {
    id,
    name,
    creatorId: creator.uid,
    creatorName: creator.displayName,
    status: 'registration',
    maxPlayers,
    players: [creator],
    timeControl,
    matches: [],
    createdAt: new Date().toISOString()
  };
  await safeSetDoc(doc(db, 'tournaments', id), t);
  return id;
};

/** Joins a tournament through the game server, which also builds the bracket when it fills. */
export const joinTournament = async (tournamentId: string, player: TournamentPlayer) => {
  await tournamentCall('join', { tournamentId, player: { displayName: player.displayName, avatar: player.avatar, rankBadge: player.rankBadge } });
};

async function tournamentCall(path: string, body: unknown, retried = false): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`/api/tournaments/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('No connection. Check your internet and try again.');
  }
  // An expired sign-in cookie is renewed from the Firebase sign-in, once.
  if (res.status === 401 && !retried && (await refreshSession())) return tournamentCall(path, body, true);
  let data: any = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok || !data || typeof data !== 'object') throw new Error(data?.error || `The tournament server did not answer (${res.status}).`);
  return data;
}

/**
 * Starts (or reopens) the caller's bracket game. The game server checks that the caller is one
 * of the two players, creates the match and marks the bracket; it also moves the bracket on
 * when the game is decided, so the browser never writes a started bracket.
 */
export const startMatch = async (tournamentId: string, matchId: string, _timeControl?: TimeControl): Promise<string> => {
  const data = await tournamentCall('start-match', { tournamentId, matchId });
  if (typeof data.sessionId !== 'string') throw new Error('Could not start the game.');
  return data.sessionId;
};
