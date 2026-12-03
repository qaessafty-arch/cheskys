// Elo change recorded after an online game.

/** Elo change for an online game: the server's figure when it sent one, else standard Elo. Kept within ±50 (the rules allow ±64). */
export function onlineEloDelta(own: number, opponent: number, score: 0 | 0.5 | 1, gamesPlayed: number, serverDelta: number | null): number {
  if (typeof serverDelta === 'number' && Number.isFinite(serverDelta)) return Math.max(-50, Math.min(50, Math.round(serverDelta)));
  const k = gamesPlayed < 30 ? 40 : gamesPlayed < 50 ? 30 : 20;
  const expected = 1 / (1 + 10 ** ((opponent - own) / 400));
  return Math.max(-50, Math.min(50, Math.round(k * (score - expected))));
}
