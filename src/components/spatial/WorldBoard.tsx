import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Move, Square } from 'chess.js';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../context/SettingsContext';
import { BoardFxLayer } from '../../fx/BoardFxLayer';
import { chessEvents } from '../../fx/manager';
import { SpatialFxPlayer } from '../../fx/spatialFx';
import { isConnection, isOutcome } from '../../fx/types';
import { quadTransform } from '../../next/arena/homography';
import { ArenaScene, type Cast, type Marks } from '../../next/arena/scene';
import type { Place } from '../../next/arena/worlds';
import { plannedTargets } from '../../next/board/plan';
import { boardLook } from '../../utils/boardPalette';
import { toggleArrow, type Arrow } from '../board/BoardArrows';
import { useKeptFocus } from '../board/useKeptFocus';
import { usePlannedMove } from '../board/usePlannedMove';
import type { SpatialBoardProps } from '../SpatialBoard';
import { CAMERA_VIEWS, type CameraView } from './cameraPresets';
import { figureMaterial, loadFigures } from './kurdishFigures';
import { FIGURE_FINISH, pieceLook3D, pieceScale, pieceShapeFor, pieceYaw } from './pieceLooks';
import { resolveLevel, type QualityLevel } from './quality';
import { SpatialControls } from './SpatialControls';
import { dressWorld, worldOf } from './worldRooms';

const FILES = 'abcdefgh';
/** The grid's own size before it is laid over the drawn board. */
const GRID = 800;
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;

interface Press { square: string | null; x: number; y: number; kind: 'piece' | 'view' | 'arrow'; moved: boolean }

const hints = () => ({ coarsePointer: matchMedia('(pointer: coarse)').matches, deviceMemory: (navigator as { deviceMemory?: number }).deviceMemory, cores: navigator.hardwareConcurrency });

/**
 * The 3D board in one of the arena's worlds. The scene draws the position; a real grid of squares
 * lies over it, so the keyboard and screen readers can play too. It proposes legal moves only, the
 * same as every other board here.
 */
export const WorldBoard: React.FC<SpatialBoardProps & { place: Place }> = ({
  game, isFlipped, boardTheme, lastMove, onMove, disabled = false, showLegalMoves = true, highlightLastMove = true, hintSquares, planFor = null, arrows, bare = false, onUnsupported, place,
}) => {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const pieceTheme = settings.pieceTheme;
  const fen = game.fen();
  const side = isFlipped ? 'b' : 'w';

  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const scene = useRef<ArenaScene | null>(null);
  const fx = useRef<SpatialFxPlayer | null>(null);
  const press = useRef<Press | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const [made, setMade] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [lost, setLost] = useState(false);
  const [isFs, setIsFs] = useState(false);
  const [view, setView] = useState<CameraView | null>('player');
  const [level, setLevel] = useState<QualityLevel>('high');

  const ownWorld = settings.spatialSet === 'world';
  const world = useMemo(() => (ownWorld ? worldOf(place) : dressWorld(place, boardLook(boardTheme), pieceLook3D(pieceTheme))), [ownWorld, place, boardTheme, pieceTheme]);
  const wantsFigures = !ownWorld && pieceShapeFor(pieceTheme) === 'kurdish';
  const quality = settings.spatialQuality ?? 'auto';
  const live = useRef({ effects: true, captures: true, unsupported: onUnsupported, fen, side });
  live.current = { effects: settings.spatialEffects !== false, captures: settings.fxCaptures !== false && settings.fxAnimations !== false, unsupported: onUnsupported, fen, side };

  // The scene. A new world, set or quality is a new scene; the position goes on.
  useEffect(() => {
    const host = box.current!, start = resolveLevel(quality, hints());
    let gone = false, stop = () => {};
    const build = (cast?: Cast) => {
      if (gone) return;
      const canvas = document.createElement('canvas');
      canvas.className = 'absolute inset-0 w-full h-full';
      canvas.setAttribute('aria-hidden', 'true');
      host.append(canvas);
      let s: ArenaScene;
      try {
        s = new ArenaScene(canvas, {
          world, cast, level: start, auto: quality === 'auto', free: true, side: live.current.side as 'w' | 'b',
          reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
          shatters: () => live.current.effects && live.current.captures,
          onQuad: q => { if (grid.current) grid.current.style.transform = quadTransform(GRID, GRID, q); },
          onLost: () => setLost(true),
        });
      } catch { canvas.remove(); live.current.unsupported?.(); return; }
      const back = () => { setLost(false); setEpoch(n => n + 1); };
      canvas.addEventListener('webglcontextrestored', back);
      const fit = new ResizeObserver(() => { s.resize(host.clientWidth, host.clientHeight); setLevel(s.level); });
      fit.observe(host);
      const seen = new IntersectionObserver(e => s.show(e[e.length - 1].isIntersecting));
      seen.observe(host);
      const player = new SpatialFxPlayer(s.fxHost(() => live.current.effects));
      scene.current = s;
      fx.current = player;
      // For browser tests: where the squares are and what the scene shows.
      (window as unknown as { __arena?: ArenaScene }).__arena = s;
      setLevel(start);
      setMade(n => n + 1);
      stop = () => { canvas.removeEventListener('webglcontextrestored', back); fit.disconnect(); seen.disconnect(); player.dispose(); s.dispose(); canvas.remove(); scene.current = null; fx.current = null; };
    };
    if (!wantsFigures) build();
    else {
      // The figures are downloaded. If that takes long or fails, carved stone stands in, so a game can always be played.
      const late = setTimeout(() => { gone || scene.current || build(); }, 2500);
      loadFigures(start === 'high' ? 'full' : 'light').then(bodies => {
        clearTimeout(late);
        if (gone || scene.current) return;
        const finish = pieceLook3D(pieceTheme);
        build({ bodies, scale: pieceScale('kurdish') * 0.94, yaw: (type, s) => pieceYaw('kurdish', type, s), skin: { w: figureMaterial({ ...finish.w, ...FIGURE_FINISH.w }), b: figureMaterial({ ...finish.b, ...FIGURE_FINISH.b }) } });
      }).catch(() => { clearTimeout(late); if (!scene.current) build(); });
    }
    return () => { gone = true; stop(); };
  }, [world, wantsFigures, pieceTheme, quality, epoch]);

  useEffect(() => { scene.current?.setSide(side); setView('player'); }, [made, side]);
  useEffect(() => { fx.current?.clear(g => !g.startsWith('conn:')); scene.current?.setPosition(fen); }, [made, fen]);

  // Checks, results and connection changes play as on every board here. Moves, captures and promotions are the scene's own.
  useEffect(() => {
    let n = 0;
    return chessEvents.subscribe(({ event, plan }) => {
      const player = fx.current;
      if (!player || !plan || event.fen !== live.current.fen) return;
      if (isConnection(event)) { const group = `conn:${event.side}`; player.clear(g => g === group); player.play(group, plan); return; }
      if (event.type !== 'check' && !isOutcome(event)) return;
      if (plan.cinematic) player.clear(g => !g.startsWith('conn:'));
      player.play(`${plan.event}:${++n}`, plan);
      if (event.type === 'checkmate' && plan.cinematic) scene.current?.orbit(500);
    });
  }, []);

  /* ---- playing ---- */
  const [from, setFrom] = useState<string | null>(null);
  const [cursor, setCursor] = useState(side === 'w' ? 'e2' : 'e7');
  const [drawn, setDrawn] = useState<Arrow[]>([]);
  const { planned, planning, plan, unplan } = usePlannedMove({ game, planFor, disabled, onMove });
  const mover = planning ? planFor : game.turn();
  useEffect(() => { setFrom(null); setDrawn([]); }, [fen, disabled]);

  const targets = useMemo(() => new Set<string>(!from ? [] : planning ? plannedTargets(fen, from, planFor!) : disabled ? [] : (game.moves({ square: from as Square, verbose: true }) as Move[]).map(m => m.to)), [game, fen, from, disabled, planning, planFor]);
  const checked = game.inCheck() ? game.board().flat().find(p => p?.type === 'k' && p.color === game.turn())?.square ?? null : null;
  const marks = useMemo<Marks>(() => ({
    from, targets: showLegalMoves ? [...targets].map(square => ({ square, capture: !!game.get(square as Square) })) : [], last: highlightLastMove && lastMove ? [lastMove.from, lastMove.to] : [],
    check: checked, points: hintSquares ?? [], planned: planned ? [planned.from, planned.to] : [], arrows: arrows?.length ? [...arrows, ...drawn] : drawn,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [from, targets, showLegalMoves, highlightLastMove, lastMove?.from, lastMove?.to, checked, hintSquares?.join(), planned, drawn, arrows, game]);
  useEffect(() => { scene.current?.setMarks(marks); }, [made, marks]);

  const mine = (sq: string | null) => !!sq && (!disabled || planning) && game.get(sq as Square)?.color === mover;
  const play = (a: string, b: string) => { setFrom(null); if (planning) plan({ from: a, to: b }); else onMove(a as Square, b as Square); };
  const choose = (sq: string) => {
    if (planned) unplan();
    if (from && targets.has(sq)) return play(from, sq);
    setFrom(from !== sq && mine(sq) ? sq : null);
  };

  const goView = useCallback((v: CameraView) => { setView(v); scene.current?.look(v); }, []);
  const byKeyboard = useKeptFocus(isFlipped, () => grid.current?.querySelector<HTMLElement>(`[data-square="${cursor}"]`)?.focus());
  const keys = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    byKeyboard.current = true;
    if (e.key === 'Escape') { setFrom(null); unplan(); setDrawn([]); return; }
    const n = Number(e.key), step = STEPS[e.key];
    if (n >= 1 && n <= CAMERA_VIEWS.length) goView(CAMERA_VIEWS[n - 1]);
    else if (e.key === '0') goView('player');
    else if (e.key === '+' || e.key === '=') scene.current?.zoom(0.9);
    else if (e.key === '-') scene.current?.zoom(1.1);
    else if (step) {
      const way = side === 'w' ? 1 : -1;
      const next = `${FILES[Math.min(7, Math.max(0, FILES.indexOf(cursor[0]) + step[0] * way))]}${Math.min(8, Math.max(1, Number(cursor[1]) + step[1] * way))}`;
      setCursor(next);
      grid.current?.querySelector<HTMLElement>(`[data-square="${next}"]`)?.focus();
    } else return;
    e.preventDefault();
  };

  // Pieces stand in front of squares, so the scene says what is under the pointer.
  const spot = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const under = (e: React.PointerEvent) => scene.current?.squareAt(...spot(e)) ?? null;
  const seen = (e: React.PointerEvent) => { const flat = under(e); return flat && targets.has(flat) ? flat : scene.current?.pick(...spot(e), mine) ?? flat; };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 2) { press.current = null; scene.current?.release(); setFrom(null); }
    }
    if (e.button === 2) { press.current = { square: under(e), x: e.clientX, y: e.clientY, kind: 'arrow', moved: false }; return; }
    if (e.button !== 0 || !e.isPrimary) return;
    const square = seen(e);
    press.current = { square, x: e.clientX, y: e.clientY, kind: mine(square) ? 'piece' : 'view', moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    const f = fingers.current;
    if (f.has(e.pointerId)) {
      const apart = () => { const [a, b] = [...f.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
      const before = apart(); f.set(e.pointerId, { x: e.clientX, y: e.clientY }); const now = apart();
      if (before > 10 && now > 10) { scene.current?.zoom(before / now); return; }
    }
    const p = press.current;
    if (!p || p.kind === 'arrow' || !e.isPrimary) return;
    if (!p.moved) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
      p.moved = true;
      if (p.kind === 'piece') { unplan(); setFrom(p.square); } else setView(null);
    }
    if (p.kind === 'piece') scene.current?.carry(p.square!, ...spot(e));
    else { scene.current?.turn(e.clientX - p.x, e.clientY - p.y); p.x = e.clientX; p.y = e.clientY; }
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    const p = press.current;
    if (!p || (p.kind !== 'arrow' && !e.isPrimary)) return;
    press.current = null;
    const to = e.type === 'pointercancel' ? null : under(e);
    if (p.kind === 'arrow') {
      if (planned) return unplan();
      if (p.square && to && p.square !== to) setDrawn(d => toggleArrow(d, { from: p.square!, to }));
      return;
    }
    if (!p.moved) { if (p.square && e.type !== 'pointercancel') choose(p.square); return; }
    if (p.kind !== 'piece') return;
    const legal = !!to && to !== p.square && targets.has(to);
    const promotes = legal && !planning && (game.moves({ square: p.square as Square, verbose: true }) as Move[]).some(m => m.to === to && m.promotion);
    // A legal piece lands from the hand. Any other goes back to its square first.
    if (!legal || planning || promotes) scene.current?.release();
    if (legal) play(p.square!, to!);
    else if (to !== p.square) setFrom(null);
  };
  // A wheel over the board moves the camera, not the page. React's own wheel listener cannot stop the page.
  useEffect(() => {
    const el = box.current!.parentElement!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); scene.current?.zoom(1 + Math.max(-120, Math.min(120, e.deltaY)) * 0.0008); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const about = (sq: string) => {
    const p = game.get(sq as Square);
    return [
      sq, p ? t(`board.piece_${p.color}${p.type}`, `${p.color === 'w' ? 'white' : 'black'} ${PIECES[p.type]}`) : t('board.empty', 'empty'),
      targets.has(sq) && t('board.canMove', 'can move here'), hintSquares?.includes(sq) && t('board.hint', 'hint'), (planned?.from === sq || planned?.to === sq) && t('board.planned', 'planned move'), checked === sq && t('board.inCheck', 'in check'),
    ].filter(Boolean).join(', ');
  };
  const order = side === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const status = game.isCheckmate() ? t('board.statusMate', 'Checkmate') : game.inCheck() ? t('board.statusCheck', '{{side}} is in check', { side: game.turn() === 'w' ? t('board.white', 'White') : t('board.black', 'Black') }) : '';

  return (
    <div ref={root} className={`relative w-full select-none ${isFs ? 'bg-black flex flex-col justify-center' : ''}`} data-ds-keep data-world={place}>
      <div
        dir="ltr"
        className={`relative w-full overflow-hidden rounded-[14px] touch-none ${isFs ? 'h-[calc(100vh-7rem)]' : bare ? 'aspect-[4/3]' : 'aspect-square sm:aspect-[5/4]'}`}
        style={{ background: world.sky.low }}
        onContextMenu={e => e.preventDefault()}
        onPointerDownCapture={() => { byKeyboard.current = false; }}
        onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up}
        onDoubleClick={() => { if (!from) goView('player'); }}
        // A click leaves the focus where it was, so the arrow keys go on stepping through the moves.
        onMouseDown={e => e.preventDefault()}
      >
        <div ref={box} className="absolute inset-0" />
        <div ref={grid} role="grid" aria-label={t('board.gridLabel', 'Chess board')} aria-describedby="world-keys" onKeyDown={keys} className="absolute left-0 top-0" style={{ width: GRID, height: GRID, transformOrigin: '0 0' }}>
          {order.map(r => (
            <div key={r} role="row" className="grid grid-cols-8 h-[12.5%]">
              {order.map(f => {
                const sq = `${FILES[f]}${8 - r}`;
                return (
                  <button
                    key={sq} type="button" role="gridcell" data-square={sq} aria-label={about(sq)} aria-selected={from === sq} tabIndex={cursor === sq ? 0 : -1}
                    onFocus={() => setCursor(sq)} onClick={e => { if (!e.detail) choose(sq); }}
                    className="relative min-w-0 bg-transparent outline-none focus-visible:z-10 focus-visible:shadow-[inset_0_0_0_9px_#fff,inset_0_0_0_14px_#0A84FF]"
                  />
                );
              })}
            </div>
          ))}
        </div>
        <BoardFxLayer fen={fen} isFlipped={isFlipped} mode="overlay" />
        {lost && (
          <div role="status" className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-sm text-center px-6">
            {t('board.gfxLost', 'The graphics were interrupted by the browser. Your game is safe; the board will come back by itself.')}
          </div>
        )}
      </div>
      <p id="world-keys" className="sr-only">{t('board.worldKeys', 'Arrow keys move over the squares, Enter picks up and puts down. 1 to 5 choose a view, plus and minus zoom, 0 resets.')}</p>
      <div role="status" aria-live="polite" className="sr-only">{status}</div>
      {!bare && <>
        <SpatialControls room={place} view={view} onView={goView} rootRef={root} level={level} onFullscreen={setIsFs} />
        <p className="mt-2 text-center text-[12px] text-[var(--ds-text-3,rgba(255,255,255,0.45))]">{t('board.worldHint', 'Drag a piece, or tap it and then a square. Drag anywhere else to look around.')}</p>
      </>}
    </div>
  );
};
