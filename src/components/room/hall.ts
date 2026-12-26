/**
 * The grand hall: a round marble room with a ring of columns joined by
 * arches, arched windows in the curved wall, a ribbed dome with a lit oculus
 * and a candle chandelier. The board stands on a round dais.
 */
import * as THREE from 'three';
import { turned } from '../spatialPieces';
import { marbleTexture, plasterTexture } from '../spatialTextures';
import { FLOOR_Y, Room, RoomMood, archShape, columnGeometry, makeKit, pedestalTable } from './kit';

const WALL_R = 27;
const WALL_H = 15;
const COLUMNS = 12;
const COL_R = 22;
const COL_H = 12;

const PALETTES = {
  night: { wall: '#4a3a30', trim: '#8a6f4a', marble: '#8d8579', marbleVein: '#4a443c', inlay: '#2a2420', column: '#a79d8c', dome: '#3d3128', glass: '#1b2c4d', glow: 0.8, candle: '#ffb066', fog: '#0c0a09', table: '#2c241d' },
  day: { wall: '#efe5d2', trim: '#c9a14a', marble: '#ece6da', marbleVein: '#9a948a', inlay: '#b3a58a', column: '#f4eee2', dome: '#f3ead8', glass: '#eaf5ff', glow: 1.0, candle: '#fff1d6', fog: '#e8e4dc', table: '#e8e1d2' },
};

export function buildHall(mood: RoomMood): Room {
  const p = PALETTES[mood];
  const night = mood === 'night';
  const k = makeKit();
  const gold = k.std(p.trim, { roughness: 0.35, metalness: 0.6 });
  const marbleStone = k.std(p.column, { roughness: 0.4 });

  // Marble floor with concentric inlaid rings
  const floorTex = k.tex(marbleTexture(p.marble, p.marbleVein, { repeat: [4, 4], seed: 14, veins: 8 }));
  const floor = k.add(new THREE.CircleGeometry(WALL_R + 3, 128), k.phys(p.marble, { map: floorTex, roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.12 }), 0, FLOOR_Y, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const inlayMat = k.std(p.inlay, { roughness: 0.3, metalness: 0.2 });
  for (const [a, b] of [[10.2, 10.6], [14.4, 14.55], [18.6, 19.2], [24, 24.2]] as const) {
    const ring = k.add(new THREE.RingGeometry(a, b, 128), inlayMat, 0, FLOOR_Y + 0.01, 0);
    ring.rotation.x = -Math.PI / 2;
  }

  // Dais: three steps under the table
  [[9.2, 0.35], [8.2, 0.7], [7.4, 1.05]].forEach(([r, h]) => {
    const step = k.cyl(r, r + 0.05, 0.36, marbleStone, 0, FLOOR_Y + h - 0.18, 0, 96);
    step.receiveShadow = true;
  });

  // Curved wall with wainscot, trim rings and cornice
  const wallTex = k.tex(plasterTexture(p.wall, { repeat: [14, 2], seed: 4 }));
  const wall = k.add(new THREE.CylinderGeometry(WALL_R, WALL_R, WALL_H, 128, 1, true), k.std(p.wall, { map: wallTex, side: THREE.BackSide, roughness: 0.95 }), 0, FLOOR_Y + WALL_H / 2, 0);
  wall.receiveShadow = false;
  k.add(new THREE.CylinderGeometry(WALL_R - 0.05, WALL_R - 0.05, 3.2, 128, 1, true), k.std(p.dome, { side: THREE.BackSide, roughness: 0.6 }), 0, FLOOR_Y + 1.6, 0);
  for (const y of [3.3, 3.6, WALL_H - 0.4]) {
    const trim = k.add(new THREE.TorusGeometry(WALL_R - 0.25, 0.18, 8, 128), gold, 0, FLOOR_Y + y, 0);
    trim.rotation.x = Math.PI / 2;
  }

  // Ring of columns, arches between them and arched windows in the wall
  const colGeo = k.geo(columnGeometry(COL_H, 0.62));
  const glassMat = k.basic(new THREE.Color(p.glass).multiplyScalar(p.glow), { side: THREE.DoubleSide });
  for (let i = 0; i < COLUMNS; i++) {
    const a = (i / COLUMNS) * Math.PI * 2;
    const c = new THREE.Mesh(colGeo, marbleStone);
    c.position.set(Math.sin(a) * COL_R, FLOOR_Y, -Math.cos(a) * COL_R);
    c.castShadow = false;
    k.group.add(c);

    const a2 = a + Math.PI / COLUMNS;
    const next = ((i + 1) / COLUMNS) * Math.PI * 2;
    const x1 = Math.sin(a) * COL_R, z1 = -Math.cos(a) * COL_R;
    const x2 = Math.sin(next) * COL_R, z2 = -Math.cos(next) * COL_R;
    const chord = Math.hypot(x2 - x1, z2 - z1);
    const arch = k.add(new THREE.TorusGeometry(chord / 2 - 0.9, 0.42, 12, 40, Math.PI), marbleStone, (x1 + x2) / 2, FLOOR_Y + COL_H, (z1 + z2) / 2);
    arch.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    // entablature between columns
    const beam = k.box(chord, 0.7, 0.9, marbleStone, (x1 + x2) / 2, FLOOR_Y + COL_H + 0.2, (z1 + z2) / 2, -Math.atan2(z2 - z1, x2 - x1));
    beam.castShadow = false;

    // window in the wall behind the arch
    const wx = Math.sin(a2) * (WALL_R - 0.1);
    const wz = -Math.cos(a2) * (WALL_R - 0.1);
    const win = k.add(new THREE.ShapeGeometry(archShape(5.2, 9.5), 24), glassMat, wx, FLOOR_Y + 3.5, wz);
    win.lookAt(0, FLOOR_Y + 3.5, 0);
    const surround = new THREE.Shape(archShape(6.2, 10.1).getPoints(24));
    surround.holes.push(new THREE.Path(archShape(5.2, 9.5).getPoints(24)));
    const sx = Math.sin(a2) * (WALL_R - 0.2);
    const sz = -Math.cos(a2) * (WALL_R - 0.2);
    const sur = k.add(new THREE.ExtrudeGeometry(surround, { depth: 0.3, bevelEnabled: false, curveSegments: 24 }), marbleStone, sx, FLOOR_Y + 3.45, sz);
    sur.lookAt(0, FLOOR_Y + 3.45, 0);
  }

  // Ribbed dome with a lit oculus
  const domeY = FLOOR_Y + WALL_H;
  const dome = k.add(new THREE.SphereGeometry(WALL_R, 96, 32, 0, Math.PI * 2, 0, Math.PI / 2), k.std(p.dome, { side: THREE.BackSide, roughness: 0.9 }), 0, domeY, 0);
  dome.receiveShadow = false;
  for (let i = 0; i < 16; i++) {
    const rib = k.add(new THREE.TorusGeometry(WALL_R - 0.2, 0.22, 8, 64, Math.PI / 2), marbleStone, 0, domeY, 0);
    rib.rotation.y = (i / 16) * Math.PI * 2;
  }
  for (const phi of [0.38, 0.75, 1.1]) {
    const ring = k.add(new THREE.TorusGeometry((WALL_R - 0.2) * Math.cos(phi), 0.2, 8, 96), gold, 0, domeY + (WALL_R - 0.2) * Math.sin(phi), 0);
    ring.rotation.x = Math.PI / 2;
  }
  const topY = domeY + WALL_R - 0.3;
  const oculus = k.add(new THREE.CircleGeometry(5.2, 48), k.basic(new THREE.Color(night ? '#2b3f6b' : '#fffaf0').multiplyScalar(night ? 1 : 1.6), { side: THREE.DoubleSide }), 0, topY, 0);
  oculus.rotation.x = Math.PI / 2;
  const oculusRing = k.add(new THREE.TorusGeometry(5.2, 0.3, 10, 64), gold, 0, topY, 0);
  oculusRing.rotation.x = Math.PI / 2;

  // Chandelier: a chain, two rings, candles with flames
  const cy = FLOOR_Y + 12.6;
  const chandStart = k.group.children.length;
  k.cyl(0.05, 0.05, topY - cy, gold, 0, (topY + cy) / 2, 0, 8);
  const flameMat = k.basic(new THREE.Color(p.candle).multiplyScalar(2));
  const waxMat = k.std('#f6efe0', { roughness: 0.6 });
  const chand = (radius: number, count: number, y: number) => {
    const ring = k.add(new THREE.TorusGeometry(radius, 0.1, 10, 48), gold, 0, y, 0);
    ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      k.cyl(0.09, 0.09, 0.5, waxMat, x, y + 0.3, z, 12);
      k.add(new THREE.SphereGeometry(0.1, 12, 10).scale(1, 1.5, 1), flameMat, x, y + 0.7, z);
    }
  };
  chand(2.6, 12, cy);
  chand(1.4, 6, cy - 0.5);
  k.add(turned([[0, 0], [0.3, 0.1], [0.12, 0.6], [0.2, 1.0], [0, 1.2]], 24), gold, 0, cy - 1.9, 0);
  const chandelier = k.group.children.slice(chandStart);
  const chandLight = k.light(new THREE.PointLight(p.candle, night ? 40 : 6, 40, 1.6));
  chandLight.position.set(0, cy - 0.3, 0);

  // The table
  const tableMat = k.phys(p.table, { roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const dais = FLOOR_Y + 1.05;
  pedestalTable(k, tableMat, tableMat, { inlay: night ? '#1d3a2a' : '#2f5d46', floorY: dais });

  // Window light from the oculus
  const sun = k.light(new THREE.SpotLight(night ? '#7d96d6' : '#fff4dc', night ? 40 : 50, 60, 0.5, 0.7, 1.4));
  sun.position.set(0, topY, 0);
  sun.target.position.set(0, -1, 0);
  k.group.add(sun.target);

  return {
    group: k.group,
    fog: new THREE.Fog(p.fog, 40, 90),
    background: new THREE.Color(p.fog),
    lighting: night ? { exposure: 0.95, key: '#ffd9a8', keyIntensity: 2.9, env: 0.22 } : { exposure: 0.8, key: '#fff4e2', keyIntensity: 2.7, env: 0.28 },
    // the chandelier's lowest point; its rings reach 2.8 from the centre and the board 4 more
    overhead: [{ objects: chandelier, y: cy - 1.9, radius: 6.8 }],
    dispose: k.dispose,
  };
}
