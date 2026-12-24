import { Suspense, lazy, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Chess, type Square } from 'chess.js';
import { ChessPiece } from '../../components/ChessPiece';
import type { PieceColor } from '../../types/chess';
import type { ArenaScene, Marks } from '../arena/scene';
import { levelFor, setBoardView, useBoardView } from '../arena/settings';
import { worldById } from '../look/find';
import { Button } from '../design/Button';
import { plannedTargets } from './plan';

/** The 3D code is not kept for use offline; without it the flat board is shown. */
const Arena = lazy(() => import('../arena/Arena').catch(() => { setBoardView({ mode: '2d' }, false); return { default: () => null }; }));
/** The flat size of the grid that lies over the 3D board; the same as in Arena. */
const GRID = 800;

const FILES = 'abcdefgh';
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;
const COLOURS = { w: 'white', b: 'black' } as const;
const PROMOTIONS = ['q', 'r', 'b', 'n'] as const;

/** What a press began: carrying a piece, turning the view, or drawing an arrow. */
interface Press { square: string | null; x: number; y: number; kind: 'piece' | 'view' | 'arrow'; moved: boolean }

/**
 * The chess board, flat or in 3D: tap or click two squares, drag, or use the arrow keys and Enter.
 * It only proposes legal moves; the caller sends them. In 3D the same grid of squares lies over the
 * drawn board, so keyboards and screen readers work alike in both.
 */
export function Board({ fen, last, side, mover = side, canMove, plan = false, stage = false, onMove, onPick, marks, arrows, label = 'Chess board' }: {
  fen: string;
  last?: { from: string; to: string } | null;
  /** Shown at the bottom. */
  side: PieceColor;
  /** Whose pieces may be picked up, when it is not the side at the bottom. */
  mover?: PieceColor;
  canMove: boolean;
  /** A move may be planned while the other side thinks. It is played at once when the turn comes, if it is legal then. */
  plan?: boolean;
  /** May be shown in 3D. It then fills its parent, which must have a size. */
  stage?: boolean;
  onMove?: (from: string, to: string, promotion?: string) => void;
  /** A question about a square: any square can be chosen. */
  onPick?: (square: string) => void;
  /** Squares to point out. */
  marks?: string[];
  /** Arrows from the page, such as the engine's best move. */
  arrows?: { from: string; to: string }[];
  label?: string;
}) {
  const game = useMemo(() => new Chess(fen), [fen]);
  const view = useBoardView();
  const deep = stage && view.mode === '3d';
  const [from, setFrom] = useState<string | null>(null);
  const [promote, setPromote] = useState<{ from: string; to: string } | null>(null);
  const [cursor, setCursor] = useState(side === 'w' ? 'e2' : 'e7');
  const [planned, setPlanned] = useState<{ from: string; to: string } | null>(null);
  const [drawn, setDrawn] = useState<{ from: string; to: string }[]>([]);
  const grid = useRef<HTMLDivElement>(null);
  const scene = useRef<ArenaScene | null>(null);
  const press = useRef<Press | null>(null);
  const planning = plan && !canMove;

  // A new position, or losing the turn, ends whatever was picked up.
  useEffect(() => { setFrom(null); setPromote(null); setDrawn([]); }, [fen, canMove]);
  useEffect(() => { if (!plan && !canMove) setPlanned(null); }, [plan, canMove]);
  useEffect(() => {
    if (!canMove || !planned) return;
    setPlanned(null);
    const move = game.moves({ square: planned.from as Square, verbose: true }).find(m => m.to === planned.to);
    if (move && move.color === mover) onMove?.(planned.from, planned.to, move.promotion ? 'q' : undefined);
    // Runs when the turn comes; onMove is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canMove, planned, game]);

  const targets = useMemo(() => new Set<string>(!from ? [] : canMove ? game.moves({ square: from as Square, verbose: true }).map(m => m.to) : planning ? plannedTargets(fen, from, mover) : []), [game, fen, from, canMove, planning, mover]);
  const check = game.inCheck() ? game.turn() : null;
  const mated = game.isCheckmate() ? game.turn() : null;
  const order = side === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const allArrows = useMemo(() => [...(arrows ?? []), ...drawn], [arrows, drawn]);
  const shown = useMemo<Marks>(() => ({
    from, targets: [...targets].map(square => ({ square, capture: !!game.get(square as Square) })), last: last ? [last.from, last.to] : [],
    check: check ? game.board().flat().find(p => p?.type === 'k' && p.color === check)?.square ?? null : null,
    points: marks ?? [], planned: planned ? [planned.from, planned.to] : [], arrows: allArrows,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [from, targets, game, last?.from, last?.to, check, marks?.join(), planned, allArrows]);

  const mine = (square: string | null) => !!square && (canMove || planning) && game.get(square as Square)?.color === mover;
  const play = (a: string, b: string) => {
    if (planning) { if (plannedTargets(fen, a, mover).includes(b)) setPlanned({ from: a, to: b }); setFrom(null); return; }
    const move = game.moves({ square: a as Square, verbose: true }).find(m => m.to === b);
    if (!move) return;
    if (move.promotion) setPromote({ from: a, to: b });
    else { setFrom(null); onMove?.(a, b); }
  };
  const choose = (square: string) => {
    setCursor(square); setDrawn([]);
    if (onPick) return onPick(square);
    if (!canMove && !planning) return;
    if (planned) setPlanned(null);
    if (from && targets.has(square)) return play(from, square);
    setFrom(from !== square && mine(square) ? square : null);
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (e.key === 'Escape') { setFrom(null); setPromote(null); setPlanned(null); setDrawn([]); return; }
    if (!step) return;
    e.preventDefault();
    const way = side === 'w' ? 1 : -1;
    const file = Math.min(7, Math.max(0, FILES.indexOf(cursor[0]) + step[0] * way));
    const rank = Math.min(8, Math.max(1, Number(cursor[1]) + step[1] * way));
    const next = `${FILES[file]}${rank}`;
    setCursor(next);
    grid.current?.querySelector<HTMLElement>(`[data-square="${next}"]`)?.focus();
  };

  /* Pointers. Flat: only arrows, the squares do the rest. In 3D: everything, as pieces stand in front of squares. */
  const spot = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const squareUnder = (e: PointerEvent): string | null => {
    if (deep) return scene.current?.squareAt(...spot(e)) ?? null;
    return document.elementsFromPoint(e.clientX, e.clientY).map(x => (x as HTMLElement).dataset?.square).find(Boolean) ?? null;
  };
  /** What the eye sees at a point: a square the picked-up piece can go to, then a piece, then the square. */
  const seen = (e: PointerEvent): string | null => { const flat = squareUnder(e); return flat && targets.has(flat) ? flat : scene.current?.pick(...spot(e), mine) ?? flat; };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[role=dialog]')) return;
    if (e.button === 2) { press.current = { square: squareUnder(e), x: e.clientX, y: e.clientY, kind: 'arrow', moved: false }; return; }
    if (!deep || e.button !== 0 || !e.isPrimary) return;
    const square = seen(e);
    press.current = { square, x: e.clientX, y: e.clientY, kind: !onPick && mine(square) ? 'piece' : 'view', moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.kind === 'arrow' || !deep || !e.isPrimary) return;
    if (!p.moved) { if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return; p.moved = true; if (p.kind === 'piece') { setPlanned(null); setFrom(p.square); } }
    if (p.kind === 'piece') scene.current?.carry(p.square!, ...spot(e));
    else { scene.current?.turn(e.clientX - p.x, e.clientY - p.y); p.x = e.clientX; p.y = e.clientY; }
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current; press.current = null;
    if (!p) return;
    if (p.kind === 'arrow') {
      const to = squareUnder(e); if (planned) return setPlanned(null);
      if (p.square && to && p.square !== to) setDrawn(d => (d.some(a => a.from === p.square && a.to === to) ? d.filter(a => a.from !== p.square || a.to !== to) : [...d, { from: p.square!, to }]));
      return;
    }
    if (!p.moved) { if (p.square) choose(p.square); return; }
    if (p.kind !== 'piece') return;
    const to = e.type === 'pointercancel' ? null : squareUnder(e);
    if (to && to !== p.square && !planning && game.moves({ square: p.square as Square, verbose: true }).some(m => m.to === to && !m.promotion)) return play(p.square!, to);
    scene.current?.release();
    if (to && to !== p.square) play(p.square!, to);
  };

  const cell = (r: number, f: number, col: number, row: number) => {
    const square = `${FILES[f]}${8 - r}`;
    const piece = game.get(square as Square);
    const dark = (r + f) % 2 === 1;
    const target = targets.has(square);
    const isPlanned = planned?.from === square || planned?.to === square;
    const mark = isPlanned ? 'bg-board-planned' : from === square ? 'bg-board-picked' : last && (last.from === square || last.to === square) ? 'bg-board-last' : dark ? 'bg-board-dark' : 'bg-board-light';
    const name = `absolute text-[0.625rem] font-semibold leading-none ${mark === 'bg-board-dark' ? 'text-white' : 'text-background'}`;
    const about = [square, piece ? `${COLOURS[piece.color]} ${NAMES[piece.type]}` : 'empty', target && 'can move here', marks?.includes(square) && 'marked', from === square && 'picked up', isPlanned && 'planned move', check && piece?.type === 'k' && piece.color === check && 'in check'].filter(Boolean).join(', ');
    return (
      <button key={square} type="button" role="gridcell" data-square={square} aria-label={about} aria-selected={from === square}
        tabIndex={cursor === square ? 0 : -1} onClick={e => { if (!deep || !e.detail) choose(square); }}
        draggable={!deep && mine(square)}
        onDragStart={e => { e.dataTransfer.setData('text/plain', square); e.dataTransfer.effectAllowed = 'move'; setPlanned(null); setFrom(square); }}
        onDragOver={e => { if (target) e.preventDefault(); }}
        onDrop={e => { e.preventDefault(); const a = e.dataTransfer.getData('text/plain'); if (/^[a-h][1-8]$/.test(a) && mine(a)) play(a, square); }}
        className={deep ? 'relative min-w-0 focus-visible:z-10 focus-visible:!outline-[10px] focus-visible:outline-offset-[-10px]' : `relative min-w-0 ${mark} focus-visible:z-10 focus-visible:outline-offset-[-3px]`}>
        {!deep && <>
          {check && piece?.type === 'k' && piece.color === check && <span aria-hidden className="absolute inset-0 bg-board-check" />}
          {piece && <span aria-hidden className="absolute inset-[4%]"><ChessPiece type={piece.type} color={piece.color} theme={view.pieces} /></span>}
          {marks?.includes(square) && <span aria-hidden className="absolute inset-0 border-4 border-accent-strong" />}
          {col === 0 && <span aria-hidden className={`${name} start-0.5 top-0.5`}>{8 - r}</span>}
          {row === 7 && <span aria-hidden className={`${name} bottom-0.5 end-0.5`}>{FILES[f]}</span>}
          {target && <span aria-hidden className={`absolute rounded-full ${piece ? 'inset-[4%] border-4 border-board-target' : 'inset-[36%] bg-board-target'}`} />}
        </>}
      </button>
    );
  };

  return (
    <div className={deep ? 'relative size-full touch-none select-none' : `relative ${stage ? 'mx-auto w-[min(100cqw,100cqh)]' : ''}`} dir="ltr" data-board={deep ? '3d' : '2d'}
      onContextMenu={e => e.preventDefault()} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onDoubleClick={() => { if (deep && !from) scene.current?.home(); }}
      onWheel={e => { if (deep) scene.current?.zoom(1 + e.deltaY * 0.0008); }}>
      {deep && <Suspense fallback={<p role="status" className="absolute inset-0 grid place-items-center text-text-secondary">Lighting the board…</p>}>
        <Arena fen={fen} side={side} world={worldById(view.world)} level={levelFor(view)} auto={view.quality === 'auto'} marks={shown} mated={mated} grid={grid} scene={scene} />
      </Suspense>}
      <div ref={grid} role="grid" aria-label={label} onKeyDown={keys} style={deep ? { width: GRID, height: GRID, transformOrigin: '0 0' } : undefined}
        className={deep ? 'absolute left-0 top-0' : 'aspect-square w-full touch-manipulation select-none overflow-hidden rounded-lg shadow-[0_0_0_1px_var(--color-border-strong),0_24px_48px_-24px_rgb(0_0_0/0.8)]'}>
        {order.map((r, row) => <div key={r} role="row" className="grid h-[12.5%] grid-cols-8">{order.map((f, col) => cell(r, f, col, row))}</div>)}
      </div>
      {!deep && allArrows.length > 0 && <Arrows list={allArrows} side={side} />}
      {promote && (
        <div role="dialog" aria-label="Promote the pawn to" className="absolute left-1/2 top-1/3 z-10 w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 rounded-lg bg-surface-raised p-4 shadow-2xl">
          <p className="mb-3 text-sm font-semibold">Promote to</p>
          <div className="grid grid-cols-4 gap-2">
            {PROMOTIONS.map((p, i) => (
              <Button key={p} look="secondary" autoFocus={i === 0} aria-label={NAMES[p]} className="aspect-square !px-1" onClick={() => { onMove?.(promote.from, promote.to, p); setPromote(null); setFrom(null); }}>
                <ChessPiece type={p} color={mover} theme={view.pieces} />
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Arrows over the flat board. */
function Arrows({ list, side }: { list: { from: string; to: string }[]; side: PieceColor }) {
  const at = (sq: string) => { const x = FILES.indexOf(sq[0]) + 0.5, y = 8.5 - Number(sq[1]); return side === 'w' ? [x, y] : [8 - x, 8 - y]; };
  return (
    <svg aria-hidden viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 size-full fill-accent opacity-80">
      {list.map(a => {
        const [x, y] = at(a.from), [u, v] = at(a.to), long = Math.hypot(u - x, v - y);
        return <polygon key={a.from + a.to} transform={`translate(${x} ${y}) rotate(${(Math.atan2(v - y, u - x) * 180) / Math.PI})`} points={`0.3,-0.09 ${long - 0.4},-0.09 ${long - 0.4},-0.25 ${long - 0.05},0 ${long - 0.4},0.25 ${long - 0.4},0.09 0.3,0.09`} />;
      })}
    </svg>
  );
}
