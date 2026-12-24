// Run with: npx tsx src/components/spatial/kurdishFigures.test.ts
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { decodeFigure, FIGURE_TYPES, FigureDetail, figureUrl, mountFigure } from './kurdishFigures';
import { defaultRoom } from './worldRooms';
import { pieceShapeFor, pieceTrim, pieceYaw } from './pieceLooks';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); } };

const read = (type: string, detail: FigureDetail) => {
  const b = readFileSync(new URL(`../../../public${figureUrl(type, detail)}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

const heights: Record<string, number> = {};
const weight = { full: 0, light: 0 };
for (const type of FIGURE_TYPES) {
  for (const detail of ['full', 'light'] as const) {
    const file = read(type, detail);
    const figure = decodeFigure(file);
    const g = mountFigure(figure);
    const name = `${type} (${detail})`;
    const { position, normal, carve } = g.attributes;
    const index = g.index!;
    weight[detail] += file.byteLength;
    check(`${name}: every point is a real number`, [position, normal, carve].every(a => (a.array as Float32Array).every(Number.isFinite)));
    let inRange = true;
    for (let i = 0; i < index.count; i++) if (index.getX(i) >= position.count) inRange = false;
    check(`${name}: every triangle uses points that exist`, inRange && index.count % 3 === 0);
    g.computeBoundingBox();
    const box = g.boundingBox!;
    if (detail === 'full') heights[type] = box.max.y;
    check(`${name}: stands on the board`, Math.abs(box.min.y) < 0.01);
    // the figures are turned 30 degrees, so what counts is how far they reach from the centre
    let reach = 0;
    for (let i = 0; i < position.count; i++) reach = Math.max(reach, Math.hypot(position.getX(i), position.getZ(i)));
    check(`${name}: keeps to its square (reaches ${reach.toFixed(2)})`, reach < 0.56);
    const gild = Array.from({ length: carve.count }, (_, i) => carve.getY(i));
    check(`${name}: has both wood and gold`, gild.some(v => v > 0.9) && gild.some(v => v < 0.1));
    // surfaces must face outward, or a figure would look hollow
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    let agree = 0;
    const tris = figure.index!.count / 3;
    for (let i = 0; i < tris; i++) {
      const [x, y, z] = [0, 1, 2].map(k => figure.index!.getX(i * 3 + k));
      a.fromBufferAttribute(position, x); b.fromBufferAttribute(position, y); c.fromBufferAttribute(position, z);
      if (b.sub(a).cross(c.sub(a)).dot(n.fromBufferAttribute(normal, x)) > 0) agree++;
    }
    check(`${name}: faces outward`, agree / tris > 0.9);
    check(`${name}: light enough (${tris} triangles)`, tris <= (detail === 'full' ? 27000 : 8000));
  }
}
check(`the light set stays under 450 KB (${Math.round(weight.light / 1024)} KB)`, weight.light < 450 * 1024);
check(`the full set stays under 1.6 MB (${Math.round(weight.full / 1024)} KB)`, weight.full < 1.6 * 1024 * 1024);
check('the king is the tallest figure', Object.entries(heights).every(([t, h]) => t === 'k' || h < heights.k));
check('the queen stands above the bishop and the pawn', heights.q > heights.b && heights.q > heights.p);
check('the pawn is the shortest figure apart from the tower', (['k', 'q', 'b', 'n'] as const).every(t => heights.p < heights[t]));
let refused = false;
try { decodeFigure(new TextEncoder().encode('<!doctype html><html><body>not found</body></html>').buffer as ArrayBuffer); } catch { refused = true; }
check('a page served in place of a figure is refused', refused);

check('only the Kurdish style uses the figures', pieceShapeFor('kurdish') === 'kurdish' && pieceShapeFor('classic') === 'staunton' && pieceShapeFor(undefined) === 'staunton');
check('the Kurdish set starts on the terrace, every other set in the arena', defaultRoom('kurdish') === 'terrace' && defaultRoom('classic') === 'arena' && defaultRoom(undefined) === 'arena');
check('Staunton trim contrasts with each side', pieceTrim('w').accent !== pieceTrim('b').accent);
// Figures are modelled facing +z; each side must face the other side of the board (white toward -z).
const facing = (yaw: number) => new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
check('white figures face black', facing(pieceYaw('kurdish', 'k', 'w')).z < -0.5);
check('black figures face white', facing(pieceYaw('kurdish', 'k', 'b')).z > 0.5);
check('Staunton knights keep their three-quarter turn', pieceYaw('staunton', 'n', 'w') === Math.PI / 4 && pieceYaw('staunton', 'k', 'w') === 0);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
