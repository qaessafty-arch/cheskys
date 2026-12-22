/** Game Film: the story found in real games, the timeline, and what the film says. Run: tsx src/film/film.test.ts */
import { readFileSync } from 'node:fs';
import { analyseFilm, timePerPosition } from './analyse';
import { cellOf, piecesOf } from './draw';
import { filmOf, MIN_FILM_PLIES, winnerFromPgn } from './fromRecord';
import { buildFilm, findMoments, frameAt, MAX_MOMENTS, MIN_PLIES, MOMENT, PositionEval, readGame, soundCues, terminalEval } from './story';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`, detail ?? ''); }
};

const OPERA = `[White "Morphy"]
[Black "Allies"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
// Black hangs the queen on move 7.
const HANGS = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 Qd7 8. Nbd2 Qh3 9. gxh3 Bxh3 10. Nf1 Rae8 11. Bg5 a6 *';
const EP = '1. e4 a6 2. e5 d5 3. exd6 cxd6 4. Nf3 Nf6 5. Be2 g6 6. O-O Bg7 1/2-1/2';

(async () => {
  const opera = readGame(OPERA)!;
  check('reads the whole game', opera.plies.length === 33 && opera.white === 'Morphy' && opera.black === 'Allies', opera?.plies.length);
  check('long castling moves the rook', JSON.stringify(opera.plies[22].rook) === JSON.stringify({ from: 'a1', to: 'd1' }), opera.plies[22]);
  check('knows check and mate', opera.plies[20].check && opera.plies[32].mate && !opera.plies[32].captured);
  check('names the opening', opera.opening.length > 0, opera.opening);
  const ep = readGame(EP)!;
  check('en passant takes from the right square', ep.plies[4].captured === 'p' && ep.plies[4].capturedOn === 'd5' && ep.plies[4].to === 'd6', ep.plies[4]);
  check('a very short game has no film', readGame('1. e4 e5 2. Nf3') === null);
  check('unreadable text has no film', readGame('hello there') === null);
  check('the light copy of the minimum matches', MIN_FILM_PLIES === MIN_PLIES);

  // The story, with evaluations made by hand
  const level = (n: number): PositionEval[] => Array.from({ length: n }, () => ({ win: 50, best: null }));
  const quiet = findMoments(opera, level(34));
  check('a level game claims no turning point', quiet.length === 0, quiet);
  const swings = level(34).map((e, i) => ({ win: i > 9 ? 88 : 50, best: i === 9 ? 'g8f6' : null }));
  const one = findMoments(opera, swings);
  check('one big swing is the turning point', one.length === 1 && one[0].kind === 'turning' && one[0].ply === 9, one);
  const wrongWay = findMoments(opera, level(34).map((e, i) => ({ win: i > 8 ? 88 : 50, best: 'a2a3' })));
  check('a gain for the mover (engine noise) is not called a mistake', wrongWay.length === 0, wrongWay);
  const own = findMoments(opera, level(34).map((e, i) => ({ win: i > 9 ? 88 : 50, best: opera.plies[9].uci })));
  check("the engine's own choice is never called a mistake", own.length === 0, own);
  const many = findMoments(opera, level(34).map((_, i) => ({ win: i % 2 ? 20 : 90, best: 'a1a1' })));
  check(`at most ${MAX_MOMENTS} moments, spread out, one turning point`, many.length <= MAX_MOMENTS && many.every((m, i) => !i || m.ply - many[i - 1].ply >= 3) && many.filter(m => m.kind === 'turning').length === 1, many);
  const only = findMoments(opera, level(34), new Map([[15, 40]]));
  check('the only move is a moment of its own', only.length === 1 && only[0].kind === 'only' && only[0].bestUci === null, only);

  // The timeline
  const film = buildFilm(opera, swings, new Map(), 'w', 'w');
  const whole = film.segments.every((s, i) => Math.abs(s.start - (i ? film.segments[i - 1].start + film.segments[i - 1].dur : 0)) < 1e-9);
  check('scenes follow each other without gaps', whole);
  check('every move is shown once, in order', film.segments.filter(s => 'ply' in s).map(s => (s as { ply: number }).ply).join() === opera.plies.map((_, i) => i).join());
  check('starts at the start and ends on the last position', frameAt(film, 0).ply === -1 && frameAt(film, film.duration + 5).ply === 32 && frameAt(film, film.duration).progress === 1);
  const m = film.segments.find(s => s.kind === 'moment')!;
  check('a moment waits, plays, holds and moves out', frameAt(film, m.start + 0.1).progress === 0 && frameAt(film, m.start + MOMENT.lead + MOMENT.move + 0.1).progress === 1 && frameAt(film, m.start + 2).zoom === 1 && frameAt(film, m.start + m.dur - 0.01).zoom < 0.05);
  const long = readGame(Array.from({ length: 40 }, (_, i) => `${i * 2 + 1}. ${['Nf3 Nf6', 'Nc3 Nc6'][i % 2]} ${i * 2 + 2}. ${['Ng1 Ng8', 'Nb1 Nb8'][i % 2]}`).join(' ') + ' *')!;
  const longFilm = buildFilm(long, level(161), new Map(), 'draw', null);
  check('an 80-move game still fits a short film', longFilm.duration < 45, longFilm.duration);
  const cues = soundCues(film);
  check('sounds stay inside the film, and mate is heard', cues.every(c => c.at >= 0 && c.at < film.duration) && cues.some(c => c.sound === 'checkmate') && cues.some(c => c.sound === 'victory'));
  check('a lost game does not end on the victory sound', !soundCues(buildFilm(opera, swings, new Map(), 'w', 'b')).some(c => c.sound === 'victory'));

  // The board
  check('squares turn round for Black', cellOf('a1', false).join() === '0,7' && cellOf('a1', true).join() === '7,0');
  check('reads every piece', piecesOf(opera.startFen).length === 32 && piecesOf(opera.startFen).some(([sq, p]) => sq === 'e1' && p === 'K'));

  // Saved games
  check('the result is read from the game', winnerFromPgn(OPERA) === 'w' && winnerFromPgn('1. e4 *') === null);
  check('a loss as Black was won by White', filmOf({ pgn: OPERA, result: 'loss', playerColor: 'b', moves: 33 })?.winner === 'w');
  check('a shared-device game takes no side', filmOf({ pgn: OPERA, result: 'loss', playerColor: 'w', mode: 'pass_and_play', moves: 33 })?.playerColor === null);
  check('no saved moves, no film', filmOf({ result: 'win', moves: 40 }) === null && filmOf({ pgn: OPERA, result: 'win', moves: 4 }) === null);

  // With the real engine
  check('mate and stalemate are judged by the result', terminalEval(opera.plies[32].fenAfter)?.win === 100 && terminalEval(opera.startFen) === null);
  check('long games are given less time per move', timePerPosition(200) === 50 && timePerPosition(10) === 200);
  const hangs = readGame(HANGS)!;
  const steps: number[] = [];
  const t0 = Date.now();
  const real = await analyseFilm(hangs, 'w', 'w', { onProgress: e => steps.push(e.length) });
  const queen = real?.moments.find(x => hangs.plies[x.ply].san === 'Qh3');
  check('the engine finds the hung queen as the turning point', queen?.kind === 'turning' && queen.after - queen.before >= 15 && !!queen.bestSan, real?.moments);
  check('progress counts every position', steps.length === hangs.plies.length + 1 && steps[steps.length - 1] === steps.length);
  console.log(`      analysed ${steps.length} positions in ${Date.now() - t0} ms`);
  check('closing the film stops the work', (await analyseFilm(hangs, 'w', 'w', { isCancelled: () => true })) === null);

  // Words
  const locale = (l: string) => JSON.parse(readFileSync(new URL(`../locales/${l}.json`, import.meta.url), 'utf8')).film as Record<string, string>;
  const en = locale('en');
  for (const l of ['ar', 'ckb', 'kmr']) {
    const other = locale(l);
    const missing = Object.keys(en).filter(k => k !== 'moves_one' && (!other[k] || (en[k].match(/{{\w+}}/g) ?? []).some(v => !other[k].includes(v))));
    check(`${l}: every film text is translated with its values`, missing.length === 0, missing);
  }
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
})();
