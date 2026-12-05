/**
 * The Pixel Art piece set: six 12x12 bitmaps drawn as SVG rectangles, so every piece is
 * crisp at any size. White pieces are cream with an ink outline; black pieces are navy
 * with a gold outline, so both read on light and dark squares.
 */
import React from 'react';
import type { PieceColor, PieceType } from '../types/chess';

// X = body. The outline is derived (every empty pixel touching the body).
const SHAPES: Record<PieceType, string[]> = {
  p: ['............', '.....XX.....', '....XXXX....', '....XXXX....', '.....XX.....', '....XXXX....', '.....XX.....', '.....XX.....', '....XXXX....', '...XXXXXX...', '..XXXXXXXX..', '............'],
  r: ['............', '...X.XX.X...', '...XXXXXX...', '....XXXX....', '....XXXX....', '....XXXX....', '....XXXX....', '....XXXX....', '...XXXXXX...', '..XXXXXXXX..', '..XXXXXXXX..', '............'],
  n: ['............', '....XXX.....', '...XXXXXX...', '..XXXXXXXX..', '..XX.XXXXX..', '..X..XXXXX..', '.....XXXX...', '....XXXXX...', '...XXXXXXX..', '..XXXXXXXXX.', '..XXXXXXXXX.', '............'],
  b: ['............', '.....XX.....', '....XXXX....', '...XXXXXX...', '...XXX.XX...', '...XXXXXX...', '....XXXX....', '.....XX.....', '....XXXX....', '...XXXXXX...', '..XXXXXXXX..', '............'],
  q: ['............', '..X..XX..X..', '..XX.XX.XX..', '..XXXXXXXX..', '...XXXXXX...', '....XXXX....', '....XXXX....', '.....XX.....', '....XXXX....', '...XXXXXX...', '..XXXXXXXX..', '............'],
  k: ['............', '.....XX.....', '....XXXX....', '.....XX.....', '...XXXXXX...', '..XXXXXXXX..', '...XXXXXX...', '....XXXX....', '....XXXX....', '...XXXXXX...', '..XXXXXXXX..', '............'],
};

const PALETTE = {
  w: { fill: '#F4F1E8', shade: '#CFC8B2', line: '#10141D' },
  b: { fill: '#2C3B58', shade: '#1B2740', line: '#E5B95C' },
} as const;

interface Cell { x: number; y: number; kind: 'fill' | 'shade' | 'line' }

const cache = new Map<PieceType, Cell[]>();

function cellsFor(type: PieceType): Cell[] {
  const hit = cache.get(type);
  if (hit) return hit;
  const rows = SHAPES[type];
  const on = (x: number, y: number) => rows[y]?.[x] === 'X';
  const out: Cell[] = [];
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      if (on(x, y)) {
        // The lower-right of the body takes the shade, which gives each piece a light source
        out.push({ x, y, kind: x + y >= 14 ? 'shade' : 'fill' });
      } else if ([-1, 0, 1].some(dy => [-1, 0, 1].some(dx => (dx || dy) && on(x + dx, y + dy) && (dx === 0 || dy === 0)))) {
        out.push({ x, y, kind: 'line' });
      }
    }
  }
  cache.set(type, out);
  return out;
}

export const PixelPiece = React.memo<{ type: PieceType; color: PieceColor; className?: string }>(({ type, color, className = 'w-full h-full' }) => {
  const p = PALETTE[color];
  return (
    <svg viewBox="0 0 12 12" className={className} shapeRendering="crispEdges" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {cellsFor(type).map(c => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width="1" height="1" fill={p[c.kind]} />
      ))}
    </svg>
  );
});
