import React, { useEffect, useState } from 'react';

/**
 * The Obsidian Blue backdrop for screens without a board: a blue-lit obsidian
 * base, a faint kilim-style diamond pattern with a hairline sun ring, and the
 * Zagros ridgelines along the bottom. Three still WebP layers (about 25 KB).
 *
 * Night Summit and Midnight show the flag over the night summit instead, and Daylight the golden
 * mountain village: one photo each (50-150 KB, a smaller file on narrow screens) under a veil in
 * the theme's own background colour, so text above stays readable.
 *
 * The picture is still: it never follows the pointer. It loads after the first paint and is
 * only shown in the themes that have one (see brand.css).
 */

export const Scenery: React.FC = () => {
  const [ready, setReady] = useState(false);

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

  if (!kind) return null;
  if (kind !== 'layers') {
    return (
      <div aria-hidden className={`cks-scenery cks-scenery--photo ${ready ? 'is-ready' : ''}`} data-kind={kind}>
        <div className="cks-scenery-layer cks-scenery-photo" />
        <div className="cks-scenery-layer cks-scenery-veil" />
      </div>
    );
  }

  return (
    <div aria-hidden className={`cks-scenery ${ready ? 'is-ready' : ''}`}>
      <div className="cks-scenery-layer cks-scenery-base" />
      <div className="cks-scenery-layer cks-scenery-pattern" />
      <div className="cks-scenery-layer cks-scenery-mountains" />
    </div>
  );
};

export default Scenery;
