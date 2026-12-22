import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pieceParts, PiecePart } from '../spatialPieces';

/**
 * One piece as two geometries: its body, and its trim (inlays, the felt underside) carrying vertex
 * colours. The parts the piece is modelled from stay as they were; they are only welded, so a
 * queen is two draw calls instead of a dozen.
 */
export interface MergedPiece { body: THREE.BufferGeometry; /** The Kurdish figures carry their gilding in the body. */ trim?: THREE.BufferGeometry }

const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const out = g.index ? g.toNonIndexed() : g.clone();
  // keep only the attributes every part shares
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(name)) out.deleteAttribute(name);
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((out.attributes.position.count) * 2), 2));
  return out;
};

export function mergePiece(parts: PiecePart[], colors: { accent: THREE.Color; felt: THREE.Color }): Required<MergedPiece> {
  const bodyParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  for (const { geo, slot } of parts) {
    const g = plain(geo);
    if (slot === 'body') { bodyParts.push(g); continue; }
    const c = slot === 'felt' ? colors.felt : colors.accent;
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    trimParts.push(g);
  }
  return { body: mergeGeometries(bodyParts, false)!, trim: mergeGeometries(trimParts, false)! };
}

export { pieceParts };

/* ------------------------------------------------------------------ *
 * Contact shadows: a soft dark pool under every piece, drawn in one call
 * ------------------------------------------------------------------ */

function poolTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.38)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ContactShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly tex = poolTexture();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  constructor(capacity = 40, opacity = 0.5) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, color: '#000000', transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  /** Places one pool under each object (x/z of the piece, flat on the board). */
  sync(objects: Iterable<THREE.Object3D>) {
    let i = 0;
    for (const o of objects) {
      if (i >= this.mesh.instanceMatrix.count) break;
      const lifted = Math.max(0, o.position.y);
      const s = 1.08 + lifted * 0.5;
      this.m.compose(new THREE.Vector3(o.position.x, 0.003, o.position.z), this.q, new THREE.Vector3(s, s, 1));
      this.mesh.setMatrixAt(i++, this.m);
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.tex.dispose(); this.mesh.dispose(); }
}
