/**
 * Shared pieces for the rooms around the 3D board: types, a small "kit" that
 * keeps track of everything it creates (so a room can be disposed in one
 * call), and the turned pedestal table every room puts the board on.
 */
import * as THREE from 'three';
import { turned } from '../spatialPieces';

export type RoomKind = 'library' | 'hall' | 'terrace' | 'studio';
export type RoomMood = 'night' | 'day';

export const ROOM_KINDS: RoomKind[] = ['library', 'hall', 'terrace', 'studio'];

export interface RoomLighting {
  exposure: number;
  /** The main light that casts the board's shadows. */
  key: string;
  keyIntensity: number;
  /** Strength of the reflections on the pieces. */
  env: number;
}

/** Where the camera starts: height and distance from the board, and the height it looks at. */
export interface CameraPreset {
  y: number;
  z: number;
  targetY: number;
}

export interface Room {
  group: THREE.Group;
  /** Rooms with a view worth seeing start lower; the default is steep enough to see every piece. */
  camera?: CameraPreset;
  fog: THREE.Fog;
  background: THREE.Color;
  lighting: RoomLighting;
  /**
   * Parts hung above the table (ceiling beams, a chandelier). The camera can orbit high above
   * the board, and from there they would hang between it and the board, so they hide while they
   * are in the way: as soon as the camera is above `y`, or, with `radius`, only while the line
   * from the camera to the board passes within `radius` of the room's centre at height `y`.
   */
  overhead?: { objects: THREE.Object3D[]; y: number; radius?: number }[];
  dispose: () => void;
}

export interface RoomOptions {
  /** A colour taken from the board theme; the studio backdrop is tinted with it. */
  tint?: string;
  /** Smaller pictures, for phones and the lower quality levels. */
  light?: boolean;
  /** Called when something that loads late (the terrace's view) has arrived and the room needs a redraw. */
  onChange?: () => void;
}

/** The floor of every room sits at this height; the board's top is at 0. */
export const FLOOR_Y = -5.6;
/** The surface of the table the board stands on. */
export const TABLE_TOP_Y = -0.275;

export function makeKit() {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const lights: THREE.Light[] = [];
  const instanced: THREE.InstancedMesh[] = [];

  const geo = <T extends THREE.BufferGeometry>(g: T): T => (geometries.push(g), g);
  const mat = <M extends THREE.Material>(m: M): M => (materials.push(m), m);
  const tex = <T extends THREE.Texture>(t: T): T => (textures.push(t), t);
  const std = (color: string, o: THREE.MeshStandardMaterialParameters = {}) =>
    mat(new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o }));
  const phys = (color: string, o: THREE.MeshPhysicalMaterialParameters = {}) =>
    mat(new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, ...o }));
  const basic = (color: string | number | THREE.Color, o: THREE.MeshBasicMaterialParameters = {}) =>
    mat(new THREE.MeshBasicMaterial({ color, ...o }));

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(geo(g), m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rotY = 0, parent: THREE.Object3D = group) => {
    const mesh = add(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
    mesh.rotation.y = rotY;
    return mesh;
  };
  const cyl = (rTop: number, rBottom: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 32, parent: THREE.Object3D = group) =>
    add(new THREE.CylinderGeometry(rTop, rBottom, h, seg), m, x, y, z, parent);
  const light = <L extends THREE.Light>(l: L): L => (lights.push(l), group.add(l), l);
  const track = (m: THREE.InstancedMesh) => (instanced.push(m), m);

  const dispose = () => {
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
    textures.forEach(t => t.dispose());
    instanced.forEach(m => m.dispose());
    lights.forEach(l => l.dispose());
  };
  return { group, geo, mat, tex, std, phys, basic, add, box, cyl, light, track, dispose };
}
export type Kit = ReturnType<typeof makeKit>;

/** An arch outline: `w` wide, `h` high, a semicircle on top. */
export function archShape(w: number, h: number): THREE.Shape {
  const r = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, h - r);
  s.absarc(0, h - r, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  return s;
}

/** A turned column (base, shaft, flared capital) `h` high and `r` thick. */
export function columnGeometry(h: number, r: number): THREE.BufferGeometry {
  return turned([
    [0, 0], [1.45 * r, 0], [1.5 * r, 0.1], [1.38 * r, 0.26], [1.1 * r, 0.36], [r, 0.5], [0.92 * r, h * 0.5],
    [0.86 * r, h - 0.9], [0.9 * r, h - 0.7], [1.25 * r, h - 0.45], [1.45 * r, h - 0.22], [1.5 * r, h - 0.1], [1.5 * r, h], [0, h],
  ], 40);
}

/**
 * A round pedestal table under the board: a turned top with a rounded edge on
 * a baluster stem and a flared foot. Returns nothing; everything is added to
 * the kit's group.
 */
export function pedestalTable(k: Kit, topMat: THREE.Material, stemMat: THREE.Material, opts: { radius?: number; inlay?: string; floorY?: number } = {}) {
  const R = opts.radius ?? 7.2;
  const floor = opts.floorY ?? FLOOR_Y;
  const top = k.add(turned([
    [0, -0.42], [R * 0.3, -0.42], [R * 0.9, -0.36], [R - 0.07, -0.28], [R, -0.12], [R - 0.07, -0.03], [R - 0.3, 0], [0, 0],
  ].map(([r, y]) => [r, y + TABLE_TOP_Y] as [number, number]), 96), topMat);
  top.receiveShadow = true;
  if (opts.inlay) {
    const felt = k.add(new THREE.CylinderGeometry(R - 0.8, R - 0.8, 0.04, 96), k.std(opts.inlay, { roughness: 1 }), 0, TABLE_TOP_Y + 0.02, 0);
    felt.receiveShadow = true;
  }
  const t = TABLE_TOP_Y - 0.42;
  k.add(turned([
    [0, floor], [2.9, floor], [2.88, floor + 0.12], [2.55, floor + 0.3], [1.5, floor + 0.6], [0.8, floor + 1.1], [0.62, floor + 1.8],
    [0.7, floor + 2.3], [0.52, floor + 2.8], [0.5, floor + 3.2], [0.66, floor + 3.7], [0.6, t - 0.4], [1.1, t - 0.12], [1.5, t], [0, t],
  ], 64), stemMat);
}

/** Starry sky points on the upper half of a sphere. */
export function stars(k: Kit, count: number, radius: number, seed: (n: number) => number) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = seed(i * 2) * Math.PI * 2;
    const e = Math.asin(0.04 + seed(i * 2 + 1) * 0.96);
    pos[i * 3] = Math.cos(e) * Math.cos(a) * radius;
    pos[i * 3 + 1] = Math.sin(e) * radius;
    pos[i * 3 + 2] = Math.cos(e) * Math.sin(a) * radius;
  }
  const g = k.geo(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(g, k.mat(new THREE.PointsMaterial({ color: '#ffffff', size: 0.45, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.85 })));
  k.group.add(points);
}
