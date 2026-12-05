// Run with: npx tsx src/components/spatial/movePlan.test.ts
import { Chess } from 'chess.js';
import { occupancyFromBoard, planTransition } from './movePlan';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, extra = '') => { if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${extra}`); } };
const occ = (c: Chess) => occupancyFromBoard(c.board() as any);
const play = (fen: string | undefined, san: string) => { const c = new Chess(fen); const before = occ(c); c.move(san); return { c, plan: planTransition(before, occ(c)) }; };
const j = (x: unknown) => JSON.stringify(x);

{ const { plan } = play(undefined, 'e4');
  check('a pawn move is one slide', j(plan.slides) === j([{ from: 'e2', to: 'e4' }]) && !plan.captures.length && !plan.snap); }
{ const { plan } = play(undefined, 'Nf3');
  check('a knight move is one slide', j(plan.slides) === j([{ from: 'g1', to: 'f3' }])); }
{ const c = new Chess(); for (const m of ['e4', 'd5']) c.move(m); const before = occ(c); c.move('exd5');
  const plan = planTransition(before, occ(c));
  check('a capture slides the mover and removes the captured piece', j(plan.slides) === j([{ from: 'e4', to: 'd5' }]) && j(plan.captures) === j(['d5']) && !plan.snap, j(plan)); }
{ const { plan } = play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O');
  check('kingside castling slides king and rook', plan.slides.length === 2 && plan.slides.some(s => s.from === 'e1' && s.to === 'g1') && plan.slides.some(s => s.from === 'h1' && s.to === 'f1') && !plan.snap); }
{ const { plan } = play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O-O');
  check('queenside castling slides king and rook', plan.slides.some(s => s.from === 'e1' && s.to === 'c1') && plan.slides.some(s => s.from === 'a1' && s.to === 'd1')); }
{ const { plan } = play('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6');
  check('en passant removes the pawn that is not on the landing square', j(plan.slides) === j([{ from: 'e5', to: 'd6' }]) && j(plan.captures) === j(['d5']), j(plan)); }
{ const { plan } = play('8/P3k3/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q+');
  check('promotion is a pawn slide then a swap', j(plan.promotions) === j([{ from: 'a7', to: 'a8' }]) && !plan.slides.length && !plan.snap, j(plan)); }
{ const { plan } = play('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'axb8=N');
  check('promotion with capture also removes the captured piece', j(plan.promotions) === j([{ from: 'a7', to: 'b8' }]) && j(plan.captures) === j(['b8']), j(plan)); }
{ const c = new Chess(); c.move('e4'); const after = occ(c); c.undo();
  const plan = planTransition(after, occ(c));
  check('undo slides the piece back', j(plan.slides) === j([{ from: 'e4', to: 'e2' }]) && !plan.snap); }
{ const c = new Chess(); for (const m of ['e4', 'd5', 'exd5']) c.move(m); const after = occ(c); c.undo();
  const plan = planTransition(after, occ(c));
  check('undoing a capture restores the captured piece', j(plan.slides) === j([{ from: 'd5', to: 'e4' }]) && j(plan.appears) === j(['d5']), j(plan)); }
{ const c = new Chess(); const start = occ(c); for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']) c.move(m);
  check('jumping many moves at once snaps instead of inventing motion', planTransition(occ(c), start).snap); }
{ const c = new Chess(); check('an unchanged position plans nothing', (() => { const p = planTransition(occ(c), occ(c)); return !p.slides.length && !p.captures.length && !p.appears.length && !p.snap; })()); }
{ // every legal move from a busy position is explained without snapping
  const c = new Chess('r3k2r/pp1n1ppp/2p1pn2/q2p4/1bPP4/2N1PN2/PP1B1PPP/R2QK2R w KQkq - 0 1'); const before = occ(c);
  let bad = 0;
  for (const m of c.moves({ verbose: true })) { const t = new Chess(c.fen()); t.move(m); if (planTransition(before, occ(t)).snap) bad++; }
  check('every legal move in a busy position animates', bad === 0, `(${bad} snapped)`); }
console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
