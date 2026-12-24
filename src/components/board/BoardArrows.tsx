import React from 'react';

export interface Arrow { from: string; to: string }
/** Draws an arrow, or takes it away when it is already there. */
export const toggleArrow = (list: Arrow[], a: Arrow): Arrow[] => (list.some(x => x.from === a.from && x.to === a.to) ? list.filter(x => x.from !== a.from || x.to !== a.to) : [...list, a]);

/** Arrows over the flat board. */
export function BoardArrows({ list, isFlipped }: { list: Arrow[]; isFlipped: boolean }) {
  if (!list.length) return null;
  const at = (sq: string) => { const x = sq.charCodeAt(0) - 96.5, y = 8.5 - Number(sq[1]); return isFlipped ? [8 - x, 8 - y] : [x, y]; };
  return (
    <svg aria-hidden="true" data-testid="board-arrows" viewBox="0 0 8 8" className="absolute inset-0 w-full h-full z-30 pointer-events-none">
      {list.map(a => {
        const [x, y] = at(a.from), [u, v] = at(a.to), long = Math.hypot(u - x, v - y);
        return (
          <polygon
            key={a.from + a.to} data-arrow={a.from + a.to} fill="#F5A524" fillOpacity={0.88} stroke="#1D1D1F" strokeOpacity={0.55} strokeWidth={0.025}
            transform={`translate(${x} ${y}) rotate(${(Math.atan2(v - y, u - x) * 180) / Math.PI})`}
            points={`0.3,-0.09 ${long - 0.4},-0.09 ${long - 0.4},-0.25 ${long - 0.05},0 ${long - 0.4},0.25 ${long - 0.4},0.09 0.3,0.09`}
          />
        );
      })}
    </svg>
  );
}
