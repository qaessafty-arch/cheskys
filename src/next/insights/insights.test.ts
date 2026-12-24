import assert from 'node:assert';
import { Chess } from 'chess.js';
import type { MatchLogRecord } from '../../types/chess';
import type { EngineSearchResponse } from '../../engine/protocol';
import { averageOf, checkGame, gameAccuracy, moveAccuracy } from './accuracy';
import { ofKind, openingsOf, pointsOf, ratingsOf, rivalsOf, sansOf, scoreOf, ticksOf } from './insights';

const c = new Chess(); for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']) c.move(m);
c.setHeader('White', 'You (new)');
assert.deepEqual(sansOf(c.pgn()), c.history(), 'headers and numbers are left out');
assert.deepEqual(sansOf('1. e4 {best} e5 2.Nf3 $1 Nc6 1/2-1/2'), ['e4', 'e5', 'Nf3', 'Nc6']);

const g = (n: number, x: Partial<MatchLogRecord>) => ({ id: `${n}`, date: `2026-01-0${n}T00:00:00Z`, mode: 'online_match', opponentName: 'Ann', playerColor: 'w', result: 'win', reason: '', movesCount: 6, timeControlName: '', pgn: c.pgn(), finalFen: '', respectChange: 0, eloChange: 0, ...x }) as MatchLogRecord;
const games = [g(1, { eloChange: 10 }), g(2, { result: 'draw', opponentName: 'Ben' }), g(3, { result: 'loss', eloChange: -8 }), g(4, { mode: 'ai', opponentName: 'Titan', result: 'loss', eloChange: -30 }), g(5, { result: 'mercied', eloChange: 9 })];
assert.deepEqual(scoreOf(games), { won: 2, drawn: 1, lost: 2, games: 5 }, 'a spared win is a win');
assert.equal(pointsOf(scoreOf(games)), 50); assert.equal(pointsOf(scoreOf([])), 0);
assert.equal(ofKind(games, 'bots').length, 1); assert.equal(ofKind(games, 'online').length, 4);
assert.deepEqual(rivalsOf(games).map(r => [r.name, r.score.games]), [['Ann', 3], ['Titan', 1], ['Ben', 1]]);
assert.equal(openingsOf(games).length, 1); assert(/Ruy Lopez|Spanish/.test(openingsOf(games)[0].name));
assert.deepEqual(ratingsOf(games, 811).map(p => p.rating), [800, 810, 802, 811], 'a bot game does not move the rating');
for (const [a, b] of [[800, 811], [640, 1480], [1200, 1200], [799, 2650]]) { const t = ticksOf(a, b); assert(t[0] < a && t.at(-1)! > b && t.length >= 3 && t.length <= 5, `${t}`); }

assert.equal(Math.round(moveAccuracy(0)), 100); assert(moveAccuracy(30) < 30 && moveAccuracy(500) === 0);
assert.equal(averageOf([[0, 0]]), null);
// White hangs the queen on move 3; the engine here only knows that.
const lost = ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+', 'Kxf7'];
const search = async (fen: string) => { const w = fen.split(' ')[1] === 'w', gone = !/Q/.test(fen.split(' ')[0]) || /1Q|Qpp/.test(fen.split(' ')[0].split('/')[1]); const m = new Chess(fen).moves({ verbose: true })[0]; return { bestMove: m.from + m.to, score: gone ? (w ? -900 : 900) : 0, mateIn: null, pv: [m.from + m.to] } as EngineSearchResponse; };
const r = await checkGame(new Chess().fen(), lost, 'w', search, () => false);
assert.equal(r.checked.opening[1], 3); assert.equal(r.checked.middle[1], 0);
assert.equal(r.mistakes.length, 1); assert(gameAccuracy(r.checked)! < 80 && gameAccuracy(r.checked)! >= 66);
console.log('player data: ok');
