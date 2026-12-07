// Chess event system: npx tsx src/fx/fx.test.ts
// Every event is read from real chess.js games; nothing here is a hand-made event.
import { Chess } from 'chess.js';
import { detectMoveEvents, detectPositionOutcome, outcomeFromResult } from './detect';
import { ChessEventManager, type FxDelivery } from './manager';
import { reduceMotion } from './animations';
import { fxThemeFor } from './theme';
import { ChessSoundManager, FX_SOUND_IDS, type FxSoundId } from './sound';
import { soundManager } from '../utils/audio';
import type { Cue } from './plan';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++; else { failed++; console.error('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)); }
};
const play = (moves: string[], fen?: string) => { const g = fen ? new Chess(fen) : new Chess(); moves.forEach(m => g.move(m)); return g; };
const types = (g: Chess) => detectMoveEvents(g).map(e => e.type);

// --- detection on real games ------------------------------------------------------------

check('no move, no events', detectMoveEvents(new Chess()).length === 0);
check('quiet move', types(play(['e4'])).join() === 'move');

const chk = detectMoveEvents(play(['e4', 'f5', 'Qh5+']));
check('check: detected', chk.map(e => e.type).join() === 'move,check', chk.map(e => e.type));
check('check: king square and attacker', chk[1].kingSquare === 'e8' && chk[1].checkers?.join() === 'h5', chk[1]);

const cap = detectMoveEvents(play(['e4', 'd5', 'exd5']));
check('capture: pawn takes pawn', cap[0].type === 'capture' && cap[0].move.captured === 'p' && cap[0].move.capturedSquare === 'd5', cap[0].move);

const ep = detectMoveEvents(play(['e4', 'a6', 'e5', 'd5', 'exd6']));
check('en passant: detected', ep[0].type === 'en_passant', ep[0]);
check('en passant: removed pawn is on d5, not the target square', ep[0].move.capturedSquare === 'd5' && ep[0].move.to === 'd6', ep[0].move);

const ooW = detectMoveEvents(play(['O-O'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'));
check('castling king side: rook path', ooW[0].type === 'castling' && ooW[0].move.rookFrom === 'h1' && ooW[0].move.rookTo === 'f1', ooW[0].move);
const oooB = detectMoveEvents(play(['O-O-O'], 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1'));
check('castling queen side (black): rook path', oooB[0].type === 'castling' && oooB[0].move.rookFrom === 'a8' && oooB[0].move.rookTo === 'd8', oooB[0].move);

const promo = detectMoveEvents(play(['a8=Q'], '8/P7/8/8/8/8/7k/K7 w - - 0 1'));
check('promotion: queen', promo.map(e => e.type).join() === 'promotion' && promo[0].move.promotion === 'q', promo.map(e => e.type));
for (const p of ['R', 'B', 'N'] as const) {
  const ev = detectMoveEvents(play([`a8=${p}`], '8/P7/8/8/8/8/7k/K7 w - - 0 1'));
  check(`promotion: ${p}`, ev.some(e => e.type === 'promotion' && e.move.promotion === p.toLowerCase()), ev.map(e => [e.type, e.move.promotion]));
}
const capPromo = detectMoveEvents(play(['axb8=N'], '1n6/P7/8/8/8/8/8/k6K w - - 0 1'));
check('capture + promotion: both events', capPromo.map(e => e.type).join() === 'capture,promotion', capPromo.map(e => e.type));

for (const [piece, fen, san] of [
  ['n', '4k3/8/8/3n4/8/4N3/8/4K3 w - - 0 1', 'Nxd5'],
  ['b', '4k3/8/8/3b4/8/1B6/8/4K3 w - - 0 1', 'Bxd5'],
  ['r', '4k3/8/8/3r4/8/8/8/3RK3 w - - 0 1', 'Rxd5'],
  ['q', '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1', 'Qxd5'],
] as const) {
  const ev = detectMoveEvents(play([san], fen));
  check(`capture of a ${piece}`, ev[0].type === 'capture' && ev[0].move.captured === piece, ev[0].move);
}

// Fool's mate
const mate = play(['f3', 'e5', 'g4', 'Qh4#']);
const mateEv = detectMoveEvents(mate);
check('mating move: check event with the queen as checker', mateEv.at(-1)?.type === 'check' && mateEv.at(-1)?.checkers?.join() === 'h4', mateEv);
const mo = detectPositionOutcome(mate);
check('checkmate: outcome, winner black, loser white', mo?.type === 'checkmate' && mo.winner === 'b' && mo.loser === 'w', mo);
check('checkmate: the mated king stays on its square (e1)', mo?.kingSquares?.w === 'e1', mo?.kingSquares);
check('checkmate: board still has both kings (no king capture)', mate.board().flat().filter(p => p?.type === 'k').length === 2);

const stale = play(['Qf7'], '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1');
check('stalemate', detectPositionOutcome(stale)?.type === 'stalemate' && detectPositionOutcome(stale)?.loser === 'b', detectPositionOutcome(stale));

const rep = play(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
const repO = detectPositionOutcome(rep);
check('threefold repetition', repO?.type === 'threefold', repO?.type);
check('threefold: echoes are the knights that shuffled', !!repO?.echoes?.length && repO!.echoes!.every(e => e.type === 'n'), repO?.echoes);

const ins = play(['Kxb2'], 'k7/8/8/8/8/8/1r6/K7 w - - 0 1');
check('insufficient material', detectPositionOutcome(ins)?.type === 'insufficient', detectPositionOutcome(ins)?.type);

const fifty = play(['Ra2'], '7k/8/8/8/8/8/8/R6K w - - 99 80');
const fiftyO = detectPositionOutcome(fifty);
check('fifty-move rule', fiftyO?.type === 'fifty_move' && fiftyO.halfmoves === 100, fiftyO);
check('game in progress: no outcome', detectPositionOutcome(play(['e4', 'e5'])) === null);

// --- recorded results ---------------------------------------------------------------------

const mid = play(['e4', 'e5', 'Nf3']);
const R = (winner: 'w' | 'b' | 'draw', reason: string, g = mid, status?: string) => outcomeFromResult({ winner, reason, status }, g, 'classic');
check('result: White resigned', R('b', 'White resigned')?.type === 'resignation' && R('b', 'White resigned')?.loser === 'w');
check('result: online named resignation', R('w', 'Bob resigned the match')?.loser === 'b');
check('result: timeout', R('w', 'Black ran out of time')?.type === 'timeout' && R('w', 'Black ran out of time')?.loser === 'b');
const tDraw = R('draw', 'White ran out of time, but Black has no mating material');
check('result: timeout drawn for lack of material', tDraw?.type === 'timeout' && tDraw.winner === 'draw' && tDraw.loser === 'w', tDraw);
check('result: draw agreed', R('draw', 'Draw agreed by both players')?.type === 'draw_agreed');
check('result: abandoned', R('w', 'abandoned')?.type === 'abandoned');
check('result: stalemate from the board', R('draw', 'Draw by stalemate.', stale)?.type === 'stalemate');
check('result: stalemate the board does not show is not played', R('draw', 'Draw by stalemate.') === null);
check('result: Executed', R('b', 'Executed', mate)?.variant === 'execution' && R('b', 'Executed', mate)?.variantChosen === true);
check('result: Spared', R('b', 'Spared', mate)?.variant === 'mercy');
check('result: bot executed', R('b', 'by checkmate (executed)', mate)?.variant === 'execution');
check('result: plain checkmate takes the style setting', outcomeFromResult({ winner: 'b', reason: 'by checkmate' }, mate, 'mercy')?.variant === 'mercy');
check('result: online checkmate text', R('b', 'Checkmate — Black wins', mate)?.type === 'checkmate');
check('result: checkmate claimed on a non-mate position is never shown', R('w', 'Executed') === null && R('w', 'by checkmate') === null);
check('result: cancelled match has no cinematic', R('draw', 'Match was cancelled') === null);

// --- manager ------------------------------------------------------------------------------

class StubSound {
  played: FxSoundId[] = [];
  after: FxSoundId[] = [];
  setPack() {}
  setEventVolumes() {}
  stopAll() {}
  play(id: FxSoundId) { this.played.push(id); return true; }
  playAfterCurrent(id: FxSoundId) { this.after.push(id); return true; }
}
const mk = () => {
  const s = new StubSound();
  const m = new ChessEventManager(s as unknown as ChessSoundManager);
  m.reducedMotion = () => false;
  const got: FxDelivery[] = [];
  m.subscribe(d => got.push(d));
  return { m, s, got };
};

{
  const { m, s, got } = mk();
  const g = new Chess();
  m.ingestGame('main', g); // first sight: silent
  g.move('e4'); m.ingestGame('main', g);
  check('manager: quiet move plays the move sound, no animation', s.played.join() === 'move' && got.length === 0, { played: s.played, got: got.length });
  m.ingestGame('main', g);
  check('manager: the same position again is not replayed', s.played.length === 1);
  g.move('f5'); g.move('Qh5'); // two moves at once (loaded): silent
  m.ingestGame('main', g);
  check('manager: a jump of two moves is silent', s.played.length === 1);
  g.move('g6'); m.ingestGame('main', g);
  g.move('Qxg6'); m.ingestGame('main', g);
  check('manager: capture with check plays the check sound only', s.played.at(-1) === 'check' && s.played.length === 3, s.played);
  check('manager: capture and check both animate', got.some(d => d.event.type === 'capture' && d.plan?.cues.some(c => c.kind === 'ghost')) && got.some(d => d.event.type === 'check' && d.plan?.cues.some(c => c.kind === 'pulse')));
  const undo = new Chess(); undo.move('e4'); undo.move('f5'); undo.move('Qh5');
  m.ingestGame('main', undo);
  check('manager: undo is silent', s.played.length === 3);
  check('manager: an illegal move never reaches the board', (() => { try { g.move('Ke5'); return false; } catch { return true; } })() && s.played.length === 3);
}

{
  // Redo in pass-and-play adds exactly one move, so the screen records it silently first.
  const { m, s } = mk();
  const g = new Chess(); g.move('e4');
  m.ingestGame('app', g);
  const back = new Chess();
  m.silence('app', back); m.ingestGame('app', back); // undo
  const redo = new Chess(); redo.move('e4');
  m.silence('app', redo); m.ingestGame('app', redo); // redo
  check('manager: undo and redo recorded with silence() play nothing', s.played.length === 0, s.played);
  redo.move('e5'); m.ingestGame('app', redo);
  check('manager: the next real move after a redo still plays', s.played.join() === 'move', s.played);
}

{
  // A new game started from the position already on screen: its first move must still play.
  const { m, s } = mk();
  m.ingestGame('app', new Chess());
  m.reset();
  const g = new Chess(); // same opening position, so the screen's feed does not run again
  g.move('e4'); m.ingestGame('app', g);
  check('manager: first move of a new game from the same position plays', s.played.join() === 'move', s.played);
}

{
  const { m, s, got } = mk();
  m.setGameContext({ pov: 'w' });
  const ev = m.ingestResult({ winner: 'b', reason: 'Executed' }, mate);
  check('manager: execution plays the execution sound then defeat for the loser', s.played.at(-1) === 'execution' && s.after.join() === 'defeat', { p: s.played, a: s.after });
  const plan = got.at(-1)!.plan!;
  check('manager: execution plan is cinematic and ends with a CHECKMATE title', plan.cinematic && plan.cues.some(c => c.kind === 'title' && (c as Extract<Cue, { kind: 'title' }>).title === 'CHECKMATE'));
  check('manager: execution topples the real king square', plan.cues.some(c => c.kind === 'piece' && c.square === 'e1' && ['shatter', 'fall', 'topple'].includes(c.effect)), plan.cues);
  check('manager: busy while the cinematic plays', m.busy);
  m.skip();
  check('manager: skip ends the cinematic', !m.busy);
  check('manager: the same result twice is played once', m.ingestResult({ winner: 'b', reason: 'Executed' }, mate) === null && !!ev);
}

{
  const { m, got } = mk();
  m.ingestResult({ winner: 'b', reason: 'Spared' }, mate);
  const plan = got.at(-1)!.plan!;
  check('manager: mercy plan: attacker approaches, king bows, light, MERCY title',
    plan.cues.some(c => c.kind === 'piece' && c.effect === 'approach' && c.square === 'h4')
    && plan.cues.some(c => c.kind === 'piece' && c.effect === 'bow' && c.square === 'e1')
    && plan.cues.some(c => c.kind === 'light')
    && plan.cues.some(c => c.kind === 'title' && (c as Extract<Cue, { kind: 'title' }>).title === 'MERCY'), plan.cues.map(c => c.kind));
  check('manager: mercy has no impact or fall', !plan.cues.some(c => c.kind === 'impact' || (c.kind === 'piece' && ['fall', 'shatter', 'topple'].includes(c.effect))));
}

{
  const { m, got } = mk();
  m.configure({ checkmateStyle: 'classic' });
  m.ingestResult({ winner: 'b', reason: 'by checkmate' }, mate);
  check('manager: classic style: no darkness, just the title', !got.at(-1)!.plan!.cues.some(c => c.kind === 'shade' || c.kind === 'impact'));
  const { m: m2, got: g2 } = mk();
  m2.configure({ checkmateStyle: 'random' });
  m2.random = () => 0.9;
  m2.ingestResult({ winner: 'b', reason: 'by checkmate' }, mate);
  check('manager: random style picks execution or mercy', g2.at(-1)!.plan!.event === 'checkmate:mercy', g2.at(-1)!.plan!.event);
  const { m: m3, got: g3 } = mk();
  m3.configure({ checkmateStyle: 'mercy' });
  m3.ingestResult({ winner: 'b', reason: 'Executed' }, mate);
  check('manager: a player\'s Execute overrides the style setting', g3.at(-1)!.plan!.event === 'checkmate:execution');
}

{
  const { m, got } = mk();
  m.setGameContext({ pov: 'b' });
  m.ingestResult({ winner: 'b', reason: 'White resigned' }, mid);
  const p = got.at(-1)!.plan!;
  check('manager: resignation: king bows, no darkness, no impact (not a checkmate)',
    p.cues.some(c => c.kind === 'piece' && c.effect === 'bow' && c.square === 'e1') && !p.cues.some(c => c.kind === 'shade' || c.kind === 'impact'), p.cues.map(c => c.kind));
  check('manager: resignation title', p.cues.some(c => c.kind === 'title' && (c as Extract<Cue, { kind: 'title' }>).title === 'RESIGNATION'));
}

{
  const { m, s, got } = mk();
  m.ingestResult({ winner: 'w', reason: 'Black ran out of time' }, mid);
  const p = got.at(-1)!.plan!;
  check('manager: timeout: wave from the clock edge to the king, TIME OUT', p.cues.some(c => c.kind === 'wave' && typeof c.from === 'object' && c.to === 'e8') && p.cues.some(c => c.kind === 'title' && (c as Extract<Cue, { kind: 'title' }>).title === 'TIME OUT'));
  check('manager: timeout has its own sound', s.played.at(-1) === 'timeout');
}

for (const [name, g, reason, title, cueKind] of [
  ['stalemate', stale, 'Draw by stalemate.', 'STALEMATE', 'ripple'],
  ['threefold', rep, 'Draw by threefold repetition.', 'THREEFOLD REPETITION', 'echo'],
  ['insufficient', ins, 'Draw by insufficient material.', 'DRAW', 'side'],
  ['fifty', fifty, 'Draw by the fifty-move rule.', 'DRAW', 'counter'],
  ['agreed', mid, 'Draw agreed by both players', 'DRAW AGREED', 'pulse'],
] as const) {
  const { m, s, got } = mk();
  m.ingestResult({ winner: 'draw', reason }, g);
  const p = got.at(-1)?.plan;
  check(`manager: ${name}: title and its own cue`, !!p && p.cues.some(c => c.kind === 'title' && (c as Extract<Cue, { kind: 'title' }>).title === title) && p.cues.some(c => c.kind === cueKind), p?.cues.map(c => c.kind));
  check(`manager: ${name}: no victory or defeat effects`, !!p && !p.cues.some(c => c.kind === 'side' && (c.effect === 'shimmer' || c.effect === 'dim')) && s.after.length === 0, { after: s.after });
}

{
  const { m, got } = mk();
  m.configure({ animations: false });
  const g = new Chess(); m.ingestGame('a', g); g.move('e4'); g.move('d5'); m.ingestGame('a', new Chess());
  m.ingestResult({ winner: 'b', reason: 'Executed' }, mate);
  check('manager: animations off: events still delivered without plans', got.length > 0 && got.every(d => d.plan === null));
  check('manager: animations off: never busy', !m.busy);
}

{
  const { m, s, got } = mk();
  m.setGameContext({ pov: 'w' });
  m.emitConnection('b', false, mid.fen(), 3);
  m.emitConnection('b', false, mid.fen(), 3);
  check('manager: disconnect once, offline effect and banner', got.length === 1 && got[0].plan!.cues.some(c => c.kind === 'side' && c.effect === 'offline') && got[0].plan!.cues.some(c => c.kind === 'banner'));
  m.emitConnection('b', true, mid.fen(), 3);
  check('manager: reconnect restores', got.length === 2 && got[1].event.type === 'reconnect' && s.played.join() === 'disconnect,reconnect', s.played);
  m.emitConnection('w', true, mid.fen(), 3);
  check('manager: reconnect without a disconnect is ignored', got.length === 2);
  check('manager: a disconnect is never an outcome', !got.some(d => d.plan?.cinematic));
}

{
  const { m, got } = mk();
  m.reducedMotion = () => true;
  m.ingestResult({ winner: 'b', reason: 'Executed' }, mate);
  const p = got.at(-1)!.plan!;
  check('reduced motion: no falls, shakes, ripples or waves', !p.cues.some(c => c.kind === 'ripple' || c.kind === 'wave' || (c.kind === 'piece' && ['shake', 'fall', 'shatter', 'topple'].includes(c.effect))), p.cues.map(c => c.kind));
  check('reduced motion: the title and result are still shown', p.cues.some(c => c.kind === 'title'));
  check('reduced motion: ghost captures only fade', reduceMotion([{ kind: 'ghost', square: 'd5', piece: { type: 'q', color: 'b' }, style: 'dissolve', color: '#fff', start: 0, dur: 900 }])[0].kind === 'ghost');
}

{
  const { m, got } = mk();
  m.configure({ captures: false });
  const g = play(['e4', 'd5']); m.ingestGame('x', g); g.move('exd5'); m.ingestGame('x', g);
  check('captures off: no capture animation', !got.some(d => d.plan?.cues.some(c => c.kind === 'ghost')));
}

// --- themes ---------------------------------------------------------------------------------

check('theme: Blue Obsidian is electric with its pack', fxThemeFor('obsidian-blue').style === 'electric' && fxThemeFor('obsidian-blue').sound === 'obsidian');
check('theme: Peshmerga is battlefield, its king falls', fxThemeFor('peshmerga').style === 'battlefield' && fxThemeFor('peshmerga').executionKing === 'fall');
check('theme: Classic is minimal and restrained', fxThemeFor('classic').style === 'minimal' && fxThemeFor('classic').motion < 1);
check('theme: unknown theme falls back to standard', fxThemeFor('custom').id === 'standard');
check('theme: theme effects off uses standard', fxThemeFor('peshmerga', false).id === 'standard');
{
  const { m, got } = mk();
  m.configure({ boardTheme: 'obsidian-blue' });
  m.ingestResult({ winner: 'b', reason: 'Executed' }, mate);
  check('theme: obsidian execution shatters', got.at(-1)!.plan!.cues.some(c => c.kind === 'piece' && c.effect === 'shatter'));
  const { m: m2, got: g2 } = mk();
  m2.configure({ boardTheme: 'peshmerga' });
  m2.ingestResult({ winner: 'b', reason: 'Executed' }, mate);
  check('theme: peshmerga execution falls', g2.at(-1)!.plan!.cues.some(c => c.kind === 'piece' && c.effect === 'fall'));
}

// --- sound manager over a fake audio context -------------------------------------------------

class FakeParam { value = 0; setValueAtTime() { return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime(v: number) { if (!(v > 0)) throw new Error('exp ramp to ' + v); return this; } cancelScheduledValues() { return this; } }
let nodes = 0;
class FakeNode { gain = new FakeParam(); frequency = new FakeParam(); Q = new FakeParam(); threshold = new FakeParam(); ratio = new FakeParam(); type = ''; buffer: unknown = null; connect() { return this; } disconnect() {} start() {} stop() {} }
const fakeCtx = {
  currentTime: 0, sampleRate: 8000, destination: new FakeNode(),
  createGain: () => { nodes++; return new FakeNode(); }, createOscillator: () => { nodes++; return new FakeNode(); },
  createBiquadFilter: () => { nodes++; return new FakeNode(); }, createBufferSource: () => { nodes++; return new FakeNode(); },
  createDynamicsCompressor: () => new FakeNode(),
  createBuffer: (_c: number, len: number, rate: number) => ({ sampleRate: rate, getChannelData: () => new Float32Array(len) }),
};
(soundManager as unknown as { getAudio: () => unknown }).getAudio = () => ({ ctx: fakeCtx, enabled: true, volume: 0.7, theme: 'obsidian' });
(soundManager as unknown as { playMove: () => void }).playMove = () => {};
for (const pack of ['standard', 'obsidian', 'peshmerga', 'classic'] as const) {
  let ok = true;
  for (const id of FX_SOUND_IDS) {
    const sm = new ChessSoundManager();
    sm.setPack(pack);
    const before = nodes;
    try { sm.play(id); } catch (e) { ok = false; console.error(pack, id, e); }
    if (id !== 'move' && nodes === before) { ok = false; console.error('silent', pack, id); }
  }
  check(`sound: every event has a real synthesized sound in the ${pack} pack`, ok);
}
{
  const sm = new ChessSoundManager();
  check('sound: first sound plays', sm.play('execution'));
  check('sound: a lower sound does not cut into a cinematic sound', !sm.play('check'));
  check('sound: duplicate within 150 ms dropped', !sm.play('execution'));
  sm.setMuted(true);
  check('sound: muted plays nothing', !sm.play('victory'));
  sm.setMuted(false);
  sm.setEventVolume('check', 0.2);
  check('sound: per-event volume is kept', sm.levelOf('check') === 0.2);
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
