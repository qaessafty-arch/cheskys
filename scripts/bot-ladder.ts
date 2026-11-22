/**
 * Bot ladder: plays the bots against each other and estimates the Elo each one
 * actually plays at, so the ratings shown in the app can be checked.
 *
 *   npx tsx scripts/bot-ladder.ts play <shard> <shards> <out.jsonl> [gamesPerPair]
 *   npx tsx scripts/bot-ladder.ts match <botA> <botB> <games> <out.jsonl>
 *   npx tsx scripts/bot-ladder.ts rate <results.jsonl...>
 *
 * Every bot plays its neighbours on the ladder (one and two steps away) with
 * colours alternating. The transposition table is cleared before every move so
 * neither side benefits from the other's search; this slightly understates the
 * deepest bots compared with the app, where a bot keeps its table between moves.
 */
import fs from 'node:fs';
import { Chess } from 'chess.js';
import { Position } from '../src/engine/board';
import { clearTranspositionTable } from '../src/engine/search';
import { BOT_DEFINITIONS, chooseBotMove, type BotDefinition } from '../src/engine/bots';

const MAX_PLIES = 240;
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ladder = [...BOT_DEFINITIONS].sort((a, b) => a.elo - b.elo);

export interface LadderResult { white: string; black: string; score: number; plies: number; reason: string }

function schedule(gamesPerPair: number): [BotDefinition, BotDefinition][] {
  const games: [BotDefinition, BotDefinition][] = [];
  for (let i = 0; i < ladder.length; i++) {
    for (const [step, count] of [[1, gamesPerPair], [2, Math.max(2, gamesPerPair / 2)]] as const) {
      const j = i + step;
      if (j >= ladder.length) continue;
      for (let g = 0; g < count; g++) games.push(g % 2 === 0 ? [ladder[i], ladder[j]] : [ladder[j], ladder[i]]);
    }
  }
  return games;
}

function playGame(white: BotDefinition, black: BotDefinition): LadderResult {
  const pos = new Position(START_FEN);
  const chess = new Chess();
  for (let ply = 0; ply < MAX_PLIES; ply++) {
    if (chess.isGameOver()) break;
    const bot = chess.turn() === 'w' ? white : black;
    clearTranspositionTable();
    const uci = chooseBotMove(pos, bot).uci;
    const move = uci ? pos.findMoveUci(uci) : 0;
    if (!uci || !move) break;
    pos.makeMove(move);
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
  const plies = chess.history().length;
  if (chess.isCheckmate()) {
    return { white: white.id, black: black.id, score: chess.turn() === 'w' ? 0 : 1, plies, reason: 'checkmate' };
  }
  const reason = chess.isStalemate() ? 'stalemate' : chess.isThreefoldRepetition() ? 'repetition'
    : chess.isInsufficientMaterial() ? 'insufficient material' : chess.isDraw() ? 'fifty moves' : 'move limit';
  return { white: white.id, black: black.id, score: 0.5, plies, reason };
}

/** Maximum-likelihood Elo (Bradley-Terry), centred on the average listed rating. */
export function fitRatings(results: LadderResult[]): Map<string, number> {
  const ids = [...new Set(results.flatMap(g => [g.white, g.black]))];
  const r = new Map(ids.map(id => [id, 0]));
  for (let iter = 0; iter < 3000; iter++) {
    for (const id of ids) {
      let grad = 0;
      let hess = 0;
      for (const g of results) {
        if (g.white !== id && g.black !== id) continue;
        const opp = r.get(g.white === id ? g.black : g.white)!;
        const s = g.white === id ? g.score : 1 - g.score;
        const e = 1 / (1 + 10 ** ((opp - r.get(id)!) / 400));
        grad += s - e;
        hess += e * (1 - e);
      }
      // Damped Newton step on the Elo scale; the small virtual draw against the
      // field (0.5 in grad terms) keeps an all-wins bot from running to infinity.
      const step = ((grad) / (hess + 0.05)) * (400 / Math.LN10) * 0.5;
      r.set(id, r.get(id)! + Math.max(-50, Math.min(50, step)));
    }
  }
  const listedMean = ids.reduce((s, id) => s + BOT_DEFINITIONS.find(b => b.id === id)!.elo, 0) / ids.length;
  const fitMean = ids.reduce((s, id) => s + r.get(id)!, 0) / ids.length;
  for (const id of ids) r.set(id, r.get(id)! - fitMean + listedMean);
  return r;
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'play') {
  const [shardArg, shardsArg, out, perPair] = args;
  const shard = Number(shardArg);
  const shards = Number(shardsArg);
  const games = schedule(Number(perPair ?? 4)).filter((_, i) => i % shards === shard);
  console.log(`shard ${shard}/${shards}: ${games.length} games`);
  for (const [w, b] of games) {
    const started = Date.now();
    const result = playGame(w, b);
    fs.appendFileSync(out, JSON.stringify(result) + '\n');
    console.log(`${w.name} - ${b.name}: ${result.score === 1 ? '1-0' : result.score === 0 ? '0-1' : '1/2'} (${result.reason}, ${result.plies} plies, ${Math.round((Date.now() - started) / 1000)}s)`);
  }
} else if (mode === 'match') {
  // A longer match between two bots, to settle a pair the ladder could not
  const [idA, idB, count, out] = args;
  const a = BOT_DEFINITIONS.find(bot => bot.id === idA);
  const b = BOT_DEFINITIONS.find(bot => bot.id === idB);
  if (!a || !b) throw new Error(`unknown bot: ${!a ? idA : idB}`);
  for (let g = 0; g < Number(count); g++) {
    const [w, bl] = g % 2 === 0 ? [a, b] : [b, a];
    const result = playGame(w, bl);
    fs.appendFileSync(out, JSON.stringify(result) + '\n');
    console.log(`${w.name} - ${bl.name}: ${result.score === 1 ? '1-0' : result.score === 0 ? '0-1' : '1/2'} (${result.reason}, ${result.plies} plies)`);
  }
} else if (mode === 'rate') {
  const results: LadderResult[] = args.flatMap(f =>
    fs.readFileSync(f, 'utf-8').split('\n').filter(Boolean).map(l => JSON.parse(l) as LadderResult));
  const ratings = fitRatings(results);
  console.log(`${results.length} games\n`);
  console.log('Bot'.padEnd(22) + 'Listed  Measured   Diff   Score');
  for (const bot of ladder) {
    if (!ratings.has(bot.id)) continue;
    const mine = results.filter(g => g.white === bot.id || g.black === bot.id);
    const pts = mine.reduce((s, g) => s + (g.white === bot.id ? g.score : 1 - g.score), 0);
    const m = Math.round(ratings.get(bot.id)!);
    console.log(`${bot.name.padEnd(22)}${String(bot.elo).padStart(6)}  ${String(m).padStart(8)}  ${String(m - bot.elo).padStart(5)}   ${pts}/${mine.length}`);
  }
} else if (mode !== undefined) {
  console.log('usage: bot-ladder.ts play <shard> <shards> <out.jsonl> [gamesPerPair] | match <a> <b> <games> <out.jsonl> | rate <files...>');
}
