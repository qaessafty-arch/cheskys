/**
 * The single-elimination bracket for a full tournament: first-round pairs in join order, byes
 * moved straight on, later rounds waiting for their winners. Pure, so the game server builds the
 * bracket with the same code the app always used.
 */
import type { TournamentPlayer, TournamentMatchNode } from '../types/chess';

export const generateBracket = (players: TournamentPlayer[], maxPlayers: number): TournamentMatchNode[] => {
  const matches: TournamentMatchNode[] = [];
  const rounds = Math.log2(maxPlayers);
  
  let matchCounter = 1;
  const nodesByRound: { [round: number]: TournamentMatchNode[] } = {};
  
  // Create first round matches
  nodesByRound[1] = [];
  for (let i = 0; i < maxPlayers / 2; i++) {
    const p1 = players[i * 2] || null;
    const p2 = players[i * 2 + 1] || null;
    const node: TournamentMatchNode = {
      id: `m_${matchCounter++}`,
      round: 1,
      player1: p1,
      player2: p2,
      winnerId: null,
      matchSessionId: null,
      nextMatchId: null,
      status: (p1 && p2) ? 'ready' : (p1 ? 'completed' : 'pending') // if bye, completed
    };
    if (node.status === 'completed' && p1) node.winnerId = p1.uid;
    matches.push(node);
    nodesByRound[1].push(node);
  }
  
  // Create subsequent rounds
  for (let r = 2; r <= rounds; r++) {
    nodesByRound[r] = [];
    const prevRoundNodes = nodesByRound[r - 1];
    for (let i = 0; i < prevRoundNodes.length; i += 2) {
      const node: TournamentMatchNode = {
        id: `m_${matchCounter++}`,
        round: r,
        player1: null,
        player2: null,
        winnerId: null,
        matchSessionId: null,
        nextMatchId: null,
        status: 'pending'
      };
      
      prevRoundNodes[i].nextMatchId = node.id;
      prevRoundNodes[i+1].nextMatchId = node.id;
      
      // Auto-advance byes
      if (prevRoundNodes[i].winnerId) node.player1 = players.find(p => p.uid === prevRoundNodes[i].winnerId) || null;
      if (prevRoundNodes[i+1].winnerId) node.player2 = players.find(p => p.uid === prevRoundNodes[i+1].winnerId) || null;
      if (node.player1 && node.player2) node.status = 'ready';

      matches.push(node);
      nodesByRound[r].push(node);
    }
  }

  return matches;
};
