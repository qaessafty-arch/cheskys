// Run with: npx tsx src/components/spatial/spatial.test.ts
import { CAMERA_VIEWS, LIMITS, clampPose, presetPose } from './cameraPresets';
import { AdaptiveQuality, initialLevel, resolveLevel, PROFILES } from './quality';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); } };

const bases = [{ y: 8.6, z: 16.2, targetY: 1.8 }, { y: 6.5, z: 15, targetY: 1.2 }, { y: 11, z: 14, targetY: 2.4 }];
for (const base of bases) for (const flipped of [false, true]) for (const v of CAMERA_VIEWS) {
  const p = presetPose(v, base, flipped);
  const d = [p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2]];
  const r = Math.hypot(...d), polar = Math.acos(d[1] / r);
  const ok = r >= LIMITS.minDistance - 1e-6 && r <= LIMITS.maxDistance + 1e-6 && polar >= LIMITS.minPolar - 1e-6 && polar <= LIMITS.maxPolar + 1e-6 && p.position[1] > 0.5;
  check(`${v} view (base y${base.y}${flipped ? ', flipped' : ''}) stays inside the control limits and above the board`, ok);
}
const def = presetPose('player', bases[0], false);
check('the default view is exactly the room camera, untouched', def.position[1] === 8.6 && def.position[2] === 16.2 && def.target[1] === 1.8);
check('flipping puts the player camera on the other side', presetPose('player', bases[0], true).position[2] === -16.2);
check('the opponent view looks from the far side', presetPose('opponent', bases[0], false).position[2] < 0);
const lowIn = clampPose([0, 0.2, 1], [0, 1.8, 0]);
check('a camera inside the board is pushed out and up', lowIn[1] > 1.8 && Math.hypot(lowIn[0], lowIn[1] - 1.8, lowIn[2]) >= LIMITS.minDistance - 1e-6);

check('a phone starts at medium', initialLevel({ coarsePointer: true, cores: 8 }) === 'medium');
check('a weak device starts at low', initialLevel({ coarsePointer: true, deviceMemory: 2 }) === 'low');
check('a desktop starts at high', initialLevel({ coarsePointer: false, cores: 12, deviceMemory: 8 }) === 'high');
check('an explicit setting beats the guess', resolveLevel('low', { coarsePointer: false }) === 'low' && resolveLevel('auto', { coarsePointer: false }) === 'high');
check('low quality still keeps contact shadows but no shadow map', PROFILES.low.shadowMap === 0 && PROFILES.low.contactShadows);
const aq = new AdaptiveQuality('high');
let dropped: string | null = null;
for (let i = 0; i < 45; i++) dropped = aq.push(60) ?? dropped;
check('sustained slow frames drop one level', dropped === 'medium');
const fast = new AdaptiveQuality('high'); let d2: string | null = null;
for (let i = 0; i < 200; i++) d2 = fast.push(16) ?? d2;
check('fast frames never drop', d2 === null);
const idle = new AdaptiveQuality('high'); let d3: string | null = null;
for (let i = 0; i < 200; i++) d3 = idle.push(900) ?? d3;
check('idle gaps (nothing redrawn) are not mistaken for slowness', d3 === null);
const floor = new AdaptiveQuality('low'); let d4: string | null = null;
for (let i = 0; i < 100; i++) d4 = floor.push(80) ?? d4;
check('low is the floor', d4 === null);
console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
