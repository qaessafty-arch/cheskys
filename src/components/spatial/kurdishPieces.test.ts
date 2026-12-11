// Run with: npx tsx src/components/spatial/kurdishPieces.test.ts
import * as THREE from 'three';
import { kurdishParts } from './kurdishPieces';
import { pieceShapeFor, pieceTrim, pieceYaw } from './pieceLooks';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); } };

const heights: Record<string, number> = {};
for (const type of ['k', 'q', 'b', 'n', 'r', 'p']) {
  const parts = kurdishParts(type);
  const box = new THREE.Box3();
  let finite = true;
  let verts = 0;
  for (const { geo } of parts) {
    const pos = geo.attributes.position;
    verts += pos.count;
    for (let i = 0; i < pos.count; i++) if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) finite = false;
    geo.computeBoundingBox();
    box.union(geo.boundingBox!);
  }
  heights[type] = box.max.y;
  check(`${type}: has body, gilded trim and the dark underside`, ['body', 'accent', 'felt'].every(s => parts.some(p => p.slot === s)));
  check(`${type}: every vertex is a real number`, finite);
  check(`${type}: stands on the board (bottom at 0)`, Math.abs(box.min.y) < 0.02);
  check(`${type}: fits its square (within 0.5 of the centre)`, box.max.x <= 0.5 && box.min.x >= -0.5 && box.max.z <= 0.5 && box.min.z >= -0.5);
  check(`${type}: light enough for phones (${verts} vertices)`, verts < 60000);
}
check('the king is the tallest figure', Object.entries(heights).every(([t, h]) => t === 'k' || h <= heights.k));
check('the queen stands above the bishop and the pawn', heights.q > heights.b && heights.q > heights.p);
check('the pawn is the shortest figure apart from the tower', heights.p < heights.k && heights.p < heights.q && heights.p < heights.b && heights.p < heights.n);
check('unknown types build nothing', kurdishParts('x').length === 0);

check('only the Kurdish style uses the figures', pieceShapeFor('kurdish') === 'kurdish' && pieceShapeFor('classic') === 'staunton' && pieceShapeFor(undefined) === 'staunton');
check('the figures are gilded on both sides', pieceTrim('kurdish', 'w').accent === pieceTrim('kurdish', 'b').accent);
check('Staunton trim still contrasts with each side', pieceTrim('staunton', 'w').accent !== pieceTrim('staunton', 'b').accent);
// Figures are modelled facing +z; each side must face the other side of the board (white toward -z).
const facing = (yaw: number) => new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
check('white figures face black', facing(pieceYaw('kurdish', 'k', 'w')).z < -0.5);
check('black figures face white', facing(pieceYaw('kurdish', 'k', 'b')).z > 0.5);
check('Staunton knights keep their three-quarter turn', pieceYaw('staunton', 'n', 'w') === Math.PI / 4 && pieceYaw('staunton', 'k', 'w') === 0);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
