/**
 * The flag of Kurdistan, drawn from one definition everywhere Cheskys shows it
 * (logo, favicon, banner, header, loading, profile, tournaments, victory).
 *
 * Official design: proportions 2:3; three equal horizontal stripes, red over
 * white over green; a golden sun with 21 rays centred on the white stripe.
 * Colours as set by the Cheskys brand brief. Never recolour or simplify it.
 */
export const KURDISTAN_COLORS = {
  red: '#ED1C24',
  white: '#FFFFFF',
  green: '#00A651',
  sun: '#FFD700',
} as const;

/** Width : height of the flag. */
export const FLAG_RATIO = 3 / 2;
export const SUN_RAYS = 21;

/** Sun geometry relative to the height of one stripe. */
const SUN_OUTER = 0.47; // tip of the rays, so the sun sits inside the white stripe
const SUN_DISC = 0.26;  // the central disc

export interface FlagGeometry {
  width: number;
  height: number;
  stripe: number;
  sun: { cx: number; cy: number; disc: number; rays: string[] };
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Flag geometry at (0,0) with the given width (height follows the 2:3 ratio). */
export function flagGeometry(width: number): FlagGeometry {
  const height = width / FLAG_RATIO;
  const stripe = height / 3;
  const cx = width / 2;
  const cy = height / 2;
  const outer = stripe * SUN_OUTER;
  const disc = stripe * SUN_DISC;
  const step = (Math.PI * 2) / SUN_RAYS;
  const rays: string[] = [];
  for (let i = 0; i < SUN_RAYS; i++) {
    // Rays point straight up first, then go round; their bases meet on the disc.
    const a = -Math.PI / 2 + i * step;
    const tip = [cx + Math.cos(a) * outer, cy + Math.sin(a) * outer];
    const b1 = [cx + Math.cos(a - step / 2) * disc * 0.98, cy + Math.sin(a - step / 2) * disc * 0.98];
    const b2 = [cx + Math.cos(a + step / 2) * disc * 0.98, cy + Math.sin(a + step / 2) * disc * 0.98];
    rays.push(`M${r3(b1[0])} ${r3(b1[1])}L${r3(tip[0])} ${r3(tip[1])}L${r3(b2[0])} ${r3(b2[1])}Z`);
  }
  return { width, height, stripe, sun: { cx, cy, disc, rays } };
}

/** SVG markup of the flag (no outer <svg>), placed at 0,0. */
export function flagSvg(width: number, opts: { id?: string } = {}): string {
  const g = flagGeometry(width);
  const c = KURDISTAN_COLORS;
  const id = opts.id ? ` id="${opts.id}"` : '';
  return `<g${id} data-flag="kurdistan">`
    + `<rect width="${r3(g.width)}" height="${r3(g.stripe)}" fill="${c.red}"/>`
    + `<rect y="${r3(g.stripe)}" width="${r3(g.width)}" height="${r3(g.stripe)}" fill="${c.white}"/>`
    + `<rect y="${r3(g.stripe * 2)}" width="${r3(g.width)}" height="${r3(g.height - g.stripe * 2)}" fill="${c.green}"/>`
    + `<g fill="${c.sun}" data-sun="true"><circle cx="${r3(g.sun.cx)}" cy="${r3(g.sun.cy)}" r="${r3(g.sun.disc)}"/>`
    + `<path d="${g.sun.rays.join('')}"/></g>`
    + `</g>`;
}

/** A standalone flag SVG document. */
export function flagDocument(width = 300): string {
  const g = flagGeometry(width);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r3(g.width)} ${r3(g.height)}" role="img" aria-label="Flag of Kurdistan">${flagSvg(width)}</svg>`;
}
