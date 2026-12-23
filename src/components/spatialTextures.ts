/**
 * Procedural surface textures for the 3D board and its rooms: wood grain,
 * marble veins, stone blocks, plaster. Drawn once on a small canvas, so there
 * is nothing to download. All of them use a seeded generator, so a given
 * surface looks the same every time.
 */
import * as THREE from 'three';
import { mixHex } from '../utils/boardPalette';

export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;

function canvas(size: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Wood: lengthwise grain with wavy rings and the odd knot; `planks` draws board seams. */
export function woodTexture(base: string, opts: { planks?: number; size?: number; seed?: number; repeat?: [number, number] } = {}): THREE.CanvasTexture {
  const size = opts.size ?? 512;
  const rand = seeded(opts.seed ?? 7);
  const [c, ctx] = canvas(size);
  const planks = opts.planks ?? 1;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const tone = mixHex(base, rand() < 0.5 ? '#000000' : '#ffffff', 0.04 + rand() * 0.07);
    ctx.fillStyle = tone;
    ctx.fillRect(p * pw, 0, pw, size);
    // grain lines
    const lines = Math.round(pw / 3);
    for (let i = 0; i < lines; i++) {
      const x0 = p * pw + rand() * pw;
      const amp = 1 + rand() * 3;
      const freq = 0.01 + rand() * 0.02;
      const ph = rand() * 6.28;
      ctx.strokeStyle = rgba(rand() < 0.7 ? mixHex(tone, '#000000', 0.45) : mixHex(tone, '#ffffff', 0.35), 0.06 + rand() * 0.14);
      ctx.lineWidth = 0.6 + rand() * 1.4;
      ctx.beginPath();
      for (let y = 0; y <= size; y += 8) {
        const x = x0 + Math.sin(y * freq + ph) * amp;
        if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // a knot with rings around it
    if (rand() < 0.35) {
      const kx = p * pw + pw * (0.25 + rand() * 0.5);
      const ky = rand() * size;
      for (let r = 2; r < 14; r += 2.2) {
        ctx.strokeStyle = rgba(mixHex(tone, '#000000', 0.5), 0.22 - r * 0.012);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 0.9, r * 2.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (planks > 1) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(p * pw, 0, 1.5, size);
    }
  }
  return toTexture(c, opts.repeat?.[0] ?? 1, opts.repeat?.[1] ?? 1);
}

/** Marble: a soft body colour crossed by veins that fork. */
export function marbleTexture(base: string, vein: string, opts: { size?: number; seed?: number; veins?: number; repeat?: [number, number] } = {}): THREE.CanvasTexture {
  const size = opts.size ?? 512;
  const rand = seeded(opts.seed ?? 11);
  const [c, ctx] = canvas(size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // clouds
  for (let i = 0; i < 40; i++) {
    const g = ctx.createRadialGradient(rand() * size, rand() * size, 0, rand() * size, rand() * size, 40 + rand() * 120);
    g.addColorStop(0, rgba(rand() < 0.5 ? mixHex(base, '#ffffff', 0.3) : mixHex(base, vein, 0.25), 0.18));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const drawVein = (x: number, y: number, ang: number, width: number, depth: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 22;
    for (let i = 0; i < steps; i++) {
      ang += (rand() - 0.5) * 0.9;
      x += Math.cos(ang) * (size / 22);
      y += Math.sin(ang) * (size / 22);
      ctx.lineTo(x, y);
      if (depth > 0 && rand() < 0.1) drawVein(x, y, ang + (rand() - 0.5) * 1.6, width * 0.6, depth - 1);
    }
    ctx.lineWidth = width * 3;
    ctx.strokeStyle = rgba(vein, 0.06);
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = rgba(vein, 0.32);
    ctx.stroke();
  };
  const n = opts.veins ?? 6;
  for (let i = 0; i < n; i++) drawVein(rand() * size, rand() * size, rand() * 6.28, 0.7 + rand() * 1.6, 2);
  return toTexture(c, opts.repeat?.[0] ?? 1, opts.repeat?.[1] ?? 1);
}

/** Stone: dressed blocks with mortar lines and speckled faces. */
export function stoneTexture(base: string, opts: { size?: number; seed?: number; rows?: number; cols?: number; repeat?: [number, number]; mortar?: string } = {}): THREE.CanvasTexture {
  const size = opts.size ?? 512;
  const rand = seeded(opts.seed ?? 3);
  const [c, ctx] = canvas(size);
  const rows = opts.rows ?? 4;
  const cols = opts.cols ?? 3;
  const bh = size / rows;
  const bw = size / cols;
  ctx.fillStyle = opts.mortar ?? mixHex(base, '#000000', 0.45);
  ctx.fillRect(0, 0, size, size);
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let k = -1; k <= cols; k++) {
      const x = k * bw + off;
      ctx.fillStyle = mixHex(base, rand() < 0.5 ? '#000000' : '#ffffff', 0.03 + rand() * 0.08);
      ctx.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 22;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c, opts.repeat?.[0] ?? 1, opts.repeat?.[1] ?? 1);
}

/** Plaster: a flat colour with a faint mottled grain. */
export function plasterTexture(base: string, opts: { size?: number; seed?: number; repeat?: [number, number] } = {}): THREE.CanvasTexture {
  const size = opts.size ?? 256;
  const rand = seeded(opts.seed ?? 5);
  const [c, ctx] = canvas(size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 160; i++) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30 + rand() * 60);
    g.addColorStop(0, rgba(rand() < 0.5 ? '#ffffff' : '#000000', 0.05));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(rand() * size, rand() * size);
    ctx.fillStyle = g;
    ctx.fillRect(-90, -90, 180, 180);
    ctx.restore();
  }
  return toTexture(c, opts.repeat?.[0] ?? 1, opts.repeat?.[1] ?? 1);
}

/** Soft vertical gradient, for skies and studio backdrops. */
export function gradientTexture(stops: [number, string][], height = 256): THREE.CanvasTexture {
  const [c, ctx] = canvas(height);
  const g = ctx.createLinearGradient(0, 0, 0, height);
  for (const [at, col] of stops) g.addColorStop(at, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, height, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A letter or digit for the frame's coordinates. */
export function glyphTexture(text: string, color: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = color;
  ctx.font = '600 84px "Space Grotesk", Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A 21-ray sun, drawn as a flat emblem. */
export function sunTexture(color: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.translate(128, 128);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 21; i++) {
    const a = (i / 21) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-12, -64);
    ctx.lineTo(12, -64);
    ctx.lineTo(0, -122);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A soft round glow (sun, moon, lamps), for additive sprites. */
export function glowTexture(color: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, rgba(color, 0.95));
  g.addColorStop(0.25, rgba(color, 0.45));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const KILIM = { red: '#7d1f22', dark: '#2a1a1c', indigo: '#22345a', cream: '#e6d3a8', ochre: '#c98a2e', green: '#3d5a3a' };

/** A row of stepped diamonds, the kilim motif, filling a band from y to y + h. */
function diamonds(ctx: Ctx, w: number, y: number, h: number, n: number, colours: string[], ground: string) {
  ctx.fillStyle = ground;
  ctx.fillRect(0, y, w, h);
  const step = w / n;
  const rows = 9;
  for (let i = 0; i < n; i++) {
    colours.forEach((c, k) => {
      const s = 1 - k / colours.length;
      ctx.fillStyle = c;
      for (let r = 0; r < rows; r++) {
        const half = (1 - Math.abs((r + 0.5) / rows - 0.5) * 2) * s;
        ctx.fillRect((i + 0.5) * step - (half * step) / 2, y + h / 2 + (r / rows - 0.5) * h * s, half * step, (h * s) / rows + 1);
      }
    });
  }
}

/** The weave: fine threads over everything, so flat colour reads as wool. */
function weave(ctx: Ctx, size: number, seed: number) {
  const rand = seeded(seed);
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = rand() > 0.5 ? `rgba(0,0,0,${0.05 + rand() * 0.12})` : `rgba(255,240,210,${rand() * 0.07})`;
    ctx.fillRect(0, y, size, 1);
  }
}

/** A flat-woven Kurdish kilim: bands of stepped diamonds between narrow stripes. */
export function kilimTexture(repeat: [number, number] = [1, 1], seed = 4): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = canvas(size);
  const { red, dark, indigo, cream, ochre, green } = KILIM;
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, size, size);
  diamonds(ctx, size, 26, 132, 4, [cream, indigo, ochre], red);
  diamonds(ctx, size, 190, 132, 4, [dark, ochre, red, cream], indigo);
  diamonds(ctx, size, 354, 132, 4, [cream, green, ochre], red);
  for (const y of [0, 164, 328, 492]) {
    ctx.fillStyle = dark; ctx.fillRect(0, y, size, 20);
    ctx.fillStyle = cream;
    for (let x = 0; x < size; x += 32) { ctx.beginPath(); ctx.moveTo(x, y + 20); ctx.lineTo(x + 16, y); ctx.lineTo(x + 32, y + 20); ctx.fill(); }
  }
  weave(ctx, size, seed);
  return toTexture(c, ...repeat);
}

/** The round cloth under the board: rings of triangles and diamonds round a madder-red field. */
export function roundKilimTexture(): THREE.CanvasTexture {
  const size = 1024;
  const [c, ctx] = canvas(size);
  const { red, dark, indigo, cream, ochre } = KILIM;
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, size, size);
  weave(ctx, size, 9);
  ctx.translate(size / 2, size / 2);
  const ring = (r0: number, r1: number, colour: string) => { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(0, 0, r1, 0, Math.PI * 2); ctx.arc(0, 0, r0, 0, Math.PI * 2, true); ctx.fill(); };
  const teeth = (n: number, r0: number, r1: number, colour: string, shift = 0) => {
    ctx.fillStyle = colour;
    for (let i = 0; i < n; i++) {
      const a = ((i + shift) / n) * Math.PI * 2; const d = Math.PI / n;
      ctx.beginPath(); ctx.moveTo(Math.cos(a - d) * r0, Math.sin(a - d) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.lineTo(Math.cos(a + d) * r0, Math.sin(a + d) * r0); ctx.fill();
    }
  };
  ring(404, 512, dark);
  teeth(84, 500, 478, cream);
  ring(410, 470, indigo);
  for (const [k, colour] of [[1, cream], [0.62, red], [0.3, ochre]] as const) {
    teeth(42, 440, 440 + 27 * k, colour); teeth(42, 440, 440 - 27 * k, colour);
  }
  teeth(84, 404, 386, ochre);
  return toTexture(c);
}
