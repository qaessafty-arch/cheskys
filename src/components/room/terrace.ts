/**
 * The Zagros terrace: a round stone terrace high above a mountain valley. The view all round it
 * is a panorama rendered from a height field (scripts/kurdish-set/panorama.py): golden light by
 * day, and by night the last glow, villages in the valley and Newroz fires on the ridges. A low
 * stone wall keeps the view open; pointed arches, kilims, braziers, and tea and pomegranates
 * beside the board furnish it.
 */
import * as THREE from 'three';
import { turned } from '../spatialPieces';
import { glowTexture, gradientTexture, kilimTexture, plasterTexture, roundKilimTexture, stoneTexture, sunTexture, woodTexture } from '../spatialTextures';
import { FLOOR_Y, Kit, Room, RoomMood, RoomOptions, TABLE_TOP_Y, makeKit, pedestalTable } from './kit';

const EDGE_R = 21;
const WALL_H = 2.1;
/**
 * The band of the sky dome the picture covers, in degrees above the horizon. The picture spans
 * -26 to 38 (panorama.py); it hangs 15 lower here, because the players look down at the board and
 * would otherwise see only the valley, not the ridges and the sky.
 */
const VIEW = { low: -41, high: 23 };

const PALETTES = {
  day: {
    // what shows until the picture arrives, in its own colours
    skyStops: [[0, '#7ba9d8'], [0.4, '#c3d3df'], [0.6, '#cfc8b0'], [1, '#8f9560']] as [number, string][],
    haze: '#cfd3cc', stone: '#d8c8a9', stoneDark: '#a8957a', wood: '#7a4a2a',
    key: '#ffe6bd', keyIntensity: 2.0, exposure: 0.86, env: 0.5, flame: 0,
  },
  night: {
    skyStops: [[0, '#16203f'], [0.4, '#4a4664'], [0.6, '#4f4a5c'], [1, '#2a3230']] as [number, string][],
    haze: '#2a3150', stone: '#8d8172', stoneDark: '#5d544a', wood: '#5a3520',
    key: '#ffd3a0', keyIntensity: 1.35, exposure: 0.95, env: 0.42, flame: 1,
  },
};

/** The dome: the picture wraps round the horizon, and its top and bottom rows carry on above and below. */
function domeGeometry(radius: number): THREE.BufferGeometry {
  const cols = 96, rows = 60;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const deg = 90 - (j / rows) * 180;
    const e = THREE.MathUtils.degToRad(deg);
    for (let i = 0; i <= cols; i++) {
      const a = (i / cols) * Math.PI * 2; // 0 looks along -z and turns toward +x, as in the picture
      pos.push(Math.sin(a) * Math.cos(e) * radius, Math.sin(e) * radius, -Math.cos(a) * Math.cos(e) * radius);
      uv.push(i / cols, (deg - VIEW.low) / (VIEW.high - VIEW.low));
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** A pointed arch in a wall: `w` wide and `h` high outside, the opening `t` in from the edge. */
function pointedArch(w: number, h: number, t: number, depth: number): THREE.BufferGeometry {
  const outer = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => new THREE.Vector2(x, y)));
  const r = w / 2 - t, spring = h * 0.56, top = h - t * 0.75;
  const hole = new THREE.Path();
  hole.moveTo(-r, 0);
  hole.lineTo(-r, spring);
  hole.quadraticCurveTo(-r, spring + (top - spring) * 0.72, 0, top);
  hole.quadraticCurveTo(r, spring + (top - spring) * 0.72, r, spring);
  hole.lineTo(r, 0);
  outer.holes.push(hole);
  return new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 20 }).translate(0, 0, -depth / 2);
}

/** Tea for the players: a copper tray with a pot and two waisted glasses. */
function teaTray(k: Kit, x: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, TABLE_TOP_Y + 0.055, z);
  k.group.add(g);
  const copper = k.std('#b5683a', { metalness: 0.85, roughness: 0.32 });
  const brass = k.std('#c79a45', { metalness: 0.85, roughness: 0.28 });
  const tea = k.phys('#8a2c0c', { roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.9 });
  const saucer = k.std('#efe6d6', { roughness: 0.35 });
  k.add(turned([[0, 0], [0.86, 0], [0.93, 0.03], [0.97, 0.1], [0.94, 0.11], [0.86, 0.045], [0, 0.04]], 48), copper, 0, 0, 0, g);
  k.add(turned([[0, 0], [0.2, 0], [0.18, 0.05], [0.3, 0.2], [0.32, 0.34], [0.24, 0.5], [0.13, 0.58], [0.15, 0.62], [0.13, 0.68], [0.04, 0.74], [0.055, 0.8], [0, 0.84]], 32), brass, -0.22, 0.04, -0.28, g);
  const spout = new THREE.CatmullRomCurve3([[0.05, 0.25, -0.22], [0.2, 0.32, -0.16], [0.26, 0.48, -0.13], [0.34, 0.55, -0.1]].map(p => new THREE.Vector3(...p as [number, number, number])));
  k.add(new THREE.TubeGeometry(spout, 14, 0.035, 8), brass, 0, 0.04, 0, g);
  k.add(new THREE.TorusGeometry(0.17, 0.022, 8, 20, Math.PI * 1.1).rotateZ(Math.PI * 0.45), brass, -0.5, 0.38, -0.28, g);
  for (const [gx, gz] of [[0.42, 0.22], [-0.12, 0.48]]) {
    k.add(turned([[0, 0], [0.12, 0], [0.18, 0.025], [0.17, 0.03], [0, 0.015]], 28), saucer, gx, 0.045, gz, g);
    k.add(turned([[0, 0], [0.075, 0], [0.09, 0.05], [0.062, 0.13], [0.092, 0.24], [0, 0.24]], 24), tea, gx, 0.065, gz, g);
    k.add(new THREE.TorusGeometry(0.095, 0.006, 6, 24).rotateX(Math.PI / 2), brass, gx, 0.33, gz, g);
  }
}

/** A clay bowl of pomegranates. */
function pomegranates(k: Kit, x: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, TABLE_TOP_Y + 0.055, z);
  k.group.add(g);
  k.add(turned([[0, 0], [0.3, 0], [0.32, 0.05], [0.62, 0.2], [0.76, 0.36], [0.72, 0.38], [0.56, 0.24], [0, 0.12]], 40), k.std('#2f6f74', { roughness: 0.25 }), 0, 0, 0, g);
  const skin = k.phys('#9c1f22', { roughness: 0.38, clearcoat: 0.5 });
  const body = k.geo(new THREE.SphereGeometry(0.26, 24, 18).scale(1, 0.93, 1));
  const crown = k.geo(turned([[0, 0], [0.05, 0], [0.045, 0.04], [0.09, 0.12], [0.06, 0.09], [0, 0.05]], 6));
  for (const [px, py, pz, tilt] of [[-0.26, 0.4, 0.1, 0.5], [0.24, 0.4, 0.2, -0.6], [0.02, 0.41, -0.27, 0.2], [0.0, 0.72, 0.03, 0.15]]) {
    const fruit = new THREE.Group();
    fruit.position.set(px, py, pz);
    fruit.rotation.set(tilt * 0.6, tilt * 3, tilt);
    const top = new THREE.Mesh(crown, skin);
    top.position.y = 0.22;
    fruit.add(new THREE.Mesh(body, skin), top);
    g.add(fruit);
  }
}

export function buildTerrace(mood: RoomMood, options: RoomOptions = {}): Room {
  const p = PALETTES[mood];
  const k = makeKit();
  const at = (deg: number, r: number): [number, number] => [Math.sin(THREE.MathUtils.degToRad(deg)) * r, -Math.cos(THREE.MathUtils.degToRad(deg)) * r];
  const facing = (deg: number) => -THREE.MathUtils.degToRad(deg);

  // The view. A plain sky in its colours stands in until the picture is here (or if it never comes).
  const skyMat = k.basic('#ffffff', { map: k.tex(gradientTexture(p.skyStops, 256)), side: THREE.DoubleSide, fog: false, depthWrite: false, toneMapped: false });
  const sky = k.add(domeGeometry(225), skyMat);
  sky.renderOrder = -2;
  let gone = false;
  new THREE.TextureLoader().load(`/kurdish/zagros-${mood}${options.light ? '-small' : ''}.webp`, view => {
    if (gone) { view.dispose(); return; }
    view.colorSpace = THREE.SRGBColorSpace;
    view.wrapS = THREE.RepeatWrapping;
    view.anisotropy = 4;
    skyMat.map = k.tex(view);
    skyMat.needsUpdate = true;
    options.onChange?.();
  }, undefined, () => { /* the plain sky stays */ });

  // Flagstones, with the 21-ray sun inlaid round the table
  const floorTex = k.tex(stoneTexture(p.stone, { repeat: [7, 7], rows: 4, cols: 4, seed: 12, mortar: p.stoneDark }));
  const floor = k.add(new THREE.CircleGeometry(EDGE_R, 96), k.std('#ffffff', { map: floorTex, roughness: 0.82 }), 0, FLOOR_Y, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const sun = k.add(new THREE.PlaneGeometry(27, 27), k.std('#c0944a', { map: k.tex(sunTexture('#ffffff')), transparent: true, roughness: 0.4, metalness: 0.5, depthWrite: false }), 0, FLOOR_Y + 0.015, 0);
  sun.rotation.x = -Math.PI / 2;
  const line = k.add(new THREE.RingGeometry(13.6, 13.85, 96), k.std(p.stoneDark, { roughness: 0.6 }), 0, FLOOR_Y + 0.015, 0);
  line.rotation.x = -Math.PI / 2;

  // The low wall: rough stone below, a smooth cap to lean on
  const wallTex = k.tex(stoneTexture(p.stone, { repeat: [16, 1], rows: 4, cols: 6, seed: 31, mortar: p.stoneDark }));
  const wall = k.add(new THREE.CylinderGeometry(EDGE_R - 0.35, EDGE_R - 0.35, WALL_H, 96, 1, true), k.std('#ffffff', { map: wallTex, roughness: 0.9, side: THREE.BackSide }), 0, FLOOR_Y + WALL_H / 2, 0);
  wall.receiveShadow = true;
  const smooth = k.std('#ffffff', { map: k.tex(plasterTexture(p.stone, { seed: 5, repeat: [2, 2] })), roughness: 0.78, side: THREE.DoubleSide });
  k.add(new THREE.LatheGeometry([[EDGE_R - 0.6, 0], [EDGE_R - 0.66, 0.08], [EDGE_R - 0.62, 0.24], [EDGE_R - 0.5, 0.3], [EDGE_R + 0.5, 0.3], [EDGE_R + 0.62, 0.2], [EDGE_R + 0.6, -3]].map(([r, y]) => new THREE.Vector2(r, y)), 96), smooth, 0, FLOOR_Y + WALL_H, 0);

  // Pointed stone arches frame the view on both sides of each player, a brass lantern in each
  const archGeo = k.geo(pointedArch(7.4, 11.4, 1.05, 1.1));
  const archMat = k.std('#ffffff', { map: k.tex(stoneTexture(p.stone, { repeat: [0.22, 0.22], rows: 6, cols: 4, seed: 8, mortar: p.stoneDark })), roughness: 0.86 });
  const brass = k.std('#b98a3c', { metalness: 0.8, roughness: 0.35 });
  const glass = k.std('#ffd08a', { emissive: new THREE.Color('#ff9c3a'), emissiveIntensity: 0.25 + p.flame * 1.7, roughness: 0.5 });
  const haloMat = k.mat(new THREE.SpriteMaterial({ map: k.tex(glowTexture('#ff9a3c')), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: 0.55 * p.flame }));
  const halo = (x: number, y: number, z: number, size: number) => {
    if (!p.flame) return;
    const s = new THREE.Sprite(haloMat);
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    k.group.add(s);
  };
  const cage = k.geo(turned([[0, 0], [0.12, 0], [0.34, 0.14], [0.36, 0.2], [0.3, 0.22], [0.3, 0.24]], 8));
  const lid = k.geo(turned([[0.3, 0], [0.4, 0.02], [0.3, 0.18], [0.1, 0.4], [0.05, 0.5], [0, 0.52]], 8));
  const lampBody = k.geo(new THREE.CylinderGeometry(0.29, 0.29, 0.75, 8));
  for (const deg of [-39, 39, 141, 219]) {
    const [x, z] = at(deg, EDGE_R - 0.4);
    const arch = new THREE.Mesh(archGeo, archMat);
    arch.position.set(x, FLOOR_Y, z);
    arch.rotation.y = facing(deg);
    k.group.add(arch);
    k.box(7.9, 0.42, 1.6, smooth, x, FLOOR_Y + 11.6, z, facing(deg));
    const y = FLOOR_Y + 6.6;
    for (const [geo, mat, dy] of [[cage, brass, -0.24], [lampBody, glass, 0.37], [lid, brass, 0.75]] as const) {
      const part = new THREE.Mesh(geo, mat);
      part.position.set(x, y + dy, z);
      k.group.add(part);
    }
    k.cyl(0.025, 0.025, 2.8, brass, x, y + 2.6, z, 6);
    halo(x, y + 0.4, z, 5);
  }

  // Braziers on the wall: glowing embers by day, a flame by night
  const bowl = k.geo(turned([[0, 0], [0.5, 0], [0.46, 0.12], [0.2, 0.3], [0.2, 0.5], [0.66, 0.78], [0.78, 1.05], [0.7, 1.05], [0, 0.9]], 24));
  const iron = k.std('#3b3029', { metalness: 0.5, roughness: 0.55 });
  const ember = k.std('#4a1a0c', { emissive: new THREE.Color('#ff5a14'), emissiveIntensity: p.flame ? 2.4 : 0.35, roughness: 1 });
  const flameGeo = k.geo(turned([[0, 0], [0.3, 0.08], [0.36, 0.3], [0.22, 0.75], [0.08, 1.15], [0, 1.4]], 14));
  const flameMat = k.basic('#ffb347', { transparent: true, opacity: 0.92, fog: false });
  const heartMat = k.basic('#fff0b8', { fog: false });
  for (const deg of [-24, 24, 156, 204]) {
    const [x, z] = at(deg, EDGE_R - 0.1);
    const y = FLOOR_Y + WALL_H + 0.3;
    const b = new THREE.Mesh(bowl, iron);
    b.position.set(x, y, z);
    k.group.add(b);
    k.add(new THREE.SphereGeometry(0.62, 16, 8).scale(1, 0.3, 1), ember, x, y + 1.0, z);
    if (p.flame) {
      for (const [mat, s, dx] of [[flameMat, 1, 0], [flameMat, 0.7, 0.26], [flameMat, 0.62, -0.28], [heartMat, 0.5, 0]] as const) {
        const f = new THREE.Mesh(flameGeo, mat);
        f.position.set(x + dx, y + 1.02, z);
        f.scale.set(s, s, s);
        k.group.add(f);
      }
      halo(x, y + 1.6, z, 8);
    }
  }

  // Divans along the wall with kilim covers and bolsters, and kilims hung over the wall between them
  const rug = k.std('#ffffff', { map: k.tex(kilimTexture([2, 0.7])), roughness: 0.95 });
  const cushion = k.std('#ffffff', { map: k.tex(kilimTexture([1, 0.34], 8)), roughness: 0.95 });
  const wood = k.std('#ffffff', { map: k.tex(woodTexture(p.wood, { planks: 1, size: 512, seed: 6 })), roughness: 0.55 });
  for (const deg of [-58, 58, 122, 238, -14, 14, 166, 194]) {
    const [x, z] = at(deg, EDGE_R - 2.3);
    const divan = new THREE.Group();
    divan.position.set(x, FLOOR_Y, z);
    divan.rotation.y = facing(deg);
    k.group.add(divan);
    k.box(5.4, 0.5, 2.1, wood, 0, 0.45, 0, 0, divan);
    k.box(5.2, 0.4, 2, rug, 0, 0.88, 0, 0, divan);
    for (const cx of [-1.7, 0, 1.7]) {
      const c = k.add(new THREE.CapsuleGeometry(0.36, 0.95, 6, 14).rotateZ(Math.PI / 2), cushion, cx, 1.42, -0.62, divan);
      c.rotation.x = -0.25;
    }
  }
  const hung = k.std('#ffffff', { map: k.tex(kilimTexture([1, 1], 15)), roughness: 0.95, side: THREE.DoubleSide });
  for (const deg of [0, 180, 90, 270]) {
    const span = 0.17, r = EDGE_R - 0.72;
    const start = Math.PI - THREE.MathUtils.degToRad(deg) - span / 2;
    k.add(new THREE.CylinderGeometry(r, r, 1.7, 12, 1, true, start, span), hung, 0, FLOOR_Y + WALL_H - 0.55, 0);
    k.add(new THREE.RingGeometry(r, EDGE_R + 0.55, 12, 1, THREE.MathUtils.degToRad(90 - deg) - span / 2, span).rotateX(-Math.PI / 2), hung, 0, FLOOR_Y + WALL_H + 0.33, 0);
  }

  // The table: walnut, a round kilim under the board, tea on one side and pomegranates on the other
  pedestalTable(k, wood, wood);
  const cloth = k.add(new THREE.CircleGeometry(6.75, 96), k.std('#ffffff', { map: k.tex(roundKilimTexture()), roughness: 0.96 }), 0, TABLE_TOP_Y + 0.05, 0);
  cloth.rotation.x = -Math.PI / 2;
  cloth.receiveShadow = true;
  teaTray(k, 5.65, -1.7);
  pomegranates(k, -5.7, 1.6);

  if (p.flame) {
    for (const deg of [-24, 24, 156, 204]) {
      const [x, z] = at(deg, EDGE_R - 3);
      k.light(new THREE.PointLight('#ff9a45', 60, 30, 1.8)).position.set(x, FLOOR_Y + 5.4, z);
    }
  }

  return {
    group: k.group,
    fog: new THREE.Fog(p.haze, 70, 240),
    background: new THREE.Color(p.haze),
    lighting: { exposure: p.exposure, key: p.key, keyIntensity: p.keyIntensity, env: p.env },
    camera: { y: 8.2, z: 16.4, targetY: 2.1 },
    dispose: () => { gone = true; k.dispose(); },
  };
}
