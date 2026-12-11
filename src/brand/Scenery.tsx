import React, { useEffect, useRef, useState } from 'react';

/**
 * The Obsidian Blue backdrop for screens without a board: a blue-lit obsidian
 * base, a faint kilim-style diamond pattern with a hairline sun ring, and the
 * Zagros ridgelines along the bottom. Three still WebP layers (about 25 KB).
 *
 * Night Summit and Midnight show the flag over the night summit instead, and Daylight the golden
 * mountain village: one photo each (50-150 KB, a smaller file on narrow screens) under a veil in
 * the theme's own background colour, so text above stays readable.
 *
 * On a mouse or trackpad the pattern and the mountains shift a few pixels with
 * the pointer, which gives the layers depth. Nothing moves with reduced motion,
 * on touch screens, or while the tab is hidden. It loads after the first paint
 * and is only shown in the Obsidian Blue theme (see brand.css).
 */

const PATTERN_SHIFT = 6;
const MOUNTAIN_SHIFT = 2;

export const Scenery: React.FC = () => {
  const [ready, setReady] = useState(false);
  const patternRef = useRef<HTMLDivElement>(null);
  const mountainRef = useRef<HTMLDivElement>(null);

  // Which backdrop the theme asks for (html[data-scenery], set in themePresets.ts).
  const [kind, setKind] = useState<string | null>(() =>
    typeof document === 'undefined' ? null : document.documentElement.getAttribute('data-scenery'));
  useEffect(() => {
    const root = document.documentElement;
    const obs = new MutationObserver(() => setKind(root.getAttribute('data-scenery')));
    obs.observe(root, { attributes: true, attributeFilter: ['data-scenery'] });
    return () => obs.disconnect();
  }, []);

  // Start loading as soon as the scenery mounts, and only the pictures this backdrop uses.
  // The screen above them is already painted; waiting for an idle moment held the backdrop
  // back by seconds on slow phones, and it is the largest thing on screen.
  useEffect(() => {
    setReady(false);
    if (!kind) return;
    const small = window.innerWidth < 900;
    const files = kind === 'layers'
      ? ['bg/base.webp', 'bg/pattern.webp', 'bg/mountains.webp']
      : kind === 'night' ? [small ? 'scenery/night-960.webp' : 'scenery/night-1920.webp']
      : [small ? 'scenery/village-900.webp' : 'scenery/village-1344.webp'];
    let live = true;
    let pending = files.length;
    for (const name of files) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = img.onerror = () => {
        if (--pending === 0 && live) setReady(true);
      };
      img.src = `/brand/${name}`;
    }
    return () => { live = false; };
  }, [kind]);

  // Pointer parallax: fine pointers only, never with reduced motion.
  useEffect(() => {
    if (!ready) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia?.('(hover: hover) and (pointer: fine)');
    if (!fine?.matches || reduce?.matches) return;

    const goal = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (document.hidden) return;
      now.x += (goal.x - now.x) * 0.08;
      now.y += (goal.y - now.y) * 0.08;
      if (patternRef.current) patternRef.current.style.transform = `translate3d(${(now.x * PATTERN_SHIFT).toFixed(2)}px, ${(now.y * PATTERN_SHIFT).toFixed(2)}px, 0)`;
      if (mountainRef.current) mountainRef.current.style.transform = `translate3d(${(now.x * MOUNTAIN_SHIFT).toFixed(2)}px, 0, 0)`;
      // Keep easing until the layers settle, then stop asking for frames.
      if (Math.abs(goal.x - now.x) > 0.002 || Math.abs(goal.y - now.y) > 0.002) frame = requestAnimationFrame(apply);
    };
    const onMove = (e: PointerEvent) => {
      goal.x = (e.clientX / window.innerWidth) * 2 - 1;
      goal.y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ready, kind]);

  if (!kind) return null;
  if (kind !== 'layers') {
    return (
      <div aria-hidden className={`cks-scenery cks-scenery--photo ${ready ? 'is-ready' : ''}`} data-kind={kind}>
        <div ref={mountainRef} className="cks-scenery-layer cks-scenery-photo" />
        <div className="cks-scenery-layer cks-scenery-veil" />
      </div>
    );
  }

  return (
    <div aria-hidden className={`cks-scenery ${ready ? 'is-ready' : ''}`}>
      <div className="cks-scenery-layer cks-scenery-base" />
      <div ref={patternRef} className="cks-scenery-layer cks-scenery-pattern" />
      <div ref={mountainRef} className="cks-scenery-layer cks-scenery-mountains" />
    </div>
  );
};

export default Scenery;
