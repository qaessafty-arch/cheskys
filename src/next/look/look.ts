import { paletteOf, type Palette, type Tones } from './palette';

const KEY = 'cheskys_next_look';
const NAMES = ['background', 'surface', 'surface-raised', 'border', 'border-strong', 'text-primary', 'text-secondary', 'text-muted', 'accent', 'accent-strong', 'accent-hover', 'accent-text', 'board-light', 'board-dark'];

function paint(p: Palette | null) {
  const root = document.documentElement;
  for (const n of NAMES) if (p) root.style.setProperty(`--color-${n}`, p[n]); else root.style.removeProperty(`--color-${n}`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p?.background ?? '#080D17');
}

/** The world's colours for the whole app. Without tones it is the Cheskys look itself. */
export function wear(tones: Tones | undefined, keep = true) {
  const p = tones ? paletteOf(tones) : null;
  paint(p);
  if (keep) try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); } catch { /* storage blocked: for this visit */ }
}

/** Whether any world but the first was chosen here. */
export const worn = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };

/** Before the first paint: the colours last worn, without loading the worlds. Anything that is not a colour is ignored. */
export function wearAgain() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Palette | null;
    if (p && NAMES.every(n => /^#[0-9a-f]{6}$/i.test(p[n]))) paint(p);
  } catch { /* the Cheskys look */ }
}
