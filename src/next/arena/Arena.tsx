import { useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react';
import type { QualityLevel } from '../../components/spatial/quality';
import { quadTransform } from './homography';
import { ArenaScene, type Marks } from './scene';
import { setBoardView } from './settings';
import type { World } from './worlds';

/** The grid's own size before it is laid over the 3D board. */
export const GRID = 800;

export default function Arena({ fen, side, world, level, auto, marks, mated, grid, scene }: {
  fen: string; side: 'w' | 'b'; world: World; level: QualityLevel; auto: boolean; marks: Marks; mated: 'w' | 'b' | null;
  grid: RefObject<HTMLDivElement | null>; scene: Ref<ArenaScene | null>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ArenaScene | null>(null);
  useImperativeHandle(scene, () => view as ArenaScene, [view]);

  useEffect(() => {
    const canvas = document.createElement('canvas'); canvas.className = 'absolute inset-0 size-full'; canvas.setAttribute('aria-hidden', 'true'); box.current!.append(canvas);
    let s: ArenaScene;
    try {
      s = new ArenaScene(canvas, {
        world, level, auto, side, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        onQuad: q => { if (grid.current) grid.current.style.transform = quadTransform(GRID, GRID, q); },
        // The game goes on, on the flat board.
        onLost: () => setBoardView({ mode: '2d' }, false),
      });
    } catch { canvas.remove(); setBoardView({ mode: '2d' }, false); return; }
    const fit = new ResizeObserver(() => s.resize(box.current!.clientWidth, box.current!.clientHeight)); fit.observe(box.current!);
    const seen = new IntersectionObserver(e => s.show(e.some(x => x.isIntersecting))); seen.observe(box.current!);
    setView(s);
    // For browser tests: where the squares are and what the scene shows.
    (window as unknown as { __arena?: ArenaScene }).__arena = s;
    return () => { fit.disconnect(); seen.disconnect(); s.dispose(); canvas.remove(); setView(null); };
    // A new world is a new scene. The side turns the camera, below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, level, auto]);

  useEffect(() => { view?.setSide(side); }, [view, side]);
  useEffect(() => { view?.setPosition(fen); }, [view, fen]);
  useEffect(() => { view?.setMarks(marks); }, [view, marks]);
  useEffect(() => { if (mated) view?.mate(mated); }, [view, mated]);
  return <div ref={box} className="absolute inset-0 overflow-hidden sm:rounded-lg" style={{ background: world.sky.low }} />;
}
