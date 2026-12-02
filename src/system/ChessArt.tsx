import React, { useId } from 'react';
import type { Illustration } from './states';

/**
 * Original chess illustrations for the system pages: one perspective board and one
 * set of Staunton-style silhouettes shared by every scene, so they read as one world.
 * Decorative only (aria-hidden): the page text carries the meaning. Animations live
 * in system.css and use transform/opacity only.
 */

type PieceKind = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

// Silhouettes in a 64 x 96 box, base on y = 96.
const PIECE_PATHS: Record<PieceKind, string> = {
  pawn: 'M32 10a11 11 0 1 1 0 22a11 11 0 1 1 0-22ZM23 33h18l-3 6H26ZM26 39h12c0 13 6 24 9 32H17c3-8 9-19 9-32ZM12 71h40l3 10H9ZM7 81h50v9a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3Z',
  rook: 'M14 8h8v7h6V8h8v7h6V8h8v15l-5 5H19l-5-5ZM20 30h24l-2 6H22ZM22 36h20c0 14 2 25 4 35H18c2-10 4-21 4-35ZM12 71h40l3 10H9ZM7 81h50v9a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3Z',
  bishop: 'M32 2a4 4 0 1 1 0 8a4 4 0 1 1 0-8ZM32 11c9 7 13 15 12 22l-2 4H22l-2-4c-1-7 3-15 12-22ZM31 17l-4 9h3l4-9ZM21 38h22l-3 5H24ZM25 43h14c0 11 5 21 8 28H17c3-7 8-17 8-28ZM12 71h40l3 10H9ZM7 81h50v9a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3Z',
  queen: 'M8 16a4 4 0 1 1 0 .1ZM20 10a4 4 0 1 1 0 .1ZM32 6a4 4 0 1 1 0 .1ZM44 10a4 4 0 1 1 0 .1ZM56 16a4 4 0 1 1 0 .1ZM8 20l8 18h32l8-18-10 10-6-16-8 14-8-14-6 16ZM17 40h30l-3 6H20ZM21 46h22c0 10 5 19 8 25H13c3-6 8-15 8-25ZM10 71h44l3 10H7ZM5 81h54v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3Z',
  king: 'M29 0h6v6h6v6h-6v7h-6v-7h-6V6h6ZM18 21c4-3 9-4 14-4s10 1 14 4c4 3 5 8 3 13l-3 5H18l-3-5c-2-5-1-10 3-13ZM17 41h30l-3 6H20ZM21 47h22c0 10 5 18 8 24H13c3-6 8-14 8-24ZM10 71h44l3 10H7ZM5 81h54v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3Z',
  knight: 'M14 90h40v-9H49c0-13 3-22 0-33 5 3 11 2 13-3 2-6-3-13-9-19l-6-6-2-10-5 7c-9 1-17 8-21 17-3 6-6 11-4 15 2 3 7 3 11 0 3-2 5-5 8-6-5 9-15 19-15 37h-5Zm24-63a3 3 0 1 0 .1 0Z',
};

const PIECE_SIZE: Record<PieceKind, number> = { king: 1.12, queen: 1.06, rook: 0.9, bishop: 0.98, knight: 0.96, pawn: 0.78 };

interface PieceProps {
  kind: PieceKind;
  dark?: boolean;
  x: number;
  y: number;
  scale?: number;
  rotate?: number;
  className?: string;
  glow?: boolean;
}

/** A piece standing on (x, y) (its base centre), scaled for depth. */
const Piece: React.FC<PieceProps & { ids: SceneIds }> = ({ kind, dark = true, x, y, scale = 1, rotate = 0, className, glow, ids }) => {
  const s = scale * PIECE_SIZE[kind];
  return (
    <g className={className} style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
      <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${s}) translate(-32 -96)`}>
        <ellipse cx="32" cy="94" rx="28" ry="5" fill="black" opacity="0.35" />
        <path d={PIECE_PATHS[kind]} fill={`url(#${dark ? ids.dark : ids.light})`} stroke={glow ? 'var(--sys-accent)' : dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.25)'} strokeWidth={glow ? 1.6 : 1} />
      </g>
    </g>
  );
};

interface SceneIds { dark: string; light: string; boardA: string; boardB: string; glow: string; red: string; fade: string }

// Perspective board: near edge wide and low, far edge narrow and high.
const BOARD = { nearY: 292, farY: 132, nearL: 6, nearR: 394, farL: 104, farR: 296 };

/** Screen position of board coordinate (u, v) in [0, 8], v = 0 nearest. */
function boardPoint(u: number, v: number) {
  const t = v / 8;
  const depth = t / (1 + t * 0.6); // compress far rows like a camera
  const y = BOARD.nearY + (BOARD.farY - BOARD.nearY) * depth;
  const l = BOARD.nearL + (BOARD.farL - BOARD.nearL) * depth;
  const r = BOARD.nearR + (BOARD.farR - BOARD.nearR) * depth;
  return { x: l + ((r - l) * u) / 8, y, scale: 1 - 0.55 * depth };
}

const Board: React.FC<{ ids: SceneIds; cracked?: boolean }> = ({ ids, cracked }) => {
  const squares: React.ReactNode[] = [];
  for (let v = 0; v < 8; v++) {
    for (let u = 0; u < 8; u++) {
      const a = boardPoint(u, v), b = boardPoint(u + 1, v), c = boardPoint(u + 1, v + 1), d = boardPoint(u, v + 1);
      squares.push(<polygon key={`${u}-${v}`} points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`} fill={(u + v) % 2 ? `url(#${ids.boardA})` : `url(#${ids.boardB})`} />);
    }
  }
  const n0 = boardPoint(0, 0), n1 = boardPoint(8, 0);
  return (
    <g>
      <polygon points={`${n0.x - 6},${n0.y} ${n1.x + 6},${n1.y} ${n1.x + 6},${n1.y + 12} ${n0.x - 6},${n0.y + 12}`} fill="#06080c" opacity="0.9" />
      {squares}
      <rect x="0" y="118" width="400" height="182" fill={`url(#${ids.fade})`} />
      {cracked && (
        <g className="sys-cracks" fill="none" stroke="var(--sys-accent)" strokeWidth="1.4" strokeLinecap="round" opacity="0.75">
          <path d="M200 292 L190 262 L207 238 L194 210 L211 184 L201 152" />
          <path d="M207 238 L238 228 L258 242 L290 234" />
          <path d="M194 210 L162 198 L136 208" />
          <path d="M190 262 L150 272 L118 262" />
        </g>
      )}
    </g>
  );
};

const at = (u: number, v: number) => boardPoint(u, v);

function Defs({ ids }: { ids: SceneIds }) {
  return (
    <defs>
      <linearGradient id={ids.dark} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#33465f" />
        <stop offset="0.55" stopColor="#141e30" />
        <stop offset="1" stopColor="#05070d" />
      </linearGradient>
      <linearGradient id={ids.light} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.6" stopColor="#dde5f0" />
        <stop offset="1" stopColor="#8796aa" />
      </linearGradient>
      <linearGradient id={ids.boardA} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#26354a" />
        <stop offset="1" stopColor="#101b30" />
      </linearGradient>
      <linearGradient id={ids.boardB} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#4a6b96" />
        <stop offset="1" stopColor="#2c4363" />
      </linearGradient>
      <linearGradient id={ids.fade} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="var(--sys-bg)" stopOpacity="0.95" />
        <stop offset="0.35" stopColor="var(--sys-bg)" stopOpacity="0" />
        <stop offset="1" stopColor="var(--sys-bg)" stopOpacity="0.55" />
      </linearGradient>
      <radialGradient id={ids.glow}>
        <stop offset="0" stopColor="var(--sys-accent)" stopOpacity="0.55" />
        <stop offset="1" stopColor="var(--sys-accent)" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={ids.red}>
        <stop offset="0" stopColor="#ef4444" stopOpacity="0.6" />
        <stop offset="1" stopColor="#ef4444" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

function Fragments({ count = 9, seed = 1, y = 196 }: { count?: number; seed?: number; y?: number }) {
  const frags: React.ReactNode[] = [];
  let s = seed;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < count; i++) {
    const x = 110 + r() * 180, yy = y + r() * 60, w = 3 + r() * 7;
    frags.push(
      <polygon key={i} className="sys-fragment" style={{ animationDelay: `${(i * 0.7).toFixed(1)}s` }}
        points={`${x},${yy} ${x + w},${yy + w * 0.3} ${x + w * 0.4},${yy + w}`} fill={i % 3 ? '#4a505c' : 'var(--sys-accent)'} opacity="0.85" />,
    );
  }
  return <g>{frags}</g>;
}

/** Soft light pooled on the board around the hero piece. */
const Spotlight: React.FC<{ ids: SceneIds; x: number; y: number; w?: number; red?: boolean; pulse?: boolean }> = ({ ids, x, y, w = 120, red, pulse }) => (
  <ellipse cx={x} cy={y} rx={w} ry={w * 0.42} fill={`url(#${red ? ids.red : ids.glow})`} className={pulse ? (red ? 'sys-red-pulse' : 'sys-pulse') : undefined} opacity={pulse ? undefined : 0.75} />
);

/** Height in viewBox units of a piece drawn with Piece at this scale. */
const heightOf = (kind: PieceKind, scale: number) => 96 * PIECE_SIZE[kind] * scale;

const Scene: React.FC<{ illustration: Illustration; ids: SceneIds }> = ({ illustration, ids }) => {
  switch (illustration) {
    case 'fallen-king': {
      const k = at(4, 3.2), p1 = at(1.4, 1.3), p2 = at(6.5, 2.2), p3 = at(2.4, 5.6), q = at(5.9, 5.4);
      return (
        <>
          <Board ids={ids} cracked />
          <Spotlight ids={ids} x={k.x} y={k.y - 6} w={110} />
          <g className="sys-drift">
            <Piece ids={ids} kind="pawn" x={p3.x} y={p3.y} scale={p3.scale} rotate={-12} />
            <Piece ids={ids} kind="queen" dark={false} x={q.x} y={q.y} scale={q.scale} />
            <Piece ids={ids} kind="pawn" dark={false} x={p2.x} y={p2.y} scale={p2.scale} rotate={64} />
            <Piece ids={ids} kind="king" x={k.x - 30} y={k.y} scale={k.scale * 1.25} rotate={-84} className="sys-fall" glow />
            <Piece ids={ids} kind="pawn" x={p1.x} y={p1.y} scale={p1.scale} rotate={-70} />
          </g>
          <Fragments seed={4} />
        </>
      );
    }
    case 'guarded-castle': {
      const r = at(4, 3.8), a = at(2.5, 1.5), b = at(5.5, 1.5), rs = r.scale * 1.45;
      return (
        <>
          <Board ids={ids} />
          <Spotlight ids={ids} x={r.x} y={r.y - 4} w={120} pulse />
          <Piece ids={ids} kind="rook" x={r.x} y={r.y} scale={rs} glow />
          <Piece ids={ids} kind="knight" x={a.x} y={a.y} scale={a.scale} />
          <g transform={`translate(${2 * b.x} 0) scale(-1 1)`}><Piece ids={ids} kind="knight" x={b.x} y={b.y} scale={b.scale} /></g>
          <g className="sys-gate" stroke="var(--sys-accent)" strokeWidth="3.5" strokeLinecap="round" opacity="0.9">
            <line x1={a.x + 34} y1={a.y - 30} x2={b.x - 34} y2={b.y - 30} />
            <line x1={a.x + 34} y1={a.y - 16} x2={b.x - 34} y2={b.y - 16} />
          </g>
        </>
      );
    }
    case 'battlefield': {
      const l = at(2.9, 2.8), rr = at(5.1, 2.8), pa = at(1.1, 1.5), pb = at(6.9, 5.8);
      const ks = l.scale * 1.3;
      return (
        <>
          <Board ids={ids} cracked />
          <Spotlight ids={ids} x={200} y={l.y - 4} w={130} />
          <Piece ids={ids} kind="knight" dark={false} x={l.x} y={l.y} scale={ks} className="sys-clash-l" />
          <g transform={`translate(${2 * rr.x} 0) scale(-1 1)`}><Piece ids={ids} kind="knight" x={rr.x} y={rr.y} scale={ks} className="sys-clash-r" /></g>
          <g className="sys-burst" transform={`translate(200 ${l.y - heightOf('knight', ks) * 0.55})`} stroke="var(--sys-accent)" strokeWidth="2.4" strokeLinecap="round">
            {Array.from({ length: 12 }, (_, i) => { const t = (i / 12) * Math.PI * 2; return <line key={i} x1={Math.cos(t) * 10} y1={Math.sin(t) * 10} x2={Math.cos(t) * 30} y2={Math.sin(t) * 30} />; })}
          </g>
          <Piece ids={ids} kind="pawn" x={pa.x} y={pa.y} scale={pa.scale} rotate={78} />
          <Piece ids={ids} kind="pawn" dark={false} x={pb.x} y={pb.y} scale={pb.scale} rotate={-60} />
          <Fragments seed={9} count={12} />
        </>
      );
    }
    case 'rebuilding': {
      const r = at(4, 3.4), s = r.scale * 1.45;
      const p = at(1.8, 1.5), q = at(6.2, 1.5);
      return (
        <>
          <Board ids={ids} />
          <Spotlight ids={ids} x={r.x} y={r.y - 4} w={120} />
          <g transform={`translate(${r.x} ${r.y}) scale(${s}) translate(-32 -96)`}>
            <ellipse cx="32" cy="94" rx="28" ry="5" fill="black" opacity="0.35" />
            {/* The rook in four courses, laid one after another */}
            <path className="sys-build sys-build-1" d="M7 81h50v9a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3ZM12 71h40l3 10H9Z" fill={`url(#${ids.dark})`} stroke="rgba(255,255,255,0.14)" />
            <path className="sys-build sys-build-2" d="M22 52h20c1 7 2 13 4 19H18c2-6 3-12 4-19Z" fill={`url(#${ids.dark})`} stroke="rgba(255,255,255,0.14)" />
            <path className="sys-build sys-build-3" d="M20 30h24l-2 6H22ZM22 36h20l0 16H22Z" fill={`url(#${ids.dark})`} stroke="rgba(255,255,255,0.14)" />
            <path className="sys-build sys-build-4" d="M14 8h8v7h6V8h8v7h6V8h8v15l-5 5H19l-5-5Z" fill={`url(#${ids.dark})`} stroke="var(--sys-accent)" />
          </g>
          <Piece ids={ids} kind="pawn" dark={false} x={p.x} y={p.y} scale={p.scale} className="sys-worker" />
          <Piece ids={ids} kind="pawn" dark={false} x={q.x} y={q.y} scale={q.scale} className="sys-worker sys-worker-2" />
        </>
      );
    }
    case 'chained-king': {
      const k = at(4, 3.2), ks = k.scale * 1.3, h = heightOf('king', ks);
      // Two loops of chain around the king's body.
      const loop = (cy: number, rx: number, ry: number, n: number, tilt: number) => Array.from({ length: n }, (_, i) => {
        const t = (i / n) * Math.PI * 2;
        const x = k.x + Math.cos(t) * rx, y = cy + Math.sin(t) * ry + Math.cos(t) * tilt;
        return { x, y, a: (Math.atan2(Math.cos(t) * ry, -Math.sin(t) * rx) * 180) / Math.PI, back: Math.sin(t) < 0 };
      });
      const links = [...loop(k.y - h * 0.42, 34, 9, 16, 5), ...loop(k.y - h * 0.62, 28, 7, 14, -4)];
      const link = (l: { x: number; y: number; a: number }, i: number) => <ellipse key={i} cx={l.x} cy={l.y} rx="6.5" ry="3.8" transform={`rotate(${l.a} ${l.x} ${l.y})`} style={{ animationDelay: `${(i * 0.04).toFixed(2)}s` }} />;
      return (
        <>
          <Board ids={ids} />
          <Spotlight ids={ids} x={k.x} y={k.y - 4} w={120} red pulse />
          <g className="sys-chain" fill="none" stroke="#5f6672" strokeWidth="3">{links.filter(l => l.back).map(link)}</g>
          <Piece ids={ids} kind="king" x={k.x} y={k.y} scale={ks} />
          <g className="sys-chain" fill="none" stroke="#a3aab6" strokeWidth="3">{links.filter(l => !l.back).map(link)}</g>
        </>
      );
    }
    case 'warning-rook': {
      const r = at(4, 3.2), rs = r.scale * 1.35, top = r.y - heightOf('rook', rs);
      return (
        <>
          <Board ids={ids} />
          <Spotlight ids={ids} x={r.x} y={r.y - 4} w={110} />
          <Piece ids={ids} kind="rook" x={r.x} y={r.y} scale={rs} />
          <g className="sys-pulse" transform={`translate(${r.x} ${top - 30})`}>
            <circle r="38" fill={`url(#${ids.glow})`} />
            <path d="M0 -21 L21 15 H-21 Z" fill="none" stroke="var(--sys-accent)" strokeWidth="3.2" strokeLinejoin="round" />
            <line x1="0" y1="-8" x2="0" y2="4" stroke="var(--sys-accent)" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="0" cy="10" r="2" fill="var(--sys-accent)" />
          </g>
        </>
      );
    }
    case 'searching-knight': {
      const k = at(4, 3), ks = k.scale * 1.35;
      return (
        <>
          <Board ids={ids} />
          {[0, 1, 2].map(i => <ellipse key={i} className="sys-radar" style={{ animationDelay: `${i * 0.9}s` }} cx={k.x} cy={k.y - 2} rx="92" ry="30" fill="none" stroke="var(--sys-accent)" strokeWidth="1.6" />)}
          <g className="sys-search"><Piece ids={ids} kind="knight" dark={false} x={k.x} y={k.y} scale={ks} /></g>
        </>
      );
    }
    case 'knight-tour':
    default: {
      // Top-down 4x4 board; the knight hops an L-shaped tour (keyframes in system.css).
      const cell = 44, ox = 112, oy = 62;
      return (
        <>
          <ellipse cx="200" cy="150" rx="150" ry="110" fill={`url(#${ids.glow})`} opacity="0.4" />
          <rect x={ox - 8} y={oy - 8} width={cell * 4 + 16} height={cell * 4 + 16} rx="10" fill="#0d1016" stroke="var(--sys-accent)" strokeOpacity="0.45" />
          <g>
            {Array.from({ length: 16 }, (_, i) => <rect key={i} x={ox + (i % 4) * cell} y={oy + Math.floor(i / 4) * cell} width={cell} height={cell} fill={(i + Math.floor(i / 4)) % 2 ? '#262a33' : '#4c5059'} />)}
          </g>
          <g className="sys-tour" transform={`translate(${ox} ${oy})`}>
            <g transform="translate(22 41) scale(0.46) translate(-32 -96)">
              <path d={PIECE_PATHS.knight} fill={`url(#${ids.light})`} stroke="var(--sys-accent)" strokeWidth="1.6" />
            </g>
          </g>
        </>
      );
    }
  }
};

export const ChessArt: React.FC<{ illustration: Illustration; className?: string }> = ({ illustration, className }) => {
  const base = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ids: SceneIds = { dark: `${base}d`, light: `${base}l`, boardA: `${base}a`, boardB: `${base}b`, glow: `${base}g`, red: `${base}r`, fade: `${base}f` };
  return (
    <svg viewBox="0 0 400 300" className={`sys-art ${className ?? ''}`} aria-hidden="true" focusable="false" data-scene={illustration}>
      <Defs ids={ids} />
      <Scene illustration={illustration} ids={ids} />
    </svg>
  );
};
