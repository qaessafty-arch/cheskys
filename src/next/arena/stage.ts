import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { skyMaterial, surface } from './materials';
import type { World } from './worlds';

export const FILES = 'abcdefgh';
export const place = (sq: string): [number, number] => [FILES.indexOf(sq[0]) - 3.5, 4.5 - Number(sq[1])];
const FLOOR = -1.75;

/** Always the same numbers, so a world looks the same every time. */
const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function frameRing(outer: number, inner: number, height: number, bevel: number) {
  const s = new THREE.Shape(); const sq = (p: THREE.Path, r: number) => { p.moveTo(-r, -r); p.lineTo(r, -r); p.lineTo(r, r); p.lineTo(-r, r); p.closePath(); };
  sq(s, outer); const hole = new THREE.Path(); sq(hole, inner); s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
  return g.rotateX(-Math.PI / 2);
}

/** Letters and numbers on the frame, readable from both seats. */
function coordinates(color: string): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const k = 2048 / 9.6, x = c.getContext('2d')!;
  x.fillStyle = color; x.font = `700 ${0.24 * k}px Archivo, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const put = (t: string, px: number, pz: number, turn: boolean) => { x.save(); x.translate((px + 4.8) * k, (pz + 4.8) * k); if (turn) x.rotate(Math.PI); x.fillText(t, 0, 0); x.restore(); };
  for (let i = 0; i < 8; i++) { put(FILES[i], i - 3.5, 4.39, false); put(FILES[i], i - 3.5, -4.39, true); put(String(i + 1), -4.39, 3.5 - i, false); put(String(i + 1), 4.39, 3.5 - i, true); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.85 }));
  m.position.y = 0.062; return m;
}

export function buildBoard(w: World, time: { value: number }, mirror: boolean): THREE.Group {
  const g = new THREE.Group();
  const tile = new RoundedBoxGeometry(0.985, 0.14, 0.985, 2, 0.02);
  for (const light of [true, false]) {
    const parts: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) if (((f + r) % 2 === 1) === light) parts.push(tile.clone().translate(f - 3.5, -0.07, 3.5 - r));
    const mat = surface(light ? w.light : w.dark, time, { world: true, seed: light ? 3 : 40 });
    if (mirror && w.polish > 0) { mat.transparent = true; mat.opacity = 1 - w.polish * (light ? 0.6 : 1); }
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, mat); mesh.receiveShadow = true; mesh.renderOrder = 1; g.add(mesh); parts.forEach(p => p.dispose());
  }
  tile.dispose();
  const frame = surface(w.frame, time, { world: true, seed: 11 });
  const top = new THREE.Mesh(frameRing(4.72, 4.07, 0.5, 0.04), frame); top.position.y = -0.48; top.castShadow = top.receiveShadow = true;
  const step = new THREE.Mesh(frameRing(5.15, 4.5, 0.42, 0.06), frame); step.position.y = -1; step.castShadow = step.receiveShadow = true;
  const foot = new THREE.Mesh(frameRing(5.75, 4.9, 0.5, 0.08), frame); foot.position.y = -1.66; foot.castShadow = foot.receiveShadow = true;
  // What the polished squares look down into.
  const well = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000000' })); well.position.y = mirror ? -1.62 : -0.15;
  const line = new THREE.Mesh(frameRing(4.065, 4.01, 0.05, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(w.edge).multiplyScalar(w.edgeGlow) })); line.position.y = -0.035;
  const under = new THREE.Mesh(frameRing(5.2, 5.16, 0.045, 0), line.material); under.position.y = -0.9;
  g.add(top, step, foot, well, line, under, coordinates(w.edge));
  return g;
}

const many = (geo: THREE.BufferGeometry, mat: THREE.Material, items: THREE.Matrix4[]) => {
  const m = new THREE.InstancedMesh(geo, mat, items.length); items.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = false; m.receiveShadow = true; return m;
};
const at = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
/** Round the board, from `from` to `to` away. */
const around = (n: number, from: number, to: number, seed: number, make: (x: number, z: number, r: () => number, angle: number) => THREE.Matrix4) => {
  const r = random(seed); return Array.from({ length: n }, (_, i) => { const a = ((i + r() * 0.7) / n) * Math.PI * 2, d = from + (to - from) * r(); return make(Math.cos(a) * d, Math.sin(a) * d, r, a); });
};

/** Light you can see in the air, from a lamp above. */
function beam(color: string, x: number, z: number, strength: number) {
  const geo = new THREE.CylinderGeometry(0.35, 4.2, 15, 40, 1, true).translate(0, -7.5, 0);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color).multiplyScalar(strength) } },
    vertexShader: 'varying float vH; varying vec3 vN, vV; void main(){ vH = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float vH; varying vec3 vN, vV; uniform vec3 c; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.4); gl_FragColor = vec4(c * e * vH * vH, 1.); }',
  }));
  m.position.set(x, 13, z); m.lookAt(0, 26, 0); m.rotation.set(-Math.atan2(z, 13) * -0.75, 0, -Math.atan2(x, 13) * 0.75); return m;
}

/** Everything that is not the board: sky, floor and what stands on it. */
export function buildStage(w: World, time: { value: number }, rich: boolean): THREE.Group {
  const g = new THREE.Group();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 48, 32), skyMaterial(w, time)); sky.renderOrder = -1; g.add(sky);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 72).rotateX(-Math.PI / 2), surface(w.floor, time, { world: true })); floor.position.y = FLOOR; floor.receiveShadow = true;
  // The light behind the board must not burn a white patch into the floor.
  floor.material.specularIntensity = 0.22; floor.material.clearcoat *= 0.12; floor.material.envMapIntensity = 0.5;
  g.add(floor);
  const stone = surface(w.frame, time, { world: true, seed: 21 });
  const shine = (k: number, c = w.edge) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });

  if (w.place === 'arena') {
    const dais = [[9.6, 0.3], [12.4, 0.18]].map(([r, h], i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.15, h, 96), stone); m.position.y = FLOOR + h / 2 - i * 0.02; m.receiveShadow = true; return m; });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(9.62, 0.025, 8, 160).rotateX(Math.PI / 2), shine(1.8)); halo.position.y = FLOOR + 0.3;
    const pillar = mergeGeometries([new THREE.CylinderGeometry(0.72, 0.8, 11, 20), new THREE.CylinderGeometry(1.1, 0.78, 0.7, 20).translate(0, 5.6, 0), new THREE.CylinderGeometry(0.85, 1.15, 0.7, 20).translate(0, -5.3, 0)])!;
    const posts = Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2; return at(Math.cos(a) * 19, FLOOR + 5.6, Math.sin(a) * 19); });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(19, 0.75, 10, 90).rotateX(Math.PI / 2), stone); ring.position.y = FLOOR + 11.9;
    const lamps = Array.from({ length: 18 }, (_, i) => { const a = ((i + 0.5) / 18) * Math.PI * 2; return at(Math.cos(a) * 20.5, FLOOR + 1.1, Math.sin(a) * 20.5, 0.22, 2.2, 0.22, -a); });
    g.add(...dais, halo, many(pillar, stone, posts), ring, many(new THREE.BoxGeometry(1, 1, 1), shine(2.6, '#ff9c3a'), lamps));
    if (rich) g.add(beam('#ffdca6', -7, -8, 0.16), beam('#7fabff', 8, -9, 0.2), beam('#ffdca6', 0, -12, 0.12));
  } else if (w.place === 'circuit') {
    const grid = new THREE.Mesh(new THREE.CircleGeometry(58, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, c: { value: new THREE.Color(w.edge) }, d: { value: new THREE.Color('#ff5a3c') } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; uniform float uTime; uniform vec3 c, d; void main(){ vec2 g = p / 2.; vec2 w = fwidth(g); vec2 l = 1. - smoothstep(vec2(0.), w * 1.4, abs(fract(g - .5) - .5));
        float r = length(p); float pulse = smoothstep(1.6, 0., abs(r - mod(uTime * 7., 46.))); float f = smoothstep(46., 6., r);
        gl_FragColor = vec4((c * .55 * max(l.x, l.y) + d * 2.2 * max(l.x, l.y) * pulse) * f, 1.); }`,
    })); grid.position.y = FLOOR + 0.02;
    const pylons = around(26, 13, 34, 7, (x, z, r, a) => at(x, FLOOR + 2 + r() * 3, z, 0.7 + r(), 5 + r() * 9, 0.7 + r(), -a));
    const strips = pylons.map(m => m.clone().multiply(at(0.52, 0, 0, 0.03, 0.94, 0.12)).premultiply(new THREE.Matrix4()));
    strips.forEach((m, i) => { m.copy(pylons[i]).multiply(at(-0.52, 0, 0, 0.04, 0.94, 0.14)); });
    const rails = [6.6, 7.4].map((r, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 6, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4), shine(i ? 1.4 : 2.8, i ? '#ff5a3c' : w.edge)); m.scale.setScalar(1.6); m.position.y = FLOOR + 0.06; return m; });
    const cube = new THREE.BoxGeometry(1, 1, 1);
    g.add(grid, many(cube, stone, pylons), many(cube, shine(2.2), strips), ...rails);
  } else if (w.place === 'frost') {
    const ice = surface({ ...w.white, color: '#2f6a84', rim: '#bff6ff', rimPower: 1.2, glow: 0.25, veinScale: 0.4 }, time, { world: true, seed: 5 });
    const spike = new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0);
    const near = around(46, 9, 15, 31, (x, z, r, a) => at(x, FLOOR - 0.2, z, 0.3 + r() * 0.7, 1 + r() * 3.4, 0.3 + r() * 0.7, r() * 6, Math.sin(a) * 0.28 * r(), -Math.cos(a) * 0.28 * r()));
    const far = around(40, 18, 40, 77, (x, z, r) => at(x, FLOOR - 1, z, 1.5 + r() * 3, 6 + r() * 15, 1.5 + r() * 3, r() * 6, (r() - 0.5) * 0.25, (r() - 0.5) * 0.25));
    g.add(many(spike, ice, near), many(spike, ice, far));
  } else if (w.place === 'ember') {
    const hex = new THREE.CylinderGeometry(1, 1.04, 1, 6).translate(0, 0.5, 0);
    const basalt = surface({ ...w.frame, vein: '#ff4a10', veinAmount: 0.9, veinScale: 0.3, glow: 0.7 }, time, { world: true, seed: 15 });
    const cols = [...around(70, 8.6, 13, 13, (x, z, r, a) => at(x, FLOOR - 0.1, z, 0.75, 0.5 + r() * 1.8, 0.75, a)), ...around(120, 14, 34, 29, (x, z, r, a) => at(x, FLOOR - 0.5, z, 1.1 + r(), 1.5 + r() * r() * 14, 1.1 + r(), a))];
    g.add(many(hex, basalt, cols));
  } else {
    // A brass-edged table, a lamp and two books beside the board.
    const brass = new THREE.MeshPhysicalMaterial({ color: '#c79245', metalness: 1, roughness: 0.24 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.1, 10, 160).rotateX(Math.PI / 2), brass); rim.position.y = FLOOR + 0.02;
    const lamp = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; lamp.add(m); };
    add(new THREE.CylinderGeometry(1, 1.15, 0.2, 48), brass, 0.1); add(new THREE.CylinderGeometry(0.09, 0.12, 4.4, 20), brass, 2.4); add(new THREE.SphereGeometry(0.24, 24, 16), brass, 1.3);
    add(new THREE.CylinderGeometry(0.95, 1.8, 1.7, 48, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf8a').multiplyScalar(1.15), side: THREE.DoubleSide }), 5);
    lamp.position.set(-8.6, FLOOR, -7.4);
    const books = new THREE.Group();
    ['#4a1d16', '#1d3a33', '#6b4a1e'].forEach((c, i) => { const b = new THREE.Mesh(new RoundedBoxGeometry(3.4 - i * 0.25, 0.46, 2.4 - i * 0.12, 2, 0.05), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.6, clearcoat: 0.2 })); b.position.y = 0.23 + i * 0.47; b.rotation.y = 0.2 - i * 0.22; b.castShadow = b.receiveShadow = true; const p = new THREE.Mesh(new THREE.BoxGeometry(3.3 - i * 0.25, 0.34, 2.42 - i * 0.12), new THREE.MeshStandardMaterial({ color: '#d9c7a0', roughness: 0.9 })); p.position.copy(b.position); p.position.z += 0.02; p.rotation.copy(b.rotation); books.add(b, p); });
    books.position.set(8.8, FLOOR, -6.2);
    g.add(rim, lamp, books);
  }
  if (w.place === 'arena' || w.place === 'circuit' || w.place === 'frost' || w.place === 'ember') floor.material.roughness = Math.min(0.9, w.floor.rough);
  return g;
}

/** Dust, light bits, snow or embers in the air. The movement is worked out on the graphics card. */
export function buildAir(w: World, time: { value: number }, count: number): THREE.Points {
  const r = random(97), pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) { const a = r() * 6.283, d = 2 + Math.sqrt(r()) * 15; pos.set([Math.cos(a) * d, r() * 12, Math.sin(a) * d], i * 3); seed[i] = r(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const [speed, size, color, sway] = { motes: [0.06, 26, '#ffe2b0', 0.8], bits: [0.9, 30, '#58cfff', 0.05], snow: [-0.65, 46, '#eafaff', 0.9], embers: [1.1, 44, '#ff8a36', 0.7] }[w.air] as [number, number, string, number];
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, c: { value: new THREE.Color(color).multiplyScalar(w.air === 'embers' ? 2.6 : w.air === 'bits' ? 1.7 : 0.75) } },
    vertexShader: `attribute float seed; uniform float uTime; varying float vA; void main(){ vec3 p = position; float y = mod(p.y + uTime * ${speed.toFixed(2)} * (.5 + seed), 12.); p.y = y - 1.6;
      p.x += sin(uTime * (.3 + seed) + seed * 40.) * ${sway.toFixed(2)}; p.z += cos(uTime * (.25 + seed * .6) + seed * 70.) * ${sway.toFixed(2)};
      vA = smoothstep(0., 1.5, y) * smoothstep(12., 8., y) * (${w.air === 'embers' ? '.5 + .5 * sin(uTime * 9. * seed + seed * 90.)' : '.45 + .55 * seed'});
      vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; gl_PointSize = ${size.toFixed(1)} * (.35 + seed) / -m.z * 2.2; }`,
    fragmentShader: `uniform vec3 c; varying float vA; void main(){ vec2 q = gl_PointCoord - .5; float a = ${w.air === 'bits' ? 'step(max(abs(q.x), abs(q.y)), .4)' : 'smoothstep(.5, .1, length(q))'}; gl_FragColor = vec4(c * a * vA, 1.); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; return pts;
}

/** Soft boxes of coloured light, only for what the polished surfaces reflect. */
export function reflectionRoom(w: World): THREE.Scene {
  const s = new THREE.Scene(); s.background = new THREE.Color(w.sky.low).multiplyScalar(0.8);
  const panel = (c: string, k: number, x: number, y: number, z: number, sx: number, sy: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(w.key.color, 14, 5, 9, 5, 5, 5); panel(w.back.color, 9, -7, 5, -8, 3, 9); panel(w.back.color, 7, 9, 4, -6, 2, 9); panel(w.key.color, 4, -9, 5, 5, 2, 8); panel(w.sky.glow, 5, 0, 1, -12, 22, 3);
  return s;
}
