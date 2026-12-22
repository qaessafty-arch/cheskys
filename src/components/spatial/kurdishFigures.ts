/**
 * The Kurdish chess set: a king with a turban, sceptre and khanjar, a queen in a coin headdress
 * and long coat, a scholar with a scroll, a rider on a rearing horse, a stone tower and a
 * spearman with a sun shield, after the carved figures in public/kurdish/pieces.
 *
 * The figures are sculpted offline (scripts/kurdish-set) and stored in public/kurdish/figures,
 * each in two weights: the full one for the high quality level and a light one for phones.
 * Every point carries how sheltered it is (dark in the folds) and whether it is gilded, and one
 * material turns that into carved wood and gold, so a figure is a single draw call.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { turned } from '../spatialPieces';

export type FigureDetail = 'full' | 'light';
export type FigureSet = Map<string, THREE.BufferGeometry>;
export const FIGURE_TYPES = ['k', 'q', 'b', 'n', 'r', 'p'] as const;
const PLINTH_TOP = 0.16;

/** Reads one sculpted figure. Layout: "KSET", counts, bounds, then positions, shelter, gilding, normals, triangles. */
export function decodeFigure(buffer: ArrayBuffer): THREE.BufferGeometry {
  const view = new DataView(buffer);
  if (buffer.byteLength < 36 || view.getUint32(0, false) !== 0x4b534554) throw new Error('Not a figure file');
  const points = view.getUint32(4, true);
  const triangles = view.getUint32(8, true);
  const lo = [12, 16, 20].map(o => view.getFloat32(o, true));
  const hi = [24, 28, 32].map(o => view.getFloat32(o, true));
  let at = 36;
  const take = (bytes: number) => { const part = buffer.slice(at, at + bytes); at += bytes; return part; };
  const q = new Uint16Array(take(points * 6));
  const shelter = new Uint8Array(take(points));
  const gild = new Uint8Array(take(points));
  const normal = new Int8Array(take(points * 3));
  at += (4 - ((points * 3) % 4)) % 4;
  const index = new Uint16Array(take(triangles * 6));

  const position = new Float32Array(points * 3);
  const normals = new Float32Array(points * 3);
  const carve = new Float32Array(points * 2);
  for (let i = 0; i < points; i++) {
    for (let j = 0; j < 3; j++) {
      position[i * 3 + j] = lo[j] + (q[i * 3 + j] / 65535) * (hi[j] - lo[j]);
      normals[i * 3 + j] = normal[i * 3 + j] / 127;
    }
    carve[i * 2] = shelter[i] / 255;
    carve[i * 2 + 1] = gild[i] / 255;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('carve', new THREE.BufferAttribute(carve, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** The turned plinth every figure stands on: a gilded line and a dark underside. */
function plinth(): THREE.BufferGeometry[] {
  const part = (g: THREE.BufferGeometry, shelter: number, gild: number) => {
    const n = g.attributes.position.count;
    const carve = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { carve[i * 2] = shelter; carve[i * 2 + 1] = gild; }
    g.setAttribute('carve', new THREE.BufferAttribute(carve, 2));
    g.deleteAttribute('uv');
    return g;
  };
  return [
    part(turned([[0, 0], [0.36, 0], [0.4, 0.02], [0.4, 0.05], [0.375, 0.078], [0.345, 0.09], [0.345, 0.115], [0.365, 0.135], [0.355, PLINTH_TOP], [0, PLINTH_TOP]], 40), 0.12, 0),
    part(new THREE.TorusGeometry(0.349, 0.011, 8, 40).rotateX(Math.PI / 2).translate(0, 0.102, 0), 0, 1),
  ];
}

/** A figure on its plinth, ready to stand on the board. */
export const mountFigure = (figure: THREE.BufferGeometry): THREE.BufferGeometry => mergeGeometries([figure, ...plinth()], false)!;

export const figureUrl = (type: string, detail: FigureDetail) => `/kurdish/figures/${type}${detail === 'light' ? '-light' : ''}.bin`;

const loading = new Map<FigureDetail, Promise<FigureSet>>();

/** Fetches the whole set in one weight. Kept for the life of the page; a failed download can be tried again. */
export function loadFigures(detail: FigureDetail): Promise<FigureSet> {
  let set = loading.get(detail);
  if (!set) {
    set = Promise.all(FIGURE_TYPES.map(async type => {
      const res = await fetch(figureUrl(type, detail));
      if (!res.ok) throw new Error(`Figure ${type}: ${res.status}`);
      return [type, mountFigure(decodeFigure(await res.arrayBuffer()))] as const;
    })).then(all => new Map<string, THREE.BufferGeometry>(all));
    set.catch(() => loading.delete(detail));
    loading.set(detail, set);
  }
  return set;
}

/** Carved wood with gilding: the material colour is the wood, the figure's own data adds the rest. */
export function figureMaterial(finish: { color: string; roughness: number; clearcoat: number; grain: number; gold: string }): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ color: finish.color, roughness: finish.roughness, metalness: 0, clearcoat: finish.clearcoat, clearcoatRoughness: 0.35 });
  const gold = { value: new THREE.Color(finish.gold) };
  const grain = { value: finish.grain };
  mat.onBeforeCompile = shader => {
    shader.uniforms.uGold = gold;
    shader.uniforms.uGrain = grain;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 carve;\nvarying vec2 vCarve;\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarve = carve;\nvAt = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGold;\nuniform float uGrain;\nvarying vec2 vCarve;\nvarying vec3 vAt;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gilt = smoothstep(0.36, 0.6, vCarve.y);
        float ring = length(vAt.xz + vec2(0.55, 0.3) + 0.035 * sin(vAt.yx * vec2(5.0, 9.0))) * 52.0;
        float fibre = 0.65 * (0.5 + 0.5 * sin(ring + 1.6 * sin(vAt.y * 4.0))) + 0.35 * (0.5 + 0.5 * sin(ring * 3.7 + vAt.y * 6.0));
        diffuseColor.rgb *= 1.0 - uGrain * fibre;
        diffuseColor.rgb = mix(diffuseColor.rgb, uGold, gilt);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.24, 0.17, 0.12), vCarve.x);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.34, gilt);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.8, gilt);');
  };
  mat.customProgramCacheKey = () => 'kurdish-figure';
  return mat;
}
