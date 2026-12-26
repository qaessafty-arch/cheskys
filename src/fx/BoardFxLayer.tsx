// Draws chess event plans over the 2D board, and the title, banner and counter over the 3D board.
// Effects are layered on top: the board's own pieces stay where the engine put them. Effects on
// real pieces are CSS attributes on the existing piece elements, removed when the position changes.
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { chessEvents } from './manager';
import type { Cue, EdgePoint, FxPlan } from './plan';
import type { ChessEvent, PieceKind, Side } from './types';
import './fx.css';

type TitleCue = Extract<Cue, { kind: 'title' }>;

interface Item { id: number; cue: Cue; group: string }

export interface BoardFxLayerProps {
  /** Position the board shows: only events for this position play. */
  fen: string;
  isFlipped: boolean;
  /** '2d' draws everything; 'overlay' (over the 3D board) draws only titles, banners and counters. */
  mode?: '2d' | 'overlay';
  /** The board container, for effects on the real pieces (2D only). */
  boardRef?: React.RefObject<HTMLDivElement | null>;
  renderPiece?: (type: PieceKind, color: Side) => React.ReactNode;
}

const OVERLAY_KINDS = new Set<Cue['kind']>(['title', 'banner', 'counter']);
const UNDER_KINDS = new Set<Cue['kind']>(['shade', 'light', 'glow', 'ripple']);

/** Board coordinates of a square, in squares from the top-left as the board is drawn. */
function cell(square: string, flipped: boolean) {
  const f = square.charCodeAt(0) - 97;
  const r = Number(square[1]) - 1;
  return flipped ? { x: 7 - f, y: r } : { x: f, y: 7 - r };
}
function point(p: string | EdgePoint | 'center', flipped: boolean) {
  if (p === 'center') return { x: 4, y: 4 };
  if (typeof p === 'object') {
    const bottom = p.edge === 'bottom' ? !flipped : flipped;
    return { x: flipped ? 8 - p.file : p.file, y: bottom ? 8 : 0 };
  }
  const c = cell(p, flipped);
  return { x: c.x + 0.5, y: c.y + 0.5 };
}

/** The piece on a square of a FEN position. */
export function pieceAt(fen: string, square: string): { type: PieceKind; color: Side } | null {
  const rows = fen.split(' ')[0]?.split('/') ?? [];
  const row = rows[8 - Number(square[1])];
  if (!row) return null;
  let file = 0;
  const want = square.charCodeAt(0) - 97;
  for (const ch of row) {
    if (/\d/.test(ch)) { file += Number(ch); continue; }
    if (file === want) return { type: ch.toLowerCase() as PieceKind, color: ch === ch.toUpperCase() ? 'w' : 'b' };
    file++;
  }
  return null;
}

const css = (vars: Record<string, string | number | undefined>) => vars as React.CSSProperties;
const pct = (n: number) => `${n * 12.5}%`;

export const BoardFxLayer: React.FC<BoardFxLayerProps> = ({ fen, isFlipped, mode = '2d', boardRef, renderPiece }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(() => chessEvents.busy);
  const fenRef = useRef(fen);
  const flipRef = useRef(isFlipped);
  flipRef.current = isFlipped;
  const nextId = useRef(1);
  const timers = useRef(new Map<string, Set<ReturnType<typeof setTimeout>>>());
  /** Attributes this layer set on board elements, by group, so they can be taken off again. */
  const touched = useRef(new Map<string, { el: Element; attr: string; value: string }[]>());

  const later = (group: string, ms: number, fn: () => void) => {
    const set = timers.current.get(group) ?? new Set();
    timers.current.set(group, set);
    const id = setTimeout(() => { set.delete(id); fn(); }, Math.max(0, ms));
    set.add(id);
  };

  const clearGroup = (pred: (g: string) => boolean) => {
    for (const [g, set] of timers.current) if (pred(g)) { set.forEach(clearTimeout); timers.current.delete(g); }
    for (const [g, marks] of touched.current) {
      if (!pred(g)) continue;
      marks.forEach(({ el, attr, value }) => { if (el.getAttribute(attr) === value) el.removeAttribute(attr); });
      touched.current.delete(g);
    }
    setItems(list => list.filter(i => !pred(i.group)));
  };

  // A new position ends what was holding on the old one (outcome holds, captures, checks);
  // a connection effect lasts until the player is back.
  useEffect(() => {
    if (fenRef.current === fen) return;
    fenRef.current = fen;
    clearGroup(g => !g.startsWith('conn:'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen]);

  useEffect(() => chessEvents.subscribeBusy(setBusy), []);

  useEffect(() => {
    const touch = (group: string, el: Element, attr: string, value: string) => {
      const marks = touched.current.get(group) ?? [];
      marks.push({ el, attr, value });
      touched.current.set(group, marks);
    };
    const pieceEl = (square: string) => boardRef?.current?.querySelector(`.chess-board-piece[data-square="${square}"]`) as HTMLElement | null;

    const applyPiece = (group: string, c: Extract<Cue, { kind: 'piece' }>) => {
      later(group, c.start, () => {
        const el = pieceEl(c.square);
        if (!el) return;
        el.style.setProperty('--fx-dur', `${c.dur}ms`);
        if (c.toward) {
          const a = cell(c.square, flipRef.current), b = cell(c.toward, flipRef.current);
          const dx = (b.x - a.x), dy = (b.y - a.y);
          const len = Math.hypot(dx, dy) || 1;
          const reach = Math.min(0.6, len - 0.4) / len; // stop short of the king: no capture is shown
          el.style.setProperty('--fx-dx', `${dx * reach * 100}%`);
          el.style.setProperty('--fx-dy', `${dy * reach * 100}%`);
        }
        el.removeAttribute('data-fx');
        void el.offsetWidth; // restart the animation when the same effect plays twice
        el.setAttribute('data-fx', c.effect);
        touch(group, el, 'data-fx', c.effect);
        if (!c.hold) later(group, c.dur + 30, () => { if (el.getAttribute('data-fx') === c.effect) el.removeAttribute('data-fx'); });
      });
    };

    const applySide = (group: string, c: Extract<Cue, { kind: 'side' }>) => {
      later(group, c.start, () => {
        const board = boardRef?.current;
        if (!board) return;
        if (c.color) board.style.setProperty(`--fx-side-c-${c.effect}`, c.color);
        if (c.effect === 'shimmer') {
          const order = Array.from(board.querySelectorAll(`.chess-board-piece[data-piece-color="${c.side}"]`)) as HTMLElement[];
          order.sort((p, q) => (p.dataset.square ?? '').localeCompare(q.dataset.square ?? '')).forEach((el, i) => el.style.setProperty('--fx-i', String(i)));
        }
        board.setAttribute(`data-fx-${c.side}`, c.effect);
        touch(group, board, `data-fx-${c.side}`, c.effect);
        if (!c.hold) later(group, c.dur + 30, () => { if (board.getAttribute(`data-fx-${c.side}`) === c.effect) board.removeAttribute(`data-fx-${c.side}`); });
      });
    };

    const onDelivery = ({ event, plan }: { event: ChessEvent; plan: FxPlan | null }) => {
      if (!plan || event.fen !== fenRef.current) return;
      const conn = event.type === 'disconnect' || event.type === 'reconnect';
      const group = conn ? `conn:${(event as { side: Side }).side}` : `${plan.event}:${nextId.current}`;
      if (conn) clearGroup(g => g === group);
      if (plan.cinematic) clearGroup(g => !g.startsWith('conn:')); // an outcome replaces check and capture effects
      const fresh: Item[] = [];
      for (const cue of plan.cues) {
        if (mode === 'overlay' && !OVERLAY_KINDS.has(cue.kind)) continue;
        if (mode === '2d' && cue.kind === 'piece') { applyPiece(group, cue); continue; }
        if (mode === '2d' && cue.kind === 'side') { applySide(group, cue); continue; }
        const id = nextId.current++;
        fresh.push({ id, cue, group });
        const hold = 'hold' in cue && cue.hold;
        if (!hold) later(group, cue.start + cue.dur + 60, () => setItems(list => list.filter(i => i.id !== id)));
      }
      // An execution that shatters the king leaves shards of it.
      if (mode === '2d') {
        for (const cue of plan.cues) {
          if (cue.kind === 'piece' && cue.effect === 'shatter') {
            const piece = pieceAt(event.fen, cue.square);
            if (!piece) continue;
            const id = nextId.current++;
            const ghost: Cue = { kind: 'ghost', square: cue.square, piece, style: 'fragment', color: '#9AD4FF', start: cue.start, dur: cue.dur };
            fresh.push({ id, cue: ghost, group });
            later(group, cue.start + cue.dur + 60, () => setItems(list => list.filter(i => i.id !== id)));
          }
        }
      }
      if (fresh.length) setItems(list => [...list, ...fresh]);
    };
    const unsub = chessEvents.subscribe(onDelivery);
    return () => {
      unsub();
      clearGroup(() => true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const skip = () => {
    chessEvents.skip();
    setItems(list => list.filter(i => i.cue.kind !== 'title'));
  };

  const draw = (list: Item[]) => list.map(({ id, cue }) => {
    const base = { '--fx-delay': `${cue.start}ms`, '--fx-dur': `${cue.dur}ms` };
    const hold = 'hold' in cue && cue.hold ? ' fx-hold' : '';
    switch (cue.kind) {
      case 'glow':
        return cue.squares.map((sq, i) => { const c = cell(sq, isFlipped); return <div key={`${id}-${i}`} className={`fx-sq fx-anim fx-glow${hold}`} style={css({ ...base, left: pct(c.x), top: pct(c.y), '--fx-c': cue.color })} />; });
      case 'pulse': {
        const c = cell(cue.square, isFlipped);
        return <div key={id} className="fx-sq fx-pulse" style={css({ ...base, left: pct(c.x), top: pct(c.y), '--fx-c': cue.color })}>{Array.from({ length: cue.rings ?? 2 }, (_, i) => <i key={i} style={css({ '--i': i })} />)}</div>;
      }
      case 'wave':
      case 'trail': {
        const a = point(cue.from, isFlipped), b = point(cue.to, isFlipped);
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) - (cue.kind === 'wave' ? 0.35 : 0);
        return <div key={id} className={`fx-wave${cue.kind === 'trail' ? ' fx-trail' : ''}`} style={css({ ...base, left: pct(a.x), top: pct(a.y), width: pct(Math.max(0.2, len)), transform: `rotate(${Math.atan2(dy, dx)}rad)`, '--fx-c': cue.color })}><i /></div>;
      }
      case 'ripple': {
        const p = point(cue.origin, isFlipped);
        return <div key={id} className="fx-anim fx-ripple" style={css({ ...base, left: pct(p.x), top: pct(p.y), '--fx-c': cue.color, '--fx-s': Math.min(0.9, cue.strength ?? 0.6) })} />;
      }
      case 'shade':
        return <div key={id} className={`fx-anim fx-shade${hold}`} style={css({ ...base, '--fx-c': cue.color, '--fx-s': cue.level })} />;
      case 'light': {
        const p = point(cue.origin, isFlipped);
        return <div key={id} className={`fx-anim fx-light${hold}`} style={css({ ...base, left: pct(p.x), top: pct(p.y), '--fx-c': cue.color })} />;
      }
      case 'impact': {
        const c = cell(cue.square, isFlipped);
        return <div key={id} className="fx-sq fx-impact" style={css({ ...base, left: pct(c.x), top: pct(c.y), '--fx-c': cue.color })} />;
      }
      case 'shield': {
        const c = cell(cue.square, isFlipped);
        return <div key={id} className="fx-sq fx-anim fx-shield" style={css({ ...base, left: pct(c.x), top: pct(c.y), '--fx-c': cue.color })} />;
      }
      case 'ghost': {
        if (!renderPiece) return null;
        const c = cell(cue.square, isFlipped);
        const n = cue.style === 'fragment' || cue.style === 'crumble' ? 4 : 1;
        return (
          <div key={id} className={`fx-sq fx-ghost ${cue.style}`} style={css({ ...base, left: pct(c.x), top: pct(c.y), '--fx-c': cue.color })} data-fx-ghost={cue.piece.type}>
            {Array.from({ length: n }, (_, i) => <div key={i} className="fx-g">{renderPiece(cue.piece.type, cue.piece.color)}</div>)}
          </div>
        );
      }
      case 'echo':
        if (!renderPiece) return null;
        return cue.pieces.map((p, i) => {
          const c = cell(p.square, isFlipped);
          return <div key={`${id}-${i}`} className="fx-sq fx-echo" aria-hidden="true" style={css({ ...base, '--fx-delay': `${cue.start + i * 140}ms`, left: pct(c.x), top: pct(c.y), '--fx-c': cue.color })}><div className="fx-g">{renderPiece(p.type, p.color)}</div></div>;
        });
      case 'counter':
        return <FxCounter key={id} cue={cue} label={t('fx.fiftyLabel', cue.label)} />;
      case 'banner':
        return <div key={id} role="status" className={`fx-anim fx-banner ${cue.tone}${hold}`} style={css(base)}>{t(`fx.banner.${bannerKey(cue.text)}`, cue.text)}</div>;
      case 'title':
        return <FxTitle key={id} cue={cue} busy={busy} onSkip={skip} />;
      default:
        return null;
    }
  });

  // Darkening, light and square highlights go under the pieces; everything else over them.
  const under = items.filter(i => UNDER_KINDS.has(i.cue.kind));
  const over = items.filter(i => !UNDER_KINDS.has(i.cue.kind));
  if (mode === 'overlay') return <div className="fx-layer fx-overlay" data-fx-layer="overlay">{draw(over)}</div>;
  return (
    <>
      <div className="fx-layer fx-under" data-fx-layer="under">{draw(under)}</div>
      <div className="fx-layer" data-fx-layer="2d">{draw(over)}</div>
    </>
  );
};

const bannerKey = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

const TONE_COLOR: Record<TitleCue['tone'], string> = {
  victory: '#FFD60A', defeat: '#9AA4B2', draw: '#B8C4D6', neutral: '#C8D2E0', execution: '#FF4D5E', mercy: '#FFE9B0', warning: '#FFB020',
};

const FxTitle: React.FC<{ cue: TitleCue; busy: boolean; onSkip: () => void }> = ({ cue, busy, onSkip }) => {
  const { t } = useTranslation();
  const titleText = t(`fx.title.${cue.key}`, cue.title);
  // The planner writes "White wins on time": the name stays as it is, the rest is said in the reader's language.
  const line = (text: string): string => {
    const m = /^(.+) (wins on time|wins|resigns)$/.exec(text);
    if (!m) return t(`fx.line.${bannerKey(text)}`, text);
    const name = m[1] === 'White' ? t('board.white', 'White') : m[1] === 'Black' ? t('board.black', 'Black') : m[1];
    return t(`fx.line.${bannerKey(m[2])}`, { name, defaultValue: text });
  };
  return (
    <div className="fx-title" role="status" aria-live="polite" data-fx-title={cue.key}>
      <div className="fx-card" style={css({ '--fx-delay': `${cue.start}ms`, '--fx-dur': `${cue.dur}ms`, '--fx-c': TONE_COLOR[cue.tone] })}>
        <h2 style={css({ '--fx-delay': `${cue.start}ms`, '--fx-dur': `${cue.dur}ms` })}>{titleText}</h2>
        {(cue.subtitle || cue.detail) && <div className="fx-rule" />}
        {cue.subtitle && <p>{cue.subtitle.split(' · ').map(line).join(' · ')}</p>}
        {cue.detail && <p className="fx-detail">{cue.detail}</p>}
        {busy && <button type="button" className="fx-skip" onClick={onSkip}>{t('fx.skip', 'Skip')}</button>}
      </div>
    </div>
  );
};

const FxCounter: React.FC<{ cue: Extract<Cue, { kind: 'counter' }>; label: string }> = ({ cue, label }) => {
  const [n, setN] = useState(cue.from);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + cue.start;
    const step = (now: number) => {
      const k = Math.max(0, Math.min(1, (now - start) / (cue.dur * 0.7)));
      setN(Math.round(cue.from + (cue.to - cue.from) * k));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cue]);
  return (
    <div className="fx-anim fx-counter" style={css({ '--fx-delay': `${cue.start}ms`, '--fx-dur': `${cue.dur}ms` })}>
      <b>{n}</b>
      <span>{label}</span>
    </div>
  );
};
