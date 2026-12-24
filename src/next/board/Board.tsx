import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Chess, type Square } from 'chess.js';
import { ChessPiece } from '../../components/ChessPiece';
import type { PieceColor } from '../../types/chess';
import { Button } from '../design/Button';

const FILES = 'abcdefgh';
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;
const COLOURS = { w: 'white', b: 'black' } as const;
const PROMOTIONS = ['q', 'r', 'b', 'n'] as const;

/**
 * The chess board: tap or click two squares, drag with a mouse, or use the arrow keys and Enter.
 * It only proposes legal moves; the caller sends them.
 */
export function Board({ fen, last, side, mover = side, canMove, onMove, onPick, marks, label = 'Chess board' }: {
  fen: string;
  last?: { from: string; to: string } | null;
  /** Shown at the bottom. */
  side: PieceColor;
  /** Whose pieces may be picked up, when it is not the side at the bottom. */
  mover?: PieceColor;
  canMove: boolean;
  onMove?: (from: string, to: string, promotion?: string) => void;
  /** A question about a square: any square can be chosen. */
  onPick?: (square: string) => void;
  /** Squares to point out. */
  marks?: string[];
  label?: string;
}) {
  const game = useMemo(() => new Chess(fen), [fen]);
  const [from, setFrom] = useState<string | null>(null);
  const [promote, setPromote] = useState<{ from: string; to: string } | null>(null);
  const [cursor, setCursor] = useState(side === 'w' ? 'e2' : 'e7');
  const grid = useRef<HTMLDivElement>(null);

  // A new position, or losing the turn, ends whatever was picked up.
  useEffect(() => { setFrom(null); setPromote(null); }, [fen, canMove]);

  const targets = useMemo(() => new Set<string>(from && canMove ? game.moves({ square: from as Square, verbose: true }).map(m => m.to) : []), [game, from, canMove]);
  const check = game.inCheck() ? game.turn() : null;
  const order = side === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const play = (a: string, b: string) => {
    const move = game.moves({ square: a as Square, verbose: true }).find(m => m.to === b);
    if (!move) return;
    if (move.promotion) setPromote({ from: a, to: b });
    else { setFrom(null); onMove?.(a, b); }
  };
  const press = (square: string) => {
    setCursor(square);
    if (onPick) return onPick(square);
    if (!canMove) return;
    if (from && targets.has(square)) return play(from, square);
    setFrom(from !== square && game.get(square as Square)?.color === mover ? square : null);
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (e.key === 'Escape') { setFrom(null); setPromote(null); return; }
    if (!step) return;
    e.preventDefault();
    const way = side === 'w' ? 1 : -1;
    const file = Math.min(7, Math.max(0, FILES.indexOf(cursor[0]) + step[0] * way));
    const rank = Math.min(8, Math.max(1, Number(cursor[1]) + step[1] * way));
    const next = `${FILES[file]}${rank}`;
    setCursor(next);
    grid.current?.querySelector<HTMLElement>(`[data-square="${next}"]`)?.focus();
  };

  return (
    <div className="relative" dir="ltr">
      <div ref={grid} role="grid" aria-label={label} onKeyDown={keys} className="aspect-square w-full touch-manipulation select-none overflow-hidden rounded-lg shadow-[0_0_0_1px_var(--color-border-strong),0_24px_48px_-24px_rgb(0_0_0/0.8)]">
        {order.map((r, row) => (
          <div key={r} role="row" className="grid h-[12.5%] grid-cols-8">
            {order.map((f, col) => {
              const square = `${FILES[f]}${8 - r}`;
              const piece = game.get(square as Square);
              const dark = (r + f) % 2 === 1;
              const target = targets.has(square);
              const mark = from === square ? 'bg-board-picked' : last && (last.from === square || last.to === square) ? 'bg-board-last' : dark ? 'bg-board-dark' : 'bg-board-light';
              const name = `absolute text-[0.625rem] font-semibold leading-none ${mark === 'bg-board-dark' ? 'text-white' : 'text-background'}`;
              const about = [square, piece ? `${COLOURS[piece.color]} ${NAMES[piece.type]}` : 'empty', target && 'can move here', marks?.includes(square) && 'marked', from === square && 'picked up', check && piece?.type === 'k' && piece.color === check && 'in check'].filter(Boolean).join(', ');
              return (
                <button key={square} type="button" role="gridcell" data-square={square} aria-label={about} aria-selected={from === square}
                  tabIndex={cursor === square ? 0 : -1} onClick={() => press(square)}
                  draggable={canMove && piece?.color === mover}
                  onDragStart={e => { e.dataTransfer.setData('text/plain', square); e.dataTransfer.effectAllowed = 'move'; setFrom(square); }}
                  onDragOver={e => { if (target) e.preventDefault(); }}
                  onDrop={e => { e.preventDefault(); const a = e.dataTransfer.getData('text/plain'); if (canMove && /^[a-h][1-8]$/.test(a)) play(a, square); }}
                  className={`relative min-w-0 ${mark} focus-visible:z-10 focus-visible:outline-offset-[-3px]`}>
                  {check && piece?.type === 'k' && piece.color === check && <span aria-hidden className="absolute inset-0 bg-board-check" />}
                  {piece && <span aria-hidden className="absolute inset-[4%]"><ChessPiece type={piece.type} color={piece.color} theme="classic" /></span>}
                  {marks?.includes(square) && <span aria-hidden className="absolute inset-0 border-4 border-accent-strong" />}
                  {col === 0 && <span aria-hidden className={`${name} start-0.5 top-0.5`}>{8 - r}</span>}
                  {row === 7 && <span aria-hidden className={`${name} bottom-0.5 end-0.5`}>{FILES[f]}</span>}
                  {target && <span aria-hidden className={`absolute rounded-full ${piece ? 'inset-[4%] border-4 border-board-target' : 'inset-[36%] bg-board-target'}`} />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {promote && (
        <div role="dialog" aria-label="Promote the pawn to" className="absolute inset-x-4 top-1/3 z-10 rounded-lg border border-border-strong bg-surface-raised p-4">
          <p className="mb-3 text-sm font-semibold">Promote to</p>
          <div className="grid grid-cols-4 gap-2">
            {PROMOTIONS.map((p, i) => (
              <Button key={p} look="secondary" autoFocus={i === 0} aria-label={NAMES[p]} className="aspect-square !px-1" onClick={() => { onMove?.(promote.from, promote.to, p); setPromote(null); setFrom(null); }}>
                <ChessPiece type={p} color={mover} theme="classic" />
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
