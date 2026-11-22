/**
 * The mountain terrace: an open stone terrace in the Zagros. Layered ridges
 * fade into haze, a sky with sun (or moon and stars) surrounds it, a turned
 * balustrade rings the edge and an arcade of arches stands at the back. The
 * board stands on a round stone table.
 */
import * as THREE from 'three';
import { turned } from '../spatialPieces';
import { glowTexture, gradientTexture, seeded, stoneTexture } from '../spatialTextures';
import { mixHex } from '../../utils/boardPalette';
import { FLOOR_Y, Room, RoomMood, columnGeometry, makeKit, pedestalTable, stars } from './kit';

const EDGE_R = 21;

const PALETTES = {
  day: {
    skyStops: [[0, '#4a8ad4'], [0.36, '#8cbfec'], [0.5, '#f4e6c8'], [1, '#f4e6c8']] as [number, string][],
    haze: '#e9dcc4', ridge: ['#a9b9cc', '#8a9c8e', '#6d8068'], snow: '#f4f7fb', stone: '#d6c9b0', stoneDark: '#b9a98c', table: '#cdbd9f',
    key: '#fff1d6', keyIntensity: 1.7, exposure: 0.88, env: 0.55, sun: '#fff3c4',
  },
  night: {
    skyStops: [[0, '#040814'], [0.4, '#0d1a38'], [0.5, '#27365e'], [1, '#27365e']] as [number, string][],
    haze: '#1d2a4a', ridge: ['#2c3a5c', '#222e49', '#18223a'], snow: '#6f7fa3', stone: '#6f6a64', stoneDark: '#4f4b46', table: '#5d5852',
    key: '#a9bdf2', keyIntensity: 1.1, exposure: 0.95, env: 0.4, sun: '#dfe8ff',
  },
};

/** A ring of ridged mountains: height varies smoothly with the angle, and snow fades in at the top. */
function ridgeRing(radius: number, base: number, amp: number, seed: number, color: string, snow: string, snowLine: number): THREE.BufferGeometry {
  const rand = seeded(seed);
  const cols = 220;
  const phases = Array.from({ length: 6 }, () => rand() * 6.28);
  const ridge = (a: number) =>
    base + amp * (0.55 * (1 - Math.abs(Math.sin(3 * a + phases[0]))) + 0.3 * (1 - Math.abs(Math.sin(7 * a + phases[1]))) +
      0.18 * (1 - Math.abs(Math.sin(17 * a + phases[2]))) + 0.08 * Math.sin(41 * a + phases[3]));
  const rows = 6;
  const pos: number[] = [];
  const colr: number[] = [];
  const idx: number[] = [];
  const c0 = new THREE.Color(color);
  const c1 = new THREE.Color(snow);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const a = (i / cols) * Math.PI * 2;
      const top = ridge(a);
      const y = -40 + ((top + 40) * j) / rows;
      pos.push(Math.sin(a) * radius, y, -Math.cos(a) * radius);
      const t = THREE.MathUtils.smoothstep(y, snowLine, snowLine + amp * 0.35);
      const shade = 0.82 + 0.18 * (j / rows);
      colr.push(THREE.MathUtils.lerp(c0.r, c1.r, t) * shade, THREE.MathUtils.lerp(c0.g, c1.g, t) * shade, THREE.MathUtils.lerp(c0.b, c1.b, t) * shade);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildTerrace(mood: RoomMood): Room {
  const p = PALETTES[mood];
  const night = mood === 'night';
  const k = makeKit();

  // Sky dome, sun or moon with a glow, stars at night
  const sky = k.add(new THREE.SphereGeometry(140, 48, 32), k.basic('#ffffff', { map: k.tex(gradientTexture(p.skyStops, 512)), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -2;
  const sunDir = new THREE.Vector3(-0.35, night ? 0.33 : 0.3, -0.88).normalize().multiplyScalar(120);
  k.add(new THREE.SphereGeometry(night ? 3.2 : 4.2, 32, 24), k.basic(p.sun, { fog: false }), sunDir.x, sunDir.y, sunDir.z);
  const glow = new THREE.Sprite(k.mat(new THREE.SpriteMaterial({ map: k.tex(glowTexture(p.sun)), color: '#ffffff', blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true })));
  glow.position.copy(sunDir);
  glow.scale.setScalar(night ? 30 : 52);
  k.group.add(glow);
  if (night) stars(k, 700, 130, seeded(77));

  // Layered ridges, far to near, each tinted toward the haze
  [[120, 5, 12, 41, 0], [95, 2, 12, 52, 1], [72, -1, 11, 63, 2]].forEach(([r, base, amp, seed, i]) => {
    const color = mixHex(p.ridge[i], p.haze, [0.5, 0.28, 0.1][i]);
    k.add(ridgeRing(r, base, amp, seed, color, p.snow, base + amp * 0.6), k.basic('#ffffff', { vertexColors: true, side: THREE.DoubleSide, fog: false }), 0, 0, 0);
  });
  // The valley below the terrace, so the ridges rise out of haze
  const valley = k.add(new THREE.CircleGeometry(140, 64), k.basic(p.haze, { fog: false }), 0, -34, 0);
  valley.rotation.x = -Math.PI / 2;

  // Stone floor with a circular marble inlay under the table
  const floorTex = k.tex(stoneTexture(p.stone, { repeat: [6, 6], rows: 4, cols: 4, seed: 12, mortar: p.stoneDark }));
  const floor = k.add(new THREE.CircleGeometry(EDGE_R, 96), k.std(p.stone, { map: floorTex, roughness: 0.75 }), 0, FLOOR_Y, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const inlay = k.add(new THREE.RingGeometry(9.4, 9.7, 96), k.std(p.stoneDark, { roughness: 0.4 }), 0, FLOOR_Y + 0.012, 0);
  inlay.rotation.x = -Math.PI / 2;
  const edge = k.cyl(EDGE_R + 0.5, EDGE_R + 0.6, 1.2, k.std(p.stoneDark, { roughness: 0.8 }), 0, FLOOR_Y - 0.6, 0, 96);
  edge.receiveShadow = false;

  // Balustrade: turned balusters (instanced), rail, base rail and pillars
  const stoneMat = k.std(p.stone, { roughness: 0.65 });
  const balGeo = k.geo(turned([[0, 0], [0.22, 0], [0.2, 0.12], [0.34, 0.5], [0.22, 0.9], [0.17, 1.4], [0.3, 1.9], [0.3, 2.2], [0, 2.2]], 14));
  const count = 84;
  const bal = k.track(new THREE.InstancedMesh(balGeo, stoneMat, count));
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    m.makeTranslation(Math.sin(a) * (EDGE_R - 0.3), FLOOR_Y + 0.35, -Math.cos(a) * (EDGE_R - 0.3));
    bal.setMatrixAt(i, m);
  }
  k.group.add(bal);
  for (const [y, tube] of [[FLOOR_Y + 2.7, 0.38], [FLOOR_Y + 0.3, 0.28]] as const) {
    const rail = k.add(new THREE.TorusGeometry(EDGE_R - 0.3, tube, 10, 128), stoneMat, 0, y, 0);
    rail.rotation.x = Math.PI / 2;
  }
  const pillarGeo = k.geo(turned([[0, 0], [0.8, 0], [0.76, 0.3], [0.62, 0.5], [0.6, 3.1], [0.78, 3.3], [0.82, 3.7], [0.55, 3.9], [0.4, 4.1], [0, 4.2]], 24));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const pillar = new THREE.Mesh(pillarGeo, stoneMat);
    pillar.position.set(Math.sin(a) * (EDGE_R - 0.3), FLOOR_Y, -Math.cos(a) * (EDGE_R - 0.3));
    k.group.add(pillar);
  }

  // Arcade at the back: columns joined by arches, lanterns between them
  const colGeo = k.geo(columnGeometry(7.4, 0.6));
  const lanternMat = k.std('#ffcf8a', { emissive: new THREE.Color('#ffa94d'), emissiveIntensity: night ? 1.6 : 0.2, roughness: 0.6 });
  const bays = 5;
  const span = 7.2;
  for (let i = 0; i <= bays; i++) {
    const x = (i - bays / 2) * span;
    const col = new THREE.Mesh(colGeo, stoneMat);
    col.position.set(x, FLOOR_Y, -15.5);
    k.group.add(col);
    if (i < bays) {
      const arch = k.add(new THREE.TorusGeometry(span / 2 - 0.85, 0.42, 12, 40, Math.PI), stoneMat, x + span / 2, FLOOR_Y + 7.4, -15.5);
      void arch;
      k.box(span, 0.7, 1.4, stoneMat, x + span / 2, FLOOR_Y + 7.45, -15.5);
      k.cyl(0.03, 0.03, 1.6, k.std('#3a2f25'), x + span / 2, FLOOR_Y + 7.4 + span / 2 - 1.5, -15.5, 6);
      k.add(new THREE.SphereGeometry(0.42, 16, 12).scale(1, 1.3, 1), lanternMat, x + span / 2, FLOOR_Y + 7.4 + span / 2 - 2.5, -15.5);
    }
  }
  

  // Table: carved stone
  const tableMat = k.std(p.table, { roughness: 0.55 });
  pedestalTable(k, tableMat, tableMat, { inlay: night ? '#2c3b33' : '#46604c' });

  // Warm lanterns at night
  if (night) {
    for (const sx of [-10, 10]) {
      const lamp = k.light(new THREE.PointLight('#ffb066', 22, 26, 2));
      lamp.position.set(sx, FLOOR_Y + 6, -13);
    }
  }

  return {
    group: k.group,
    fog: new THREE.Fog(p.haze, 70, 190),
    background: new THREE.Color(p.haze),
    lighting: { exposure: p.exposure, key: p.key, keyIntensity: p.keyIntensity, env: p.env },
    camera: { y: 7.2, z: 17.5, targetY: 2.8 },
    dispose: k.dispose,
  };
}
