// ChessSoundManager: one sound per chess event, from the theme's sound pack.
// Every sound is synthesized with the Web Audio API (no audio files), on the app's shared context,
// so the existing Sound and Volume settings and the browser's autoplay rules apply as they do
// to every other sound: nothing plays before the player has touched the page.
import { soundManager } from '../utils/audio';
import type { SoundPackId } from './theme';

export type FxSoundId =
  | 'move' | 'check' | 'checkmate' | 'execution' | 'mercy' | 'stalemate' | 'draw' | 'resignation' | 'timeout'
  | 'capture_pawn' | 'capture_knight' | 'capture_bishop' | 'capture_rook' | 'capture_queen'
  | 'promotion' | 'castling' | 'en_passant' | 'victory' | 'defeat' | 'disconnect' | 'reconnect';

export const FX_SOUND_IDS: FxSoundId[] = [
  'move', 'check', 'checkmate', 'execution', 'mercy', 'stalemate', 'draw', 'resignation', 'timeout',
  'capture_pawn', 'capture_knight', 'capture_bishop', 'capture_rook', 'capture_queen',
  'promotion', 'castling', 'en_passant', 'victory', 'defeat', 'disconnect', 'reconnect',
];

/** Higher wins: a lower sound never cuts into a higher one that is still playing. */
export const SOUND_PRIORITY: Record<FxSoundId, number> = {
  execution: 100, mercy: 100, checkmate: 100, timeout: 90, resignation: 85, stalemate: 80, draw: 80,
  victory: 70, defeat: 70, check: 60, promotion: 50, castling: 40, en_passant: 36,
  capture_queen: 35, capture_rook: 35, capture_bishop: 35, capture_knight: 35, capture_pawn: 35,
  disconnect: 30, reconnect: 30, move: 10,
};

/** Default per-event level (before the master volume). Check is deliberately quiet. */
export const DEFAULT_LEVEL: Record<FxSoundId, number> = {
  move: 1, check: 0.75, checkmate: 1, execution: 1, mercy: 0.9, stalemate: 0.8, draw: 0.8, resignation: 0.8,
  timeout: 0.9, capture_pawn: 0.9, capture_knight: 0.9, capture_bishop: 0.9, capture_rook: 1, capture_queen: 1,
  promotion: 0.9, castling: 0.9, en_passant: 0.9, victory: 0.85, defeat: 0.75, disconnect: 0.7, reconnect: 0.7,
};

interface Voice { gain: GainNode; id: FxSoundId; priority: number; endsAt: number }

type Ctx = AudioContext;

// --- voices --------------------------------------------------------------------------------

function env(ctx: Ctx, out: AudioNode, when: number, level: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, level), when + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  g.connect(out);
  return g;
}

function tone(ctx: Ctx, out: AudioNode, when: number, freq: number, opts: { type?: OscillatorType; level?: number; attack?: number; decay?: number; glide?: number } = {}) {
  const { type = 'sine', level = 0.3, attack = 0.005, decay = 0.4, glide } = opts;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glide), when + attack + decay);
  osc.connect(env(ctx, out, when, level, attack, decay));
  osc.start(when);
  osc.stop(when + attack + decay + 0.05);
}

/** A struck bar: fundamental plus the inharmonic partials of a metal or glass bar. */
function bell(ctx: Ctx, out: AudioNode, when: number, freq: number, level = 0.25, decay = 0.8) {
  [[1, 1], [2.76, 0.22], [5.4, 0.06]].forEach(([r, a], i) => tone(ctx, out, when, freq * r, { level: level * a, attack: 0.004, decay: decay / (1 + i * 1.2) }));
}

let noiseBuf: AudioBuffer | null = null;
function noiseBuffer(ctx: Ctx): AudioBuffer {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    const len = Math.floor(ctx.sampleRate * 1.2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function noise(ctx: Ctx, out: AudioNode, when: number, opts: { level?: number; attack?: number; decay?: number; filter?: BiquadFilterType; freq?: number; q?: number; sweep?: number } = {}) {
  const { level = 0.3, attack = 0.002, decay = 0.12, filter = 'bandpass', freq = 1800, q = 1, sweep } = opts;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, when);
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(30, sweep), when + attack + decay);
  f.Q.value = q;
  src.connect(f);
  f.connect(env(ctx, out, when, level, attack, decay));
  src.start(when, Math.random() * 0.5);
  src.stop(when + attack + decay + 0.05);
}

/** A wooden piece set down: a band-passed click with a short body. */
function wood(ctx: Ctx, out: AudioNode, when: number, pitch: number, level = 0.4, decay = 0.12) {
  noise(ctx, out, when, { level: level * 0.9, decay: 0.03, freq: pitch * 2.2, q: 1.4 });
  [[1, 1], [2.76, 0.3]].forEach(([r, a], i) => tone(ctx, out, when, pitch * r, { level: level * a, attack: 0.002, decay: decay / (1 + i) }));
}

/** A short electric arc: a buzzy sweep through a resonant band-pass. */
function zap(ctx: Ctx, out: AudioNode, when: number, from: number, to: number, level = 0.12, dur = 0.09) {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(from, when);
  osc.frequency.exponentialRampToValueAtTime(to, when + dur);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = (from + to) / 2;
  f.Q.value = 6;
  osc.connect(f);
  f.connect(env(ctx, out, when, level, 0.003, dur));
  osc.start(when);
  osc.stop(when + dur + 0.05);
}

/** Bullet-inspired crack: a very fast high noise transient, a low body and a short echo. */
function shot(ctx: Ctx, out: AudioNode, when: number, level = 0.5) {
  noise(ctx, out, when, { level, attack: 0.001, decay: 0.05, filter: 'highpass', freq: 1400, q: 0.7 });
  noise(ctx, out, when, { level: level * 0.8, attack: 0.001, decay: 0.22, filter: 'lowpass', freq: 900, sweep: 120 });
  tone(ctx, out, when, 90, { level: level * 0.9, attack: 0.002, decay: 0.32, glide: 38 });
  // echo off distant walls
  noise(ctx, out, when + 0.19, { level: level * 0.22, decay: 0.12, filter: 'lowpass', freq: 1100, sweep: 300 });
  noise(ctx, out, when + 0.41, { level: level * 0.1, decay: 0.14, filter: 'lowpass', freq: 800, sweep: 250 });
}

/** A heavy impact: low drop with dust. */
function thud(ctx: Ctx, out: AudioNode, when: number, level = 0.5) {
  tone(ctx, out, when, 120, { level, attack: 0.002, decay: 0.32, glide: 48 });
  noise(ctx, out, when, { level: level * 0.5, decay: 0.25, filter: 'lowpass', freq: 600, sweep: 150 });
}

/** A soft swelling note (horn-like for battlefield, pad for others). */
function swell(ctx: Ctx, out: AudioNode, when: number, freq: number, level = 0.15, dur = 1.2, type: OscillatorType = 'triangle') {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq * 3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(level, when + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(f); f.connect(g); g.connect(out);
  osc.start(when);
  osc.stop(when + dur + 0.05);
}

const arp = (ctx: Ctx, out: AudioNode, when: number, notes: number[], gap: number, level: number, decay: number) =>
  notes.forEach((n, i) => bell(ctx, out, when + i * gap, n, level, decay));

// --- packs ---------------------------------------------------------------------------------

type Recipe = (ctx: Ctx, out: AudioNode, t: number) => number; // returns length in seconds

const STANDARD: Record<Exclude<FxSoundId, 'move'>, Recipe> = {
  check: (c, o, t) => { bell(c, o, t, 880, 0.18, 0.5); bell(c, o, t + 0.11, 1174.66, 0.15, 0.6); return 0.75; },
  capture_pawn: (c, o, t) => { wood(c, o, t, 430, 0.42, 0.1); return 0.2; },
  capture_knight: (c, o, t) => { noise(c, o, t, { level: 0.12, decay: 0.12, freq: 2200, sweep: 500 }); wood(c, o, t + 0.06, 360, 0.42); return 0.3; },
  capture_bishop: (c, o, t) => { wood(c, o, t, 500, 0.36); bell(c, o, t + 0.03, 2093, 0.08, 0.25); bell(c, o, t + 0.07, 2637, 0.06, 0.22); return 0.35; },
  capture_rook: (c, o, t) => { thud(c, o, t, 0.42); wood(c, o, t, 260, 0.36, 0.16); return 0.4; },
  capture_queen: (c, o, t) => { wood(c, o, t, 440, 0.4); arp(c, o, t + 0.05, [1568, 1318.5, 1046.5], 0.07, 0.09, 0.4); noise(c, o, t + 0.05, { level: 0.05, decay: 0.45, filter: 'highpass', freq: 5000 }); return 0.6; },
  castling: (c, o, t) => { wood(c, o, t, 300, 0.4); wood(c, o, t + 0.11, 340, 0.38); return 0.3; },
  en_passant: (c, o, t) => { noise(c, o, t, { level: 0.08, decay: 0.09, freq: 3000, sweep: 900 }); wood(c, o, t + 0.05, 480, 0.4); return 0.25; },
  promotion: (c, o, t) => { arp(c, o, t, [523.25, 659.25, 783.99, 1046.5], 0.06, 0.15, 0.6); noise(c, o, t + 0.2, { level: 0.04, decay: 0.5, filter: 'highpass', freq: 6000 }); return 0.85; },
  checkmate: (c, o, t) => { bell(c, o, t, 196, 0.3, 1.6); bell(c, o, t + 0.02, 293.66, 0.2, 1.5); bell(c, o, t + 0.25, 392, 0.18, 1.4); return 1.7; },
  execution: (c, o, t) => { thud(c, o, t + 0.85, 0.5); bell(c, o, t + 0.86, 155.56, 0.32, 2); bell(c, o, t + 0.88, 233.08, 0.14, 1.6); return 2.9; },
  mercy: (c, o, t) => { arp(c, o, t + 0.6, [523.25, 659.25, 783.99], 0.28, 0.13, 1.6); swell(c, o, t + 1.8, 261.63, 0.08, 1.8, 'sine'); return 3.6; },
  stalemate: (c, o, t) => { bell(c, o, t, 392, 0.14, 1.2); bell(c, o, t + 0.45, 392, 0.1, 1.4); return 1.9; },
  draw: (c, o, t) => { bell(c, o, t, 440, 0.14, 1.2); bell(c, o, t + 0.18, 554.37, 0.12, 1.3); return 1.6; },
  resignation: (c, o, t) => { bell(c, o, t, 392, 0.14, 0.9); bell(c, o, t + 0.32, 349.23, 0.12, 1.2); return 1.5; },
  timeout: (c, o, t) => {
    [0, 0.14, 0.28].forEach(d => wood(c, o, t + d, 1250, 0.22, 0.05));
    tone(c, o, t + 0.45, 220, { type: 'square', level: 0.06, attack: 0.01, decay: 0.45 });
    tone(c, o, t + 0.45, 233, { type: 'square', level: 0.05, attack: 0.01, decay: 0.45 });
    return 1;
  },
  victory: (c, o, t) => { arp(c, o, t, [523.25, 659.25, 783.99, 1046.5], 0.11, 0.2, 1.1); return 1.5; },
  defeat: (c, o, t) => { arp(c, o, t, [392, 311.13, 261.63], 0.22, 0.16, 1.2); return 1.7; },
  disconnect: (c, o, t) => { tone(c, o, t, 660, { level: 0.08, decay: 0.25 }); tone(c, o, t + 0.16, 440, { level: 0.08, decay: 0.35 }); return 0.55; },
  reconnect: (c, o, t) => { tone(c, o, t, 440, { level: 0.08, decay: 0.25 }); tone(c, o, t + 0.14, 660, { level: 0.08, decay: 0.35 }); return 0.5; },
};

/** Blue Obsidian: metallic and controlled electric. */
const OBSIDIAN: Partial<typeof STANDARD> = {
  check: (c, o, t) => { bell(c, o, t, 1318.5, 0.14, 0.45); zap(c, o, t + 0.01, 2400, 900, 0.05, 0.08); bell(c, o, t + 0.12, 1760, 0.1, 0.5); return 0.7; },
  capture_bishop: (c, o, t) => { bell(c, o, t, 2349, 0.1, 0.25); zap(c, o, t, 3000, 1200, 0.05, 0.07); wood(c, o, t + 0.02, 520, 0.3); return 0.35; },
  capture_queen: (c, o, t) => { wood(c, o, t, 440, 0.35); zap(c, o, t + 0.04, 3200, 700, 0.06, 0.18); arp(c, o, t + 0.08, [2093, 1760, 1396.9, 1174.7], 0.06, 0.07, 0.45); return 0.7; },
  capture_rook: (c, o, t) => { thud(c, o, t, 0.4); bell(c, o, t + 0.01, 207.65, 0.12, 0.6); zap(c, o, t, 900, 200, 0.05, 0.12); return 0.6; },
  promotion: (c, o, t) => { zap(c, o, t, 400, 2400, 0.06, 0.3); arp(c, o, t + 0.12, [659.25, 987.77, 1318.5, 1975.5], 0.06, 0.13, 0.7); return 0.95; },
  execution: (c, o, t) => {
    zap(c, o, t + 0.3, 1200, 3000, 0.05, 0.4);
    noise(c, o, t + 0.85, { level: 0.35, attack: 0.001, decay: 0.08, filter: 'highpass', freq: 3000 });
    zap(c, o, t + 0.85, 3800, 180, 0.12, 0.35);
    bell(c, o, t + 0.9, 98, 0.35, 2.4); bell(c, o, t + 0.92, 146.83, 0.16, 2);
    noise(c, o, t + 0.95, { level: 0.08, decay: 0.7, filter: 'highpass', freq: 6000 }); // shards
    return 3.1;
  },
  mercy: (c, o, t) => { arp(c, o, t + 0.6, [659.25, 830.61, 987.77, 1318.5], 0.24, 0.1, 1.8); swell(c, o, t + 1.9, 329.63, 0.07, 1.8, 'sine'); return 3.7; },
  victory: (c, o, t) => { arp(c, o, t, [659.25, 830.61, 987.77, 1318.5], 0.1, 0.17, 1.3); zap(c, o, t + 0.3, 800, 2600, 0.03, 0.4); return 1.6; },
  timeout: (c, o, t) => { [0, 0.13, 0.26].forEach(d => bell(c, o, t + d, 1975.5, 0.08, 0.08)); zap(c, o, t + 0.42, 1800, 120, 0.1, 0.5); return 1; },
};

/** Peshmerga: battlefield. Shots only where they fit (the execution); drums and horns elsewhere. */
const PESHMERGA: Partial<typeof STANDARD> = {
  check: (c, o, t) => { noise(c, o, t, { level: 0.14, decay: 0.08, freq: 1800, q: 0.8 }); bell(c, o, t + 0.04, 659.25, 0.13, 0.5); return 0.6; },
  capture_rook: (c, o, t) => { thud(c, o, t, 0.5); noise(c, o, t + 0.02, { level: 0.12, decay: 0.5, filter: 'lowpass', freq: 500, sweep: 90 }); return 0.65; },
  capture_queen: (c, o, t) => { thud(c, o, t, 0.35); swell(c, o, t + 0.05, 293.66, 0.07, 0.8); noise(c, o, t + 0.05, { level: 0.06, decay: 0.6, filter: 'bandpass', freq: 1200, sweep: 300 }); return 0.85; },
  execution: (c, o, t) => {
    // drum roll, then the shot at the impact (0.85 s)
    [0, 0.12, 0.24, 0.36, 0.46, 0.55, 0.63, 0.7].forEach((d, i) => noise(c, o, t + d, { level: 0.06 + i * 0.012, decay: 0.07, freq: 220, q: 1.5, filter: 'bandpass' }));
    shot(c, o, t + 0.85, 0.55);
    swell(c, o, t + 1.5, 110, 0.08, 1.6, 'sawtooth');
    return 3.1;
  },
  mercy: (c, o, t) => { swell(c, o, t + 0.5, 220, 0.11, 2.2); swell(c, o, t + 0.5, 329.63, 0.06, 2.2); bell(c, o, t + 1.9, 659.25, 0.12, 1.6); return 3.8; },
  timeout: (c, o, t) => { [0, 0.16, 0.32].forEach(d => noise(c, o, t + d, { level: 0.18, decay: 0.08, freq: 180, q: 2 })); swell(c, o, t + 0.5, 146.83, 0.09, 0.9, 'sawtooth'); return 1.2; },
  victory: (c, o, t) => { [261.63, 329.63, 392].forEach(f => swell(c, o, t, f, 0.06, 1.6, 'sawtooth')); noise(c, o, t, { level: 0.12, decay: 0.1, freq: 200, q: 2 }); return 1.7; },
  defeat: (c, o, t) => { swell(c, o, t, 196, 0.07, 1.6, 'sawtooth'); swell(c, o, t + 0.5, 174.61, 0.06, 1.6, 'sawtooth'); return 2.1; },
  resignation: (c, o, t) => { swell(c, o, t, 220, 0.07, 1.3); bell(c, o, t + 0.4, 329.63, 0.08, 1.2); return 1.7; },
};

/** Classic: wood and soft bells only, quieter. */
const CLASSIC: Partial<typeof STANDARD> = {
  check: (c, o, t) => { bell(c, o, t, 880, 0.1, 0.4); return 0.45; },
  capture_queen: (c, o, t) => { wood(c, o, t, 420, 0.4, 0.14); return 0.2; },
  capture_rook: (c, o, t) => { wood(c, o, t, 240, 0.45, 0.16); return 0.2; },
  capture_bishop: (c, o, t) => { wood(c, o, t, 480, 0.4); return 0.15; },
  capture_knight: (c, o, t) => { wood(c, o, t, 380, 0.4); return 0.15; },
  promotion: (c, o, t) => { bell(c, o, t, 783.99, 0.12, 0.6); bell(c, o, t + 0.1, 1046.5, 0.1, 0.7); return 0.8; },
  checkmate: (c, o, t) => { bell(c, o, t, 261.63, 0.18, 1.4); return 1.4; },
  execution: (c, o, t) => { wood(c, o, t + 0.85, 220, 0.4, 0.2); wood(c, o, t + 1.05, 170, 0.35, 0.25); bell(c, o, t + 1.2, 196, 0.12, 1.4); return 2.6; },
  mercy: (c, o, t) => { bell(c, o, t + 0.8, 523.25, 0.1, 1.4); bell(c, o, t + 1.2, 659.25, 0.09, 1.6); return 2.8; },
  victory: (c, o, t) => { arp(c, o, t, [523.25, 659.25, 783.99], 0.12, 0.13, 0.9); return 1.2; },
  defeat: (c, o, t) => { arp(c, o, t, [392, 329.63], 0.25, 0.11, 1); return 1.3; },
  timeout: (c, o, t) => { [0, 0.15].forEach(d => wood(c, o, t + d, 1100, 0.2, 0.05)); bell(c, o, t + 0.35, 220, 0.12, 0.8); return 1.1; },
};

const PACKS: Record<SoundPackId, Partial<typeof STANDARD>> = { standard: {}, obsidian: OBSIDIAN, peshmerga: PESHMERGA, classic: CLASSIC };
const PACK_GAIN: Record<SoundPackId, number> = { standard: 1, obsidian: 1, peshmerga: 1, classic: 0.7 };

export interface PlayOptions { delayMs?: number; piece?: string; color?: string }

/**
 * Recorded sound effects (ElevenLabs-generated, in public/sounds/elevenlabs). They replace the
 * synthesized recipe for the standard pack only; the other packs keep their own sounds.
 */
const SAMPLE_URLS: Partial<Record<FxSoundId, string>> = {
  check: '/sounds/elevenlabs/check.mp3',
  checkmate: '/sounds/elevenlabs/checkmate.mp3',
  victory: '/sounds/elevenlabs/victory.mp3',
  defeat: '/sounds/elevenlabs/defeat.mp3',
  promotion: '/sounds/elevenlabs/promotion.mp3',
};

interface SampleCache { buffers: Map<FxSoundId, AudioBuffer>; pending: Set<FxSoundId>; failed: Set<FxSoundId> }
const sampleCaches = new WeakMap<AudioContext, SampleCache>();

function sampleCacheOf(ctx: AudioContext): SampleCache {
  let cache = sampleCaches.get(ctx);
  if (!cache) {
    cache = { buffers: new Map(), pending: new Set(), failed: new Set() };
    sampleCaches.set(ctx, cache);
  }
  return cache;
}

/** Starts loading a sample in the background. Returns the decoded buffer once it is ready, else null. */
function sampleFor(ctx: AudioContext, id: FxSoundId): AudioBuffer | null {
  const url = SAMPLE_URLS[id];
  if (!url || typeof fetch !== 'function') return null;
  const cache = sampleCacheOf(ctx);
  const ready = cache.buffers.get(id);
  if (ready) return ready;
  if (cache.pending.has(id) || cache.failed.has(id)) return null;
  cache.pending.add(id);
  fetch(url)
    .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.arrayBuffer(); })
    .then(data => ctx.decodeAudioData(data))
    .then(buffer => { cache.buffers.set(id, buffer); })
    .catch(() => { cache.failed.add(id); }) // keep the synthesized sound for this session
    .finally(() => { cache.pending.delete(id); });
  return null;
}

function preloadSamples(ctx: AudioContext) {
  (Object.keys(SAMPLE_URLS) as FxSoundId[]).forEach(id => sampleFor(ctx, id));
}

export class ChessSoundManager {
  private pack: SoundPackId = 'standard';
  private eventVolume: Partial<Record<FxSoundId, number>> = {};
  private muted = false;
  private master = 1;
  private bus: { ctx: AudioContext; input: GainNode } | null = null;
  private current: Voice | null = null;
  private lastPlayed = new Map<FxSoundId, number>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  /** For tests and diagnostics: the sounds that actually started. */
  readonly log: { id: FxSoundId; at: number; pack: SoundPackId }[] = [];

  setPack(pack: SoundPackId) { this.pack = pack; }
  setMuted(muted: boolean) { this.muted = muted; if (muted) this.stopAll(); }
  /** Multiplies the app's volume; 1 by default. */
  setMasterVolume(v: number) { this.master = Math.max(0, Math.min(1, v)); }
  setEventVolume(id: FxSoundId, v: number) { this.eventVolume[id] = Math.max(0, Math.min(1, v)); }
  setEventVolumes(map: Partial<Record<FxSoundId, number>> | undefined) { this.eventVolume = { ...(map ?? {}) }; }
  levelOf(id: FxSoundId) { return this.eventVolume[id] ?? DEFAULT_LEVEL[id]; }

  /** Cancels sounds that were scheduled but not started, and fades out the one playing. */
  stopAll() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.fadeOutCurrent();
  }

  /**
   * Plays an event sound. Returns false when it was dropped: muted, a duplicate within 150 ms,
   * or a higher-priority sound is still playing.
   */
  play(id: FxSoundId, opts: PlayOptions = {}): boolean {
    if (opts.delayMs && opts.delayMs > 0) {
      const timer = setTimeout(() => { this.timers.delete(timer); this.play(id, { ...opts, delayMs: 0 }); }, opts.delayMs);
      this.timers.add(timer);
      return true;
    }
    if (this.muted || !soundManager.isEnabled()) return false;
    const now = Date.now();
    const last = this.lastPlayed.get(id);
    if (last !== undefined && now - last < 150) return false;
    const priority = SOUND_PRIORITY[id];
    const cur = this.current;
    const audioNow = this.bus?.ctx.currentTime ?? 0;
    if (cur && cur.endsAt > audioNow && cur.priority > priority) return false;
    this.lastPlayed.set(id, now);

    // Quiet moves keep the app's own move sound (including the One Piece theme's).
    if (id === 'move') {
      this.fadeOutCurrent();
      soundManager.playMove(opts.piece, opts.color);
      this.log.push({ id, at: now, pack: this.pack });
      return true;
    }
    const audio = soundManager.getAudio();
    if (!audio) return false;
    if (audio.theme === 'one-piece' && id.startsWith('capture_')) {
      this.fadeOutCurrent();
      soundManager.playCapture(opts.piece, opts.color);
      this.log.push({ id, at: now, pack: this.pack });
      return true;
    }
    const ctx = audio.ctx;
    if (!this.bus || this.bus.ctx !== ctx) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);
      const input = ctx.createGain();
      input.connect(comp);
      this.bus = { ctx, input };
      preloadSamples(ctx);
    }
    this.fadeOutCurrent();
    const gain = ctx.createGain();
    gain.gain.value = audio.volume * this.master * this.levelOf(id) * PACK_GAIN[this.pack];
    gain.connect(this.bus.input);

    const sample = this.pack === 'standard' ? sampleFor(ctx, id) : null;
    if (sample) {
      const src = ctx.createBufferSource();
      src.buffer = sample;
      src.connect(gain);
      src.start(ctx.currentTime + 0.005);
      this.current = { gain, id, priority, endsAt: ctx.currentTime + sample.duration };
      this.log.push({ id, at: now, pack: this.pack });
      if (this.log.length > 200) this.log.splice(0, this.log.length - 200);
      return true;
    }

    const recipe = PACKS[this.pack][id as Exclude<FxSoundId, 'move'>] ?? STANDARD[id as Exclude<FxSoundId, 'move'>];
    let length = 0.5;
    try {
      length = recipe(ctx, gain, ctx.currentTime + 0.005);
    } catch {
      return false;
    }
    this.current = { gain, id, priority, endsAt: ctx.currentTime + length };
    this.log.push({ id, at: now, pack: this.pack });
    if (this.log.length > 200) this.log.splice(0, this.log.length - 200);
    return true;
  }

  /** Plays a sound once the current one has finished (the victory sting after an execution). */
  playAfterCurrent(id: FxSoundId, minDelayMs = 0) {
    const cur = this.current;
    const remaining = cur && this.bus ? Math.max(0, (cur.endsAt - this.bus.ctx.currentTime) * 1000) : 0;
    return this.play(id, { delayMs: Math.max(minDelayMs, remaining + 120) });
  }

  private fadeOutCurrent() {
    const cur = this.current;
    if (!cur || !this.bus) return;
    const t = this.bus.ctx.currentTime;
    try {
      cur.gain.gain.cancelScheduledValues(t);
      cur.gain.gain.setValueAtTime(cur.gain.gain.value, t);
      cur.gain.gain.linearRampToValueAtTime(0.0001, t + 0.06);
      setTimeout(() => { try { cur.gain.disconnect(); } catch { /* already gone */ } }, 120);
    } catch {
      // the context may be closed
    }
    this.current = null;
  }
}

export const chessSound = new ChessSoundManager();
