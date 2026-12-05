/**
 * Camera views for the 3D board. Every pose is clamped to the same limits the orbit controls
 * enforce, so a preset can never place the camera inside the board or too far to see it.
 */
export type CameraView = 'player' | 'opponent' | 'top' | 'side' | 'close';
export const CAMERA_VIEWS: CameraView[] = ['player', 'opponent', 'top', 'side', 'close'];

export interface CameraBase { y: number; z: number; targetY: number }
export interface Pose { position: [number, number, number]; target: [number, number, number] }

export const LIMITS = { minDistance: 10, maxDistance: 21, minPolar: 0.25, maxPolar: 1.25 };

type Vec = [number, number, number];

/** Pulls a camera position into the distance and polar-angle limits around the target. */
export function clampPose(position: Vec, target: Vec, limits = LIMITS): Vec {
  const dx = position[0] - target[0], dy = position[1] - target[1], dz = position[2] - target[2];
  let r = Math.hypot(dx, dy, dz) || 1;
  let polar = Math.acos(Math.max(-1, Math.min(1, dy / r)));
  const azimuth = Math.atan2(dx, dz);
  r = Math.max(limits.minDistance, Math.min(limits.maxDistance, r));
  polar = Math.max(limits.minPolar, Math.min(limits.maxPolar, polar));
  return [
    target[0] + r * Math.sin(polar) * Math.sin(azimuth),
    target[1] + r * Math.cos(polar),
    target[2] + r * Math.sin(polar) * Math.cos(azimuth),
  ];
}

/**
 * `base` is the room's own default camera (so every room keeps its composition). `flipped` means
 * the player sits on the black side. The default view is exactly the base, unchanged.
 */
export function presetPose(view: CameraView, base: CameraBase, flipped: boolean): Pose {
  const s = flipped ? -1 : 1;
  const target: Vec = [0, base.targetY, 0];
  let position: Vec;
  switch (view) {
    case 'opponent': position = [0, base.y, -s * base.z]; break;
    case 'top': position = [0, base.y * 1.9, s * base.z * 0.3]; break;
    case 'side': position = [s * base.z * 0.95, base.y * 0.72, s * base.z * 0.18]; break;
    case 'close': position = [0, base.targetY + (base.y - base.targetY) * 0.62, s * base.z * 0.62]; break;
    default: position = [0, base.y, s * base.z];
  }
  return { position: view === 'player' ? position : clampPose(position, target), target };
}
