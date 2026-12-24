import { useSyncExternalStore } from 'react';
import { resolveLevel, type QualityLevel } from '../../components/spatial/quality';
import { soundManager } from '../../utils/audio';
import { WORLDS, type WorldId } from './worlds';

/** How this device shows the board. Kept on the device: a phone and a monitor differ. */
export interface BoardView { mode: '3d' | '2d'; world: WorldId; quality: 'auto' | QualityLevel; sound: boolean }
const KEY = 'cheskys_next_board';
let now: BoardView | null = null;
const heard = new Set<() => void>();

const hints = () => ({ coarsePointer: matchMedia('(pointer: coarse)').matches, deviceMemory: (navigator as { deviceMemory?: number }).deviceMemory, cores: navigator.hardwareConcurrency });
export const levelFor = (v: BoardView): QualityLevel => resolveLevel(v.quality, hints());

/** Real graphics hardware on a device with power to spare. Others start with the flat board; 3D is one press away. */
function suits3d(): boolean {
  try {
    if (resolveLevel('auto', hints()) === 'low') return false;
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    // Some browsers draw with the processor and do not say so, except in the renderer's name.
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch { return false; }
}

function read(): BoardView {
  if (now) return now;
  let saved: Partial<BoardView> = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* storage blocked or broken: start fresh */ }
  now = {
    mode: saved.mode === '3d' || saved.mode === '2d' ? saved.mode : suits3d() ? '3d' : '2d',
    world: WORLDS.some(w => w.id === saved.world) ? saved.world! : 'arena',
    quality: saved.quality && ['low', 'medium', 'high'].includes(saved.quality) ? saved.quality : 'auto',
    sound: saved.sound !== false,
  };
  soundManager.setEnabled(now.sound);
  return now;
}
/** `keep` false is for this visit only, such as when the graphics stopped. */
export function setBoardView(change: Partial<BoardView>, keep = true) {
  now = { ...read(), ...change };
  soundManager.setEnabled(now.sound);
  if (keep) try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* kept for this visit */ }
  heard.forEach(f => f());
}
export const useBoardView = (): BoardView => useSyncExternalStore(f => { heard.add(f); return () => heard.delete(f); }, read);
