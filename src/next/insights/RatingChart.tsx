import { useEffect, useRef, useState } from 'react';
import type { RatingPoint } from '../../utils/profileStats';
import { ticksOf } from './insights';

const H = 240, TOP = 24, BOTTOM = 28, LEFT = 44, RIGHT = 52;
const day = (d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** One line: the rating after each rated game. Every point is also in the table below it. */
export function RatingChart({ points }: { points: RatingPoint[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  const ratings = points.map(p => p.rating), last = points.length - 1, peak = ratings.lastIndexOf(Math.max(...ratings));
  const ticks = ticksOf(Math.min(...ratings), Math.max(...ratings)), low = ticks[0], high = ticks.at(-1)!;
  const x = (i: number) => LEFT + (i / last) * (width - LEFT - RIGHT), y = (r: number) => TOP + (1 - (r - low) / (high - low)) * (H - TOP - BOTTOM);
  const p = at === null ? null : points[at];
  const pick = (clientX: number) => { const r = box.current!.getBoundingClientRect(); setAt(Math.min(last, Math.max(0, Math.round(((clientX - r.left - LEFT) / (width - LEFT - RIGHT)) * last)))); };
  const dot = (i: number) => <circle cx={x(i)} cy={y(ratings[i])} r={5} className="fill-accent stroke-surface" strokeWidth={2} />;
  return (
    <div>
      <div ref={box} dir="ltr" className="relative" style={{ height: H }} onPointerMove={e => pick(e.clientX)} onPointerDown={e => pick(e.clientX)} onPointerLeave={() => setAt(null)}>
        {width > 0 && (
          <svg width={width} height={H} role="img" aria-label={`Rating from ${ratings[0]} to ${ratings[last]} over ${last} rated games, highest ${ratings[peak]}`} className="text-xs tabular-nums">
            {ticks.map(t => <g key={t}><line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} className="stroke-border" /><text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-text-secondary">{t}</text></g>)}
            {p && <line x1={x(at!)} x2={x(at!)} y1={TOP} y2={H - BOTTOM} className="stroke-text-secondary" />}
            <polyline points={ratings.map((r, i) => `${x(i)},${y(r)}`).join(' ')} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {peak !== last && <>{dot(peak)}<text x={x(peak)} y={y(ratings[peak]) - 11} textAnchor="middle" className="fill-text-primary">{ratings[peak]}</text></>}
            {dot(last)}<text x={x(last) + 11} y={y(ratings[last])} dy="0.32em" className="fill-text-primary text-sm font-semibold">{ratings[last]}</text>
            {p && dot(at!)}
            <text x={LEFT} y={H - 6} className="fill-text-secondary">{day(points[0].date)}</text>
            <text x={width - RIGHT} y={H - 6} textAnchor="end" className="fill-text-secondary">{day(points[last].date)}</text>
          </svg>
        )}
        {p && (
          <div className="pointer-events-none absolute top-0 w-44 rounded-md bg-surface-raised p-3 text-sm" style={x(at!) > width / 2 ? { right: width - x(at!) + 12 } : { left: x(at!) + 12 }}>
            <p className="font-semibold tabular-nums">{p.rating}{p.change ? <span className="font-normal text-text-primary"> ({signed(p.change)})</span> : null}</p>
            <p className="truncate">{p.opponent ?? 'Before the first of these'}</p><p>{day(p.date)}</p>
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent-text">Show as a table</summary>
        <div className="max-h-64 overflow-y-auto" tabIndex={0} role="group" aria-label="Rating table">
          <table className="w-full text-start tabular-nums">
            <thead><tr className="text-text-secondary">{['Date', 'Opponent', 'Change', 'Rating'].map((h, i) => <th key={h} scope="col" className={`py-2 font-normal ${i > 1 ? 'text-end' : 'text-start'}`}>{h}</th>)}</tr></thead>
            <tbody>{points.slice(1).reverse().map(q => <tr key={q.date} className="border-t border-border"><td className="py-2 pe-3">{day(q.date)}</td><td className="max-w-0 w-1/2 truncate">{q.opponent}</td><td dir="ltr" className="text-end">{signed(q.change ?? 0)}</td><td className="text-end font-semibold">{q.rating}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
