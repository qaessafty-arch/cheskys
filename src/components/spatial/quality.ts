/**
 * Render quality for the 3D board. "Auto" starts from what the device looks like and only ever
 * steps down, when frames are measurably slow while the scene is being redrawn, so it cannot flap.
 */
export type QualityLevel = 'low' | 'medium' | 'high';
export type QualitySetting = 'auto' | QualityLevel;
export const QUALITY_LEVELS: QualityLevel[] = ['low', 'medium', 'high'];

export interface QualityProfile {
  /** Cap on devicePixelRatio. */
  dprCap: number;
  /** Shadow map edge in pixels, 0 turns real-time shadows off. */
  shadowMap: number;
  /** The soft contact shadow under each piece (one instanced draw). */
  contactShadows: boolean;
}

export const PROFILES: Record<QualityLevel, QualityProfile> = {
  low: { dprCap: 1, shadowMap: 0, contactShadows: true },
  medium: { dprCap: 1.5, shadowMap: 1024, contactShadows: true },
  high: { dprCap: 2, shadowMap: 2048, contactShadows: true },
};

export interface DeviceHints { coarsePointer: boolean; deviceMemory?: number; cores?: number }

export function initialLevel(h: DeviceHints): QualityLevel {
  if ((h.deviceMemory !== undefined && h.deviceMemory <= 2) || (h.cores !== undefined && h.cores <= 2)) return 'low';
  if (h.coarsePointer || (h.deviceMemory !== undefined && h.deviceMemory <= 4) || (h.cores !== undefined && h.cores <= 4)) return 'medium';
  return 'high';
}

export function resolveLevel(setting: QualitySetting, hints: DeviceHints): QualityLevel {
  return setting === 'auto' ? initialLevel(hints) : setting;
}

/** Watches frame times and says when to drop a level. Idle gaps (nothing redrawn) are ignored. */
export class AdaptiveQuality {
  private samples: number[] = [];
  constructor(public level: QualityLevel, private opts = { window: 45, slowMs: 34, idleMs: 250 }) {}

  /** Returns the new level when it should drop, otherwise null. */
  push(frameMs: number): QualityLevel | null {
    if (frameMs > this.opts.idleMs || this.level === 'low') return null;
    this.samples.push(frameMs);
    if (this.samples.length < this.opts.window) return null;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    this.samples = [];
    if (median <= this.opts.slowMs) return null;
    this.level = this.level === 'high' ? 'medium' : 'low';
    return this.level;
  }
}
