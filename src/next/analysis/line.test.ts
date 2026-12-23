import { START, emptyLine, fromParams, playMove, positionAt, readGame, scoreText, toParams } from './line';
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(got)}`}`); };
const e4 = playMove(emptyLine(), 'e2', 'e4')!;
const e5 = playMove(e4, 'e7', 'e5')!;
check('both sides can move', e5.san.join(' ') === 'e4 e5' && e5.at === 2);
check('an illegal move is refused', playMove(e5, 'e4', 'e5') === null);
const back = { ...e5, at: 1 };
check('the same move steps forward, another replaces the rest', playMove(back, 'e7', 'e5')!.uci.length === 2 && playMove(back, 'c7', 'c5')!.san.join(' ') === 'e4 c5');
const pgn = readGame('[White "A"]\n[Black "B"]\n\n1. e4 {best} e5 2. Nf3 (2. f4) Nc6 1-0');
check('a PGN with comments and side lines opens at its first position', pgn?.san.join(' ') === 'e4 e5 Nf3 Nc6' && pgn.at === 0, pgn);
const fen = '8/P6k/8/8/8/8/7K/8 w - - 0 1';
const queen = playMove(readGame(fen)!, 'a7', 'a8', 'q')!;
check('a position opens and pawns promote', queen.uci[0] === 'a7a8q' && positionAt(queen).get('a8')?.type === 'q');
check('a PGN from a set position keeps it', readGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. a8=N Kg7`)?.start === fen, readGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. a8=N Kg7`));
check('other text is refused', readGame('hello') === null && readGame('') === null);
for (const [name, line] of [['a game', { ...e5, at: 1 }], ['a set position', queen]] as const) {
  const r = fromParams(toParams(line, 'b'));
  check(`${name} survives the address`, JSON.stringify(r.line) === JSON.stringify(line) && r.side === 'b', r);
}
check('a damaged address opens what it can', fromParams('moves=e2e4.zz.e7e5&at=99&fen=bad').line.san.join() === 'e4' && fromParams('').line.start === START);
check('scores are from White\'s side', scoreText(130, null, 'w') === '+1.3' && scoreText(130, null, 'b') === '-1.3' && scoreText(0, 3, 'b') === 'Black mates in 3' && scoreText(0, -2, 'b') === 'White mates in 2');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
