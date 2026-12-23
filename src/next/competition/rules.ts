import type { Tournament, TournamentMatchNode } from '../../types/chess';
import type { RankedPlayer } from '../../services/leaderboardService';

/** Players with real numbers only, numbered from 1. The pinned founder rows have no real rating. */
export const realPlayers = (rows: RankedPlayer[]): RankedPlayer[] =>
  rows.filter(r => !r.pinned).map((r, i) => ({ ...r, rank: i + 1 }));

export function roundName(round: number, rounds: number): string {
  const left = rounds - round;
  return left === 0 ? 'Final' : left === 1 ? 'Semi-finals' : left === 2 ? 'Quarter-finals' : `Round ${round}`;
}

export function roundsOf(t: Pick<Tournament, 'matches'>): { name: string; games: TournamentMatchNode[] }[] {
  const total = Math.max(0, ...t.matches.map(m => m.round));
  return Array.from({ length: total }, (_, i) => ({ name: roundName(i + 1, total), games: t.matches.filter(m => m.round === i + 1) }));
}

/** The bracket game this player should play now, if any. */
export const myGame = (t: Tournament, uid: string | null): TournamentMatchNode | null =>
  (uid && t.status === 'in_progress' && t.matches.find(m => !m.winnerId && (m.status === 'ready' || m.status === 'in_progress') && (m.player1?.uid === uid || m.player2?.uid === uid))) || null;

export function stateOf(t: Tournament): string {
  if (t.status === 'registration') return `Open, ${t.players.length} of ${t.maxPlayers} joined`;
  if (t.status === 'in_progress') return 'Being played';
  const winner = t.players.find(p => p.uid === t.winnerId)?.displayName;
  return winner ? `Won by ${winner}` : 'Finished';
}
