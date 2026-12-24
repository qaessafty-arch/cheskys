import { memo } from 'react';
import { ChessPiece } from '../../components/ChessPiece';
import type { PieceType } from '../../types/chess';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A picture of a position. The words beside it say what it is, so it is hidden from screen readers. */
export const MiniBoard = memo(function MiniBoard({ fen, side = 'w', className = '' }: { fen: string; side?: 'w' | 'b'; className?: string }) {
  const squares = fen.split(' ')[0].split('/').flatMap(row => [...row].flatMap(c => (/\d/.test(c) ? Array<string>(Number(c)).fill('') : [c])));
  const order = side === 'w' ? squares : [...squares].reverse();
  return (
    <span aria-hidden dir="ltr" className={`grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-md ${className}`}>
      {order.map((p, i) => (
        <span key={i} className={`relative ${(i + Math.floor(i / 8)) % 2 ? 'bg-board-dark' : 'bg-board-light'}`}>
          {p && <span className="absolute inset-[3%]"><ChessPiece type={p.toLowerCase() as PieceType} color={p === p.toLowerCase() ? 'b' : 'w'} theme="classic" /></span>}
        </span>
      ))}
    </span>
  );
});
