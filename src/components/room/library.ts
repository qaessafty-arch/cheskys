/**
 * The library: wood-plank floor with a round rug, panelled walls, an arched
 * window between two columns, instanced bookshelves, rounded armchairs, a
 * globe and warm floor lamps. A walnut pedestal table holds the board.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { turned } from '../spatialPieces';
import { plasterTexture, woodTexture, seeded } from '../spatialTextures';
import { FLOOR_Y, Room, RoomMood, archShape, columnGeometry, makeKit, pedestalTable } from './kit';

const HALF = 22;
const HEIGHT = 15;

const PALETTES = {
  night: {
    wall: '#3a312a', panel: '#3a2c20', floor: '#5a3d28', wood: '#3a2819', table: '#6a4426', chair: '#1f6f6a', rug: '#4a1c22',
    glass: '#1d3557', glow: 0.7, lamp: '#ffb066', lampIntensity: 26, stone: '#8a8378', fog: '#0b0d12',
    books: ['#6b2d2a', '#2f4a3a', '#2a3a5c', '#7a5a2a', '#4a2f4f', '#8a7a5a', '#3d3d3d', '#5c3a1e'],
  },
  day: {
    wall: '#eadfce', panel: '#b08c62', floor: '#a47e58', wood: '#7a5638', table: '#8a5a32', chair: '#2a9d8f', rug: '#8c3a34',
    glass: '#fff4d9', glow: 1.4, lamp: '#fff1d6', lampIntensity: 8, stone: '#d8d0c0', fog: '#dfe6ee',
    books: ['#9c3d36', '#3f6b52', '#36507f', '#b38a3e', '#6a4572', '#c2b28f', '#5a5a5a', '#8a5a2e'],
  },
};

export function buildLibrary(mood: RoomMood): Room {
  const p = PALETTES[mood];
  const k = makeKit();
  const night = mood === 'night';

  // Floor: planks, with a round rug and gold bands under the table
  const floorTex = k.tex(woodTexture(p.floor, { planks: 8, repeat: [5, 5], seed: 21 }));
  const floor = k.add(new THREE.PlaneGeometry(HALF * 2, HALF * 2), k.std(p.floor, { map: floorTex, roughness: 0.55 }), 0, FLOOR_Y, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const rugMat = k.std(p.rug, { roughness: 1 });
  const goldMat = k.std('#c9a14a', { roughness: 0.5, metalness: 0.4 });
  const rug = k.add(new THREE.CircleGeometry(11, 96), rugMat, 0, FLOOR_Y + 0.012, 0);
  rug.rotation.x = -Math.PI / 2;
  for (const [a, b] of [[8.6, 8.85], [10.2, 10.4]] as const) {
    const band = k.add(new THREE.RingGeometry(a, b, 96), goldMat, 0, FLOOR_Y + 0.02, 0);
    band.rotation.x = -Math.PI / 2;
  }

  // Walls, ceiling, wainscot, rails
  const wallTex = k.tex(plasterTexture(p.wall, { repeat: [6, 2], seed: 9 }));
  const wallMat = k.std(p.wall, { map: wallTex, roughness: 0.95 });
  const panelMat = k.std(p.panel, { roughness: 0.7 });
  const woodMat = k.std(p.wood, { roughness: 0.65 });
  const wallGeo = k.geo(new THREE.PlaneGeometry(HALF * 2, HEIGHT));
  const sides: [number, number, number][] = [[0, -HALF, 0], [0, HALF, Math.PI], [-HALF, 0, Math.PI / 2], [HALF, 0, -Math.PI / 2]];
  for (const [x, z, rot] of sides) {
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(x, FLOOR_Y + HEIGHT / 2, z);
    wall.rotation.y = rot;
    k.group.add(wall);
    const wx = x === 0 ? 0 : x - Math.sign(x) * 0.1;
    const wz = z === 0 ? 0 : z - Math.sign(z) * 0.1;
    const along = x === 0;
    k.box(along ? HALF * 2 : 0.2, 2.5, along ? 0.2 : HALF * 2, panelMat, wx, FLOOR_Y + 1.25, wz);
    k.box(along ? HALF * 2 : 0.36, 0.22, along ? 0.36 : HALF * 2, woodMat, wx, FLOOR_Y + 2.55, wz); // chair rail
    k.box(along ? HALF * 2 : 0.3, 0.4, along ? 0.3 : HALF * 2, woodMat, wx, FLOOR_Y + 0.2, wz); // skirting
    k.box(along ? HALF * 2 : 0.7, 0.5, along ? 0.7 : HALF * 2, woodMat, wx, FLOOR_Y + HEIGHT - 0.25, wz); // crown moulding
  }
  const ceiling = k.add(new THREE.PlaneGeometry(HALF * 2, HALF * 2), k.std(p.wall, { roughness: 1 }), 0, FLOOR_Y + HEIGHT, 0);
  ceiling.rotation.x = Math.PI / 2;
  const beams: THREE.Object3D[] = [];
  for (let x = -16; x <= 16; x += 8) beams.push(k.box(0.7, 0.6, HALF * 2, woodMat, x, FLOOR_Y + HEIGHT - 0.3, 0)); // beams

  // Arched window with a glowing sky, framed in stone between two columns
  const ww = 9;
  const wh = 11.5;
  const wy = FLOOR_Y + 2.8;
  const wz = -HALF + 0.06;
  const glass = k.add(new THREE.ShapeGeometry(archShape(ww, wh), 32), k.basic(new THREE.Color(p.glass).multiplyScalar(p.glow)), 0, wy, wz);
  glass.renderOrder = 0;
  const stoneMat = k.std(p.stone, { roughness: 0.8 });
  const framePath = archShape(ww + 1, wh + 0.5);
  const hole = archShape(ww, wh);
  framePath.holes.push(new THREE.Path(hole.getPoints(32)));
  const frame = k.add(new THREE.ExtrudeGeometry(framePath, { depth: 0.35, bevelEnabled: false, curveSegments: 32 }), stoneMat, 0, wy - 0.1, wz + 0.02);
  frame.castShadow = false;
  const bar = k.std(night ? '#2b2018' : '#f4efe6', { roughness: 0.6 });
  for (let i = 1; i <= 3; i++) k.box(0.14, wh - ww / 2, 0.16, bar, -ww / 2 + (i * ww) / 4, wy + (wh - ww / 2) / 2, wz + 0.15);
  for (let j = 1; j <= 4; j++) k.box(ww, 0.12, 0.16, bar, 0, wy + (j * (wh - ww / 2)) / 5, wz + 0.15);
  for (let a = 1; a < 6; a++) { // fan of bars in the arch
    const ang = (a * Math.PI) / 6;
    const spoke = k.box(0.1, ww / 2, 0.14, bar, Math.cos(ang) * ww / 4, wy + wh - ww / 2 + Math.sin(ang) * ww / 4, wz + 0.15);
    spoke.rotation.z = ang - Math.PI / 2;
  }
  k.box(ww + 2, 0.4, 0.9, stoneMat, 0, wy - 0.2, wz + 0.4); // sill
  const colGeo = k.geo(columnGeometry(11.5, 0.55));
  for (const sx of [-1, 1]) k.add(colGeo.clone(), stoneMat, sx * (ww / 2 + 2.4), FLOOR_Y, -HALF + 1.4);

  // Bookshelves; every book is one instance of one box
  const rand = seeded(2026);
  const bookMat = k.std('#ffffff', { roughness: 0.8 });
  const books: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const shelfUnit = (cx: number, cz: number, width: number, rotY: number) => {
    const unit = new THREE.Group();
    unit.position.set(cx, FLOOR_Y, cz);
    unit.rotation.y = rotY;
    k.group.add(unit);
    const levels = 6;
    const unitH = 11;
    const depth = 1.2;
    for (const sx of [-width / 2, width / 2]) k.box(0.2, unitH, depth, woodMat, sx, unitH / 2, 0, 0, unit);
    k.box(width, unitH, 0.1, panelMat, 0, unitH / 2, -depth / 2, 0, unit);
    k.box(width + 0.5, 0.35, depth + 0.3, woodMat, 0, unitH + 0.1, 0, 0, unit); // cornice
    for (let l = 0; l <= levels; l++) {
      const y = 0.3 + (l * (unitH - 0.6)) / levels;
      k.box(width, 0.16, depth, woodMat, 0, y, 0, 0, unit);
      if (l === levels) continue;
      let x = -width / 2 + 0.2;
      while (x < width / 2 - 0.4) {
        const t = 0.14 + rand() * 0.18;
        const h = 1.05 + rand() * 0.45;
        if (rand() < 0.06) { x += 0.4; continue; }
        const lean = rand() < 0.05 ? (rand() - 0.5) * 0.4 : 0;
        const local = new THREE.Matrix4()
          .makeTranslation(x + t / 2, y + 0.08 + h / 2, -0.05 + rand() * 0.1)
          .multiply(new THREE.Matrix4().makeRotationZ(lean))
          .multiply(new THREE.Matrix4().makeScale(t, h, 0.8));
        unit.updateMatrixWorld(true);
        books.push({ m: new THREE.Matrix4().multiplyMatrices(unit.matrixWorld, local), c: new THREE.Color(p.books[Math.floor(rand() * p.books.length)]).multiplyScalar(0.75 + rand() * 0.4) });
        x += t + 0.01;
      }
    }
  };
  shelfUnit(-12.5, -HALF + 0.7, 7, 0);
  shelfUnit(12.5, -HALF + 0.7, 7, 0);
  shelfUnit(-12.5, HALF - 0.7, 7, Math.PI);
  shelfUnit(12.5, HALF - 0.7, 7, Math.PI);
  shelfUnit(-HALF + 0.7, -9, 8, Math.PI / 2);
  shelfUnit(-HALF + 0.7, 3, 8, Math.PI / 2);
  shelfUnit(HALF - 0.7, -9, 8, -Math.PI / 2);
  shelfUnit(HALF - 0.7, 3, 8, -Math.PI / 2);
  k.group.updateMatrixWorld(true);
  const bookMesh = k.track(new THREE.InstancedMesh(k.geo(new THREE.BoxGeometry(1, 1, 1)), bookMat, books.length));
  books.forEach((b, i) => { bookMesh.setMatrixAt(i, b.m); bookMesh.setColorAt(i, b.c); });
  bookMesh.instanceMatrix.needsUpdate = true;
  if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
  k.group.add(bookMesh);

  // Table
  const tableMat = k.phys(p.table, { roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  pedestalTable(k, tableMat, tableMat, { inlay: night ? '#3f1a1c' : '#6b2a24' });

  // Rounded armchairs facing the table
  const chairMat = k.std(p.chair, { roughness: 0.85 });
  const legMat = k.std(p.wood, { roughness: 0.55 });
  const armchair = (x: number, z: number, rotY: number) => {
    const chair = new THREE.Group();
    chair.position.set(x, FLOOR_Y, z);
    chair.rotation.y = rotY;
    k.group.add(chair);
    const part = (w: number, h: number, d: number, px: number, py: number, pz: number, r = 0.28) =>
      k.add(new RoundedBoxGeometry(w, h, d, 5, r), chairMat, px, py, pz, chair);
    part(3.5, 1.1, 3.1, 0, 1.65, 0.1); // seat cushion
    part(3.8, 4.4, 0.9, 0, 3.55, -1.4, 0.4); // back
    for (const sx of [-1, 1]) {
      part(0.75, 1.8, 3.2, sx * 2, 2.35, 0, 0.3); // arm
      const roll = k.add(new THREE.CylinderGeometry(0.42, 0.42, 3.2, 24), chairMat, sx * 2, 3.3, 0, chair); // rolled arm
      roll.rotation.x = Math.PI / 2;
    }
    for (const [lx, lz] of [[-1.6, -1.2], [1.6, -1.2], [-1.6, 1.4], [1.6, 1.4]]) {
      k.add(turned([[0, 0], [0.16, 0], [0.2, 0.3], [0.13, 0.7], [0.18, 1.1], [0, 1.1]], 16), legMat, lx, 0, lz, chair);
    }
  };
  armchair(-9.5, -11, 0.5);
  armchair(9.5, -11, -0.5);

  // Globe on a stand
  const globe = new THREE.Group();
  globe.position.set(-6.2, FLOOR_Y, -9.5);
  k.group.add(globe);
  k.add(turned([[0, 0], [1.1, 0], [1.0, 0.2], [0.35, 0.5], [0.2, 2.4], [0, 2.4]], 32), legMat, 0, 0, 0, globe);
  const ball = k.add(new THREE.SphereGeometry(1.15, 48, 32), k.std(night ? '#2c5b86' : '#3a74a8', { roughness: 0.4 }), 0, 3.6, 0, globe);
  ball.rotation.z = 0.4;
  const ring = k.add(new THREE.TorusGeometry(1.35, 0.06, 12, 64), goldMat, 0, 3.6, 0, globe);
  ring.rotation.set(0, 0, 0.4);

  // Floor lamps with turned shades; the light itself
  const shadeMat = k.std('#f1d9b0', { emissive: new THREE.Color(p.lamp), emissiveIntensity: night ? 0.9 : 0.25, roughness: 0.9, side: THREE.DoubleSide });
  for (const sx of [-15.5, 15.5]) {
    k.add(turned([[0, 0], [0.9, 0], [0.8, 0.18], [0.14, 0.5], [0.1, 6.6], [0, 6.6]], 20), legMat, sx, FLOOR_Y, -14);
    k.add(turned([[0.5, 0], [0.7, 0.5], [1.0, 1.0], [1.25, 1.5]], 36), shadeMat, sx, FLOOR_Y + 6.5, -14);
    const lamp = k.light(new THREE.PointLight(p.lamp, p.lampIntensity, 22, 2));
    lamp.position.set(sx, FLOOR_Y + 6.8, -14);
  }
  const windowLight = k.light(new THREE.SpotLight(p.glass, night ? 30 : 40, 45, 0.7, 0.8, 1.6));
  windowLight.position.set(0, wy + wh / 2, -HALF + 1);
  windowLight.target.position.set(0, -1, 2);
  k.group.add(windowLight.target);

  return {
    group: k.group,
    fog: new THREE.Fog(p.fog, 30, 70),
    background: new THREE.Color(p.fog),
    lighting: night ? { exposure: 0.9, key: '#fff5e8', keyIntensity: 1.7, env: 0.55 } : { exposure: 0.8, key: '#fff4e2', keyIntensity: 1.4, env: 0.5 },
    overhead: [{ objects: [ceiling, ...beams], y: FLOOR_Y + HEIGHT - 0.6 }],
    dispose: k.dispose,
  };
}
