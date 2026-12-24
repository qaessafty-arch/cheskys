import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { reviewGame, type ReviewedMistake } from '../../coach/review';
import { engine } from '../../engine/client';
import { winningChance } from '../../utils/chessEngine';
import { copyText } from '../../utils/clipboard';
import { detectOpening } from '../../utils/openings';
import { START, emptyLine, fromParams, playMove, positionAt, readGame, scoreText, toParams, type Line } from '../analysis/line';
import { useMoveSounds } from '../board/sounds';
import { Stage } from '../board/Stage';
import { useBoardView } from '../arena/settings';
import { boardColumn, boardPage } from '../board/layout';
import { Button } from '../design/Button';
import { pathFor } from '../router';

const card = 'slab p-5';
const THINK = { depth: 14, timeMs: 1200 };
const REVIEW = { depth: 10, timeMs: 250 };
const WORD = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };

interface Thought { score: string; white: number; best: string }

/** What the engine (in its own thread) says about the position on the board. */
function useEngine(line: Line): Thought | 'thinking' | 'failed' | { over: string } {
  const game = useMemo(() => positionAt(line), [line]);
  const [thought, setThought] = useState<Thought | 'thinking' | 'failed'>('thinking');
  const fen = game.fen();
  useEffect(() => {
    if (game.isGameOver()) return;
    let here = true;
    setThought('thinking');
    // Stepping quickly through a game asks only about the position it stops on.
    const t = setTimeout(() => {
      engine.search({ fen }, THINK).then(r => {
        if (!here) return;
        const g = positionAt(line);
        const best: string[] = [];
        for (const u of (r.pv.length ? r.pv : r.bestMove ? [r.bestMove] : []).slice(0, 6)) {
          try { best.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
        }
        const pawns = r.mateIn !== null ? Math.sign(r.mateIn || 1) * 50 : r.score / 100;
        const chance = winningChance(pawns);
        setThought({ score: scoreText(r.score, r.mateIn, game.turn()), white: game.turn() === 'w' ? chance : 100 - chance, best: best.join(' ') });
      }, () => here && setThought('failed'));
    }, 250);
    return () => { here = false; clearTimeout(t); };
  }, [fen]);
  if (game.isCheckmate()) return { over: `Checkmate. ${game.turn() === 'w' ? 'Black' : 'White'} won.` };
  if (game.isGameOver()) return { over: 'Draw.' };
  return thought;
}

export default function Analysis() {
  const first = useRef(fromParams(window.location.search));
  const [line, setLine] = useState(first.current.line);
  const [side, setSide] = useState(first.current.side);
  const [copied, setCopied] = useState(false);
  const thought = useEngine(line);
  const params = toParams(line, side);
  useEffect(() => {
    // The address follows the game, without adding a step to Back for every move.
    window.history.replaceState(null, '', `${pathFor('analysis')}${params ? `?${params}` : ''}`);
    setCopied(false);
  }, [params]);

  const deep = useBoardView().mode === '3d';
  const game = useMemo(() => positionAt(line), [line]);
  const turn = game.turn();
  useMoveSounds(game.fen(), useMemo(() => line.san.slice(0, line.at), [line]));
  const lastUci = line.uci[line.at - 1];
  const opening = line.start === START ? detectOpening(line.san.slice(0, line.at)) : null;
  const go = (at: number) => setLine(l => ({ ...l, at: Math.min(l.uci.length, Math.max(0, at)) }));
  const move = (from: string, to: string, promotion?: string) => {
    const next = playMove(line, from, to, promotion);
    if (next) setLine(next);
  };
  const open = (l: Line) => { setLine(l); };

  return (
    <div className={deep ? 'mx-auto grid max-w-[120rem] grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-6 short:grid-cols-[calc(100dvh-9rem)_minmax(0,1fr)] short:gap-x-28' : boardPage}>
      <section aria-label="Position" className={deep ? 'min-w-0 space-y-3' : boardColumn}>
        <Stage className={deep ? 'max-sm:-mx-4 h-[min(100vw,calc(100dvh-16rem))] lg:h-[calc(100dvh-11rem)]' : 'aspect-square w-full'} fen={game.fen()} last={lastUci ? { from: lastUci.slice(0, 2), to: lastUci.slice(2, 4) } : null} side={side} mover={turn} canMove onMove={move} />
        <div className="grid grid-cols-4 gap-2">
          <Button look="secondary" className="!px-1" disabled={line.at === 0} onClick={() => go(0)} aria-label="Start"><ChevronFirst aria-hidden /></Button>
          <Button look="secondary" className="!px-1" disabled={line.at === 0} onClick={() => go(line.at - 1)} aria-label="Back"><ChevronLeft aria-hidden /></Button>
          <Button look="secondary" className="!px-1" disabled={line.at === line.uci.length} onClick={() => go(line.at + 1)} aria-label="Forward"><ChevronRight aria-hidden /></Button>
          <Button look="secondary" className="!px-1" disabled={line.at === line.uci.length} onClick={() => go(line.uci.length)} aria-label="End"><ChevronLast aria-hidden /></Button>
        </div>
      </section>

      <div className="min-w-0 space-y-4">
        <section aria-label="Engine" className={card}>
          {typeof thought === 'object' && 'over' in thought ? <p role="status" className="font-semibold">{thought.over}</p>
            : thought === 'failed' ? <p role="alert" className="text-sm">The engine could not start in this browser.</p>
            : (
              <div aria-busy={thought === 'thinking'} className="space-y-2">
                <p className="text-sm text-text-secondary">{turn === 'w' ? 'White' : 'Black'} to move{opening ? `, ${opening.name}` : ''}</p>
                <p className="display text-4xl tabular-nums" dir="ltr">{thought === 'thinking' ? 'Thinking…' : thought.score}</p>
                {/* White's winning chance, drawn. */}
                <div aria-hidden dir="ltr" className="h-3 overflow-hidden rounded-md bg-surface-raised"><div className="h-full bg-text-primary" style={{ width: `${thought === 'thinking' ? 50 : thought.white}%` }} /></div>
                <p className="min-h-10 text-sm" dir="ltr">{thought !== 'thinking' && thought.best && <><span className="text-text-secondary">Best: </span>{thought.best}</>}</p>
              </div>
            )}
        </section>

        <section aria-label="Moves" className={card}>
          <h2 className="display text-xl">Moves</h2>
          {!line.san.length ? <p className="mt-1 text-sm text-text-secondary">Move the pieces, or open a game below.</p> : (
            <ol dir="ltr" className="mt-2 flex max-h-56 flex-wrap gap-x-1 overflow-y-auto text-sm">
              {line.san.map((san, i) => {
                const startsWithBlack = line.start.split(' ')[1] === 'b';
                const half = i + (startsWithBlack ? 1 : 0);
                return (
                  <li key={i}><button type="button" aria-current={i === line.at - 1 ? 'step' : undefined} onClick={() => go(i + 1)}
                    className="min-h-11 min-w-11 rounded-md px-2 aria-[current]:bg-surface-raised aria-[current]:font-semibold aria-[current]:text-accent-text">
                    {(half % 2 === 0 || i === 0) && <span className="text-text-secondary">{Math.floor(half / 2) + Number(line.start.split(' ')[5] || 1)}.{half % 2 ? '..' : ''} </span>}{san}</button></li>
                );
              })}
            </ol>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button look="secondary" onClick={() => setSide(s => (s === 'w' ? 'b' : 'w'))}>Turn the board</Button>
            <Button look="secondary" onClick={async () => setCopied(await copyText(window.location.href))}>{copied ? 'Copied' : 'Copy link'}</Button>
            {(line.uci.length > 0 || line.start !== START) && <Button look="secondary" onClick={() => open(emptyLine())}>Clear</Button>}
          </div>
        </section>

        {line.uci.length > 1 && <Review key={`${line.start} ${line.uci.join()} ${side}`} line={line} side={side} onShow={at => go(at)} />}
        <Open onOpen={open} />
      </div>
    </div>
  );
}

/** Finds the moves that lost real winning chances for the side at the bottom. */
function Review({ line, side, onShow }: { line: Line; side: 'w' | 'b'; onShow: (at: number) => void }) {
  const [state, setState] = useState<'idle' | 'failed' | { done: number; total: number } | ReviewedMistake[]>('idle');
  const stopped = useRef(false);
  useEffect(() => { stopped.current = false; return () => { stopped.current = true; }; }, []);
  const who = side === 'w' ? 'White' : 'Black';
  const run = () => {
    setState({ done: 0, total: 0 });
    reviewGame(line.start, line.san, side, fen => engine.search({ fen }, REVIEW), {
      isCancelled: () => stopped.current,
      onProgress: (done, total) => { if (!stopped.current) setState({ done, total }); },
    }).then(found => { if (!stopped.current) setState(found); }, () => { if (!stopped.current) setState('failed'); });
  };
  return (
    <section aria-label="Review" className={card}>
      <h2 className="display text-xl">Review {who}&apos;s moves</h2>
      {state === 'idle' ? <><p className="mb-3 mt-1 text-sm text-text-secondary">Finds the moves that gave away winning chances. To review the other side, turn the board.</p><Button onClick={run}>Review</Button></>
        : state === 'failed' ? <><p role="alert" className="mb-3 mt-1 text-sm">The review stopped. Try again.</p><Button onClick={run}>Review</Button></>
        : !Array.isArray(state) ? <p role="status" className="mt-1 text-sm">Checking{state.total ? ` move ${Math.min(state.done + 1, state.total)} of ${state.total}` : ''}…</p>
        : !state.length ? <p role="status" className="mt-1 text-sm">No big mistakes found.</p>
        : <>
          <p role="status" className="mt-1 text-sm text-text-secondary">{state.length === 1 ? '1 costly move' : `${state.length} costly moves`}</p>
          <ul className="mt-2 divide-y divide-border">{state.map(m => (
            <li key={m.id} className="space-y-1 py-3 text-sm">
              <p dir="ltr" className="font-semibold">{m.moveLabel} {m.playedSan} <span className={m.severity === 'blunder' ? 'text-danger' : 'text-warning'}>{WORD[m.severity]}</span></p>
              <p className="text-text-secondary">{m.explanation}</p>
              <Button look="secondary" onClick={() => onShow(m.ply)}>Show the position</Button>
            </li>
          ))}</ul>
        </>}
    </section>
  );
}

function Open({ onOpen }: { onOpen: (l: Line) => void }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const l = readGame(text);
    setBad(!l);
    if (l) { onOpen(l); setText(''); }
  };
  return (
    <form onSubmit={submit} className={`${card} space-y-3`}>
      <h2 className="display text-xl">Open a game</h2>
      <label className="block space-y-1 text-sm"><span>Paste a game (PGN) or a position (FEN)</span>
        <textarea dir="ltr" required rows={3} spellCheck={false} aria-invalid={bad} aria-describedby={bad ? 'open-problem' : undefined} value={text} onChange={e => { setText(e.target.value); setBad(false); }} className="w-full rounded-md border border-border-strong bg-background p-3 text-base text-text-primary" />
      </label>
      {bad && <p id="open-problem" role="alert" className="text-sm text-danger">This is not a game or a position that can be opened.</p>}
      <Button type="submit" look="secondary">Open</Button>
    </form>
  );
}
