/**
 * Game result reasons are stored in English ("White resigned", "Draw by
 * stalemate.") in games, logs and the online match documents, so old games and
 * the other player's client keep working. This turns a stored reason into a
 * translation key with its parameters, so it can be shown in the viewer's
 * language. Reasons it does not recognise are shown as they are.
 */

export interface ReasonKey {
  key: string;
  params?: Record<string, string>;
  /** Parameters that are a colour and must be translated themselves. */
  sides?: Record<string, 'white' | 'black'>;
}

const side = (word: string): 'white' | 'black' => (word.toLowerCase() === 'white' ? 'white' : 'black');

const PATTERNS: [RegExp, (m: RegExpMatchArray) => ReasonKey][] = [
  // Bot and pass-and-play games (App.tsx, utils/gameRules.ts)
  [/^by checkmate$/i, () => ({ key: 'checkmate' })],
  [/^(white|black) resigned$/i, m => ({ key: 'resigned', sides: { side: side(m[1]) } })],
  [/^(white|black) ran out of time, but (white|black) has no mating material$/i, m => ({ key: 'timeoutNoMaterial', sides: { side: side(m[1]), other: side(m[2]) } })],
  [/^(white|black) ran out of time$/i, m => ({ key: 'timeout', sides: { side: side(m[1]) } })],
  [/^draw by stalemate$/i, () => ({ key: 'stalemate' })],
  [/^draw by threefold repetition$/i, () => ({ key: 'repetition' })],
  [/^draw by insufficient material$/i, () => ({ key: 'insufficientMaterial' })],
  [/^draw by the fifty-move rule$/i, () => ({ key: 'fiftyMoves' })],
  [/^(game drawn|draw)$/i, () => ({ key: 'drawn' })],
  // Online games (services/matchRules.ts, services/onlineMatchService.ts)
  [/^checkmate — (white|black) wins$/i, m => ({ key: 'checkmateWins', sides: { side: side(m[1]) } })],
  [/^time out with insufficient mating material — draw$/i, () => ({ key: 'timeoutDraw' })],
  [/^draw agreed by both players$/i, () => ({ key: 'agreed' })],
  [/^(.+) resigned the match$/i, m => ({ key: 'resignedNamed', params: { name: m[1] } })],
  [/^(match was cancelled|cancelled by host)$/i, () => ({ key: 'cancelled' })],
  [/^executed$/i, () => ({ key: 'executed' })],
  [/^spared$/i, () => ({ key: 'spared' })],
  [/^game over$/i, () => ({ key: 'gameOver' })],
  // Short codes from the real-time server (server/matchmaking/engine.ts)
  [/^checkmate$/i, () => ({ key: 'checkmate' })],
  [/^resignation$/i, () => ({ key: 'resignation' })],
  [/^stalemate$/i, () => ({ key: 'stalemate' })],
  [/^abandoned$/i, () => ({ key: 'abandoned' })],
  [/^timeout$/i, () => ({ key: 'timeoutPlain' })],
];

/** The translation key for a stored reason, or null when it is not a known one. */
export function reasonKey(reason: string | null | undefined): ReasonKey | null {
  if (!reason) return null;
  const clean = reason.trim().replace(/\.$/, '');
  for (const [pattern, build] of PATTERNS) {
    const m = clean.match(pattern);
    if (m) return build(m);
  }
  return null;
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** A stored reason in the viewer's language; unknown reasons come back unchanged. */
export function translateReason(reason: string | null | undefined, t: Translate): string {
  const found = reasonKey(reason);
  if (!found) return reason ?? '';
  const params: Record<string, string> = { ...(found.params ?? {}) };
  for (const [name, colour] of Object.entries(found.sides ?? {})) {
    params[name] = t(`reasons.${colour}`, { defaultValue: colour === 'white' ? 'White' : 'Black' });
  }
  return t(`reasons.${found.key}`, { ...params, defaultValue: reason ?? '' });
}
