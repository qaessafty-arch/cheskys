// Plays chess event plans in the 3D scene, with the scene's own three.js objects.
// No lights are added (that would recompile every material mid-game): darkening and light are
// additive or translucent meshes on the board, side effects tint the shared piece materials, and
// piece reactions move the real piece meshes, which are put back exactly as they were afterwards.
// Every temporary geometry, material and texture is disposed when its effect ends.
import * as THREE from 'three';
import type { Cue, EdgePoint, FxPlan } from './plan';
import type { PieceKind, Side } from './types';

export interface SpatialFxHost {
  scene: THREE.Scene;
  squareToXZ: (sq: string) => [number, number];
  pieceAt: (sq: string) => THREE.Object3D | undefined;
  /** The shared materials of one side (body and trim). */
  sideMaterials: (side: Side) => THREE.Material[];
  /** A translucent copy of a piece, for echoes. */
  ghostPiece: (type: PieceKind, color: Side) => THREE.Object3D | null;
  addTicker: (fn: (now: number) => boolean) => void;
  /** Whether the board is still sliding this piece (its effect waits until it has landed). */
  isMoving: (obj: THREE.Object3D) => boolean;
  invalidate: () => void;
  /** Fewer particles on low quality. */
  particleScale: number;
  /** Decorative extras (particles); off with the 3D "effects" setting. */
  decorative: boolean;
}

interface Running {
  start: number;
  dur: number;
  hold: boolean;
  update: (t: number) => void;
  /** Remove temporary objects; restore what was changed. */
  dispose: () => void;
  done?: boolean;
  /** Waits for this before starting (a piece still sliding into place). */
  ready?: () => boolean;
  /** Runs once when the effect starts. */
  begin?: () => void;
  started?: boolean;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function basic(color: string, opacity: number, additive = true) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
}

let radialTex: THREE.Texture | null = null;
function radialTexture(): THREE.Texture {
  if (radialTex) return radialTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  radialTex = new THREE.CanvasTexture(c);
  return radialTex;
}

/** Saved transform of a real piece, restored when the effect group is cleared. */
interface Saved { obj: THREE.Object3D; pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3 }

export class SpatialFxPlayer {
  private groups = new Map<string, Running[]>();
  private saved = new Map<string, Map<THREE.Object3D, Saved>>();
  private materialSaves = new Map<string, Map<THREE.Material, { color?: THREE.Color; emissive?: THREE.Color; emissiveIntensity?: number; opacity: number; transparent: boolean }>>();
  private ticking = false;

  constructor(private host: SpatialFxHost) {}

  /** Number of effects running or holding (for tests). */
  get active() { let n = 0; this.groups.forEach(g => { n += g.length; }); return n; }

  private world(p: string | EdgePoint | 'center', y = 0.02): THREE.Vector3 {
    if (p === 'center') return new THREE.Vector3(0, y, 0);
    if (typeof p === 'object') {
      const [x] = this.host.squareToXZ('a1');
      const z = p.edge === 'bottom' ? this.host.squareToXZ('a1')[1] + 0.9 : this.host.squareToXZ('a8')[1] - 0.9;
      return new THREE.Vector3(x - 0.5 + p.file, y, z);
    }
    const [x, z] = this.host.squareToXZ(p);
    return new THREE.Vector3(x, y, z);
  }

  private save(group: string, obj: THREE.Object3D) {
    const map = this.saved.get(group) ?? new Map();
    this.saved.set(group, map);
    // the first effect on a piece records where it really stands
    for (const m of this.saved.values()) { const s = m.get(obj); if (s) { map.set(obj, s); return s; } }
    const s = { obj, pos: obj.position.clone(), rot: obj.rotation.clone(), scale: obj.scale.clone() };
    map.set(obj, s);
    return s;
  }

  private add(group: string, r: Running) {
    const list = this.groups.get(group) ?? [];
    list.push(r);
    this.groups.set(group, list);
    if (!this.ticking) {
      this.ticking = true;
      this.host.addTicker(now => this.tick(now));
    }
  }

  private tick(now: number): boolean {
    let animating = false;
    for (const list of this.groups.values()) {
      for (const r of list) {
        if (r.done) continue;
        if (!r.started) {
          if (now < r.start) { animating = true; continue; }
          if (r.ready && !r.ready()) { r.start = now; animating = true; continue; }
          r.started = true;
          r.begin?.();
        }
        const t = (now - r.start) / r.dur;
        r.update(clamp01(t));
        if (t >= 1) {
          r.done = true;
          if (!r.hold) r.dispose();
        } else animating = true;
      }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].done && !list[i].hold) list.splice(i, 1);
    }
    for (const [g, list] of this.groups) if (!list.length) this.groups.delete(g);
    if (!animating) this.ticking = false;
    return animating;
  }

  /** Ends and removes a group's effects, putting pieces and materials back. */
  clear(pred: (group: string) => boolean) {
    for (const [g, list] of this.groups) {
      if (!pred(g)) continue;
      list.forEach(r => { if (!r.done || r.hold) r.dispose(); });
      this.groups.delete(g);
    }
    for (const [g, map] of this.saved) {
      if (!pred(g)) continue;
      map.forEach(s => {
        // only restore if no remaining group still uses the piece
        const stillUsed = [...this.saved.entries()].some(([og, om]) => og !== g && !pred(og) && om.has(s.obj));
        if (!stillUsed) { s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.scale.copy(s.scale); }
      });
      this.saved.delete(g);
    }
    for (const [g, map] of this.materialSaves) {
      if (!pred(g)) continue;
      map.forEach((v, mat) => {
        const m = mat as THREE.MeshStandardMaterial;
        if (v.color && m.color) m.color.copy(v.color);
        if (v.emissive && m.emissive) m.emissive.copy(v.emissive);
        if (v.emissiveIntensity !== undefined) m.emissiveIntensity = v.emissiveIntensity;
        m.opacity = v.opacity;
        if (m.transparent !== v.transparent) { m.transparent = v.transparent; m.needsUpdate = true; }
      });
      this.materialSaves.delete(g);
    }
    this.host.invalidate();
  }

  dispose() { this.clear(() => true); }

  play(group: string, plan: FxPlan) {
    const t0 = performance.now();
    for (const cue of plan.cues) this.cue(group, cue, t0);
    this.host.invalidate();
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Vector3, flat = true) {
    const m = new THREE.Mesh(geo, mat);
    if (flat) m.rotation.x = -Math.PI / 2;
    m.position.copy(at);
    m.renderOrder = 5;
    this.host.scene.add(m);
    return m;
  }

  private disposer(...objs: THREE.Mesh[]) {
    return () => objs.forEach(o => { o.removeFromParent(); o.geometry.dispose(); (o.material as THREE.Material).dispose(); });
  }

  private cue(group: string, c: Cue, t0: number) {
    const start = t0 + c.start;
    const hold = 'hold' in c && !!c.hold;
    switch (c.kind) {
      case 'pulse': {
        const rings = Array.from({ length: c.rings ?? 2 }, () => this.mesh(new THREE.RingGeometry(0.36, 0.44, 48), basic(c.color, 0), this.world(c.square, 0.012)));
        this.add(group, { start, dur: c.dur, hold: false, update: t => rings.forEach((r, i) => { const k = clamp01(t * 1.25 - i * 0.18); r.scale.setScalar(0.6 + easeOut(k) * 1.1); (r.material as THREE.MeshBasicMaterial).opacity = k <= 0 ? 0 : 0.9 * (1 - k); }), dispose: this.disposer(...rings) });
        return;
      }
      case 'glow': {
        const tiles = c.squares.map(sq => this.mesh(new THREE.PlaneGeometry(0.96, 0.96), basic(c.color, 0), this.world(sq, 0.006)));
        this.add(group, { start, dur: c.dur, hold, update: t => tiles.forEach(m => { (m.material as THREE.MeshBasicMaterial).opacity = hold ? 0.45 * easeOut(Math.min(1, t * 2)) : 0.5 * Math.sin(Math.PI * t); }), dispose: this.disposer(...tiles) });
        return;
      }
      case 'wave':
      case 'trail': {
        const a = this.world(c.from, 0.05), b = this.world(c.to, 0.05);
        const len = a.distanceTo(b);
        const geo = new THREE.PlaneGeometry(1, c.kind === 'wave' ? 0.09 : 0.18);
        geo.translate(0.5, 0, 0);
        const m = this.mesh(geo, basic(c.color, 0), a);
        m.rotation.set(-Math.PI / 2, 0, -Math.atan2(b.z - a.z, b.x - a.x));
        this.add(group, { start, dur: c.dur, hold: false, update: t => { m.scale.set(Math.max(0.001, len * easeOut(Math.min(1, t * 1.8))), 1, 1); (m.material as THREE.MeshBasicMaterial).opacity = 0.95 * (t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45); }, dispose: this.disposer(m) });
        return;
      }
      case 'ripple': {
        const m = this.mesh(new THREE.RingGeometry(0.9, 1, 72), basic(c.color, 0), this.world(c.origin, 0.015));
        const s = Math.min(0.9, c.strength ?? 0.6);
        this.add(group, { start, dur: c.dur, hold: false, update: t => { m.scale.setScalar(0.05 + easeOut(t) * 7); (m.material as THREE.MeshBasicMaterial).opacity = s * (1 - t); }, dispose: this.disposer(m) });
        return;
      }
      case 'shade': {
        // a dark, translucent sheet just over the board surface, under the pieces' bases
        const m = this.mesh(new THREE.PlaneGeometry(11, 11), basic(c.color, 0, false), new THREE.Vector3(0, 0.004, 0));
        this.add(group, { start, dur: c.dur, hold, update: t => { (m.material as THREE.MeshBasicMaterial).opacity = c.level * 0.9 * (hold ? easeOut(t) : Math.sin(Math.PI * t)); }, dispose: this.disposer(m) });
        return;
      }
      case 'light': {
        const mat = new THREE.MeshBasicMaterial({ color: c.color, map: radialTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
        const m = this.mesh(new THREE.PlaneGeometry(1, 1), mat, this.world(c.origin, 0.02));
        this.add(group, { start, dur: c.dur, hold, update: t => { m.scale.setScalar(0.5 + easeOut(t) * 14); mat.opacity = hold ? 0.75 * (t < 0.45 ? t / 0.45 : 1 - 0.55 * (t - 0.45) / 0.55) : 0.75 * Math.sin(Math.PI * t); },
          dispose: () => { m.removeFromParent(); m.geometry.dispose(); mat.dispose(); } }); // the shared gradient texture stays
        return;
      }
      case 'impact': {
        const flash = new THREE.MeshBasicMaterial({ color: c.color, map: radialTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
        const disc = this.mesh(new THREE.PlaneGeometry(1, 1), flash, this.world(c.square, 0.6), false);
        disc.lookAt(disc.position.clone().add(new THREE.Vector3(0, 0.3, 1)));
        const ring = this.mesh(new THREE.RingGeometry(0.4, 0.5, 48), basic(c.color, 0), this.world(c.square, 0.02));
        this.add(group, { start, dur: c.dur, hold: false, update: t => { disc.scale.setScalar(0.4 + t * 2.6); flash.opacity = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85; ring.scale.setScalar(1 + easeOut(t) * 2); (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t); },
          dispose: () => { disc.removeFromParent(); disc.geometry.dispose(); flash.dispose(); this.disposer(ring)(); } });
        return;
      }
      case 'shield': {
        const m = this.mesh(new THREE.TorusGeometry(0.55, 0.025, 8, 48, Math.PI * 1.2), basic(c.color, 0), this.world(c.square, 0.35));
        this.add(group, { start, dur: c.dur, hold: false, update: t => { m.rotation.z = -1.5 + t * 3; m.scale.setScalar(0.7 + 0.4 * easeOut(t)); (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.sin(Math.PI * t); }, dispose: this.disposer(m) });
        return;
      }
      case 'ghost': {
        if (!this.host.decorative) return;
        this.particles(group, c.square, c.style, c.piece.color, c.color, start, c.dur);
        return;
      }
      case 'echo': {
        const ghosts: THREE.Object3D[] = [];
        c.pieces.forEach(p => {
          const g = this.host.ghostPiece(p.type, p.color);
          if (!g) return;
          g.position.copy(this.world(p.square, 0));
          g.visible = false;
          this.host.scene.add(g);
          ghosts.push(g);
        });
        this.add(group, { start, dur: c.dur, hold: false,
          update: t => ghosts.forEach((g, i) => { const k = clamp01(t * 1.3 - i * 0.08); g.visible = k > 0 && k < 1; g.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m) m.opacity = 0.32 * Math.sin(Math.PI * k); }); }),
          dispose: () => ghosts.forEach(g => { g.removeFromParent(); g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).dispose(); }); }) });
        return;
      }
      case 'piece': {
        const obj = this.host.pieceAt(c.square);
        if (!obj) return;
        const base = { pos: new THREE.Vector3(), rot: new THREE.Euler(), scale: new THREE.Vector3() };
        let dir = new THREE.Vector3();
        // Captured when the effect starts, once the piece has landed: the board's own slide is never fought.
        const begin = () => {
          const s = this.save(group, obj);
          base.pos.copy(s.pos); base.rot.copy(s.rot); base.scale.copy(s.scale);
          if (c.toward) {
            const to = this.world(c.toward, 0);
            dir = to.sub(new THREE.Vector3(base.pos.x, 0, base.pos.z));
            const len = dir.length();
            dir.setLength(Math.max(0, Math.min(0.6, len - 0.4))); // stops short: no capture is shown
          }
        };
        const set = (dx: number, dy: number, dz: number, rx: number, rz: number, sc: number, sy = 1) => {
          obj.position.set(base.pos.x + dx, base.pos.y + dy, base.pos.z + dz);
          obj.rotation.set(base.rot.x + rx, base.rot.y, base.rot.z + rz);
          obj.scale.set(base.scale.x * sc, base.scale.y * sc * sy, base.scale.z * sc);
        };
        const update = (t: number) => {
          const e = easeInOut(t);
          switch (c.effect) {
            case 'shake': set(Math.sin(t * Math.PI * 8) * 0.06 * (1 - t), 0, 0, 0, Math.sin(t * Math.PI * 8) * 0.07 * (1 - t), 1); break;
            case 'shatter': set(0, -0.05 * e, 0, 0, 0, 1 - 0.62 * e); break;
            case 'fall': set(0.25 * e, 0, 0.1 * e, 0, -1.45 * (t < 0.25 ? t * 0.3 : easeOut((t - 0.25) / 0.75)), 1); break;
            case 'topple': set(0, 0, 0.2 * e, 1.1 * e, 0, 1); break;
            case 'bow': set(0, -0.04 * e, 0.05 * e, 0.22 * e, 0, 1 - 0.07 * e); break;
            case 'lower': set(0, -0.08 * e, 0, 0, 0, 1 - 0.09 * e); break;
            case 'approach': set(dir.x * e, 0.05 * Math.sin(Math.PI * t), dir.z * e, 0, 0, 1); break;
            case 'pause': set(dir.x * (1 - e), 0, dir.z * (1 - e), 0, 0, 1); break;
            case 'castle': set(0, 0.18 * Math.sin(Math.PI * t), 0, 0, 0, 1); break;
            case 'materialize-q': set(0, 0, 0, 0, 0, 0.2 + 0.8 * easeOut(t) + 0.15 * Math.sin(Math.PI * t)); obj.rotation.y = base.rot.y + (1 - easeOut(t)) * Math.PI * 2; break;
            case 'materialize-r': set(0, -0.6 * (1 - easeOut(t)), 0, 0, 0, 1, 0.2 + 0.8 * easeOut(t)); break;
            case 'materialize-b': set(0, 0, 0, 0, 0, 1, Math.max(0.02, easeOut(t))); break;
            case 'materialize-n': set(0, 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.2)), 0, -0.3 * Math.sin(Math.PI * t), 0, 0.3 + 0.7 * easeOut(t)); break;
          }
        };
        const restoreAtEnd = !c.hold;
        this.add(group, { start, dur: c.dur, hold: !!c.hold, ready: () => !this.host.isMoving(obj) && obj.visible, begin, update, dispose: () => {
          if (restoreAtEnd && this.saved.get(group)?.has(obj)) { obj.position.copy(base.pos); obj.rotation.copy(base.rot); obj.scale.copy(base.scale); }
        } });
        if (c.effect === 'shatter' && this.host.decorative) {
          const side = (obj.userData.color as Side) ?? 'w';
          this.particles(group, c.square, 'fragment', side, '#9AD4FF', start, c.dur, 1.6);
        }
        return;
      }
      case 'side': {
        const mats = this.host.sideMaterials(c.side);
        const saves = this.materialSaves.get(group) ?? new Map();
        this.materialSaves.set(group, saves);
        mats.forEach(m => {
          if (saves.has(m)) return;
          // the first group to touch a material keeps its true original
          for (const other of this.materialSaves.values()) { const v = other.get(m); if (v) { saves.set(m, v); return; } }
          const sm = m as THREE.MeshStandardMaterial;
          saves.set(m, { color: sm.color?.clone(), emissive: sm.emissive?.clone(), emissiveIntensity: sm.emissiveIntensity, opacity: sm.opacity, transparent: sm.transparent });
        });
        const tint = new THREE.Color(c.color ?? '#ffffff');
        const fadeTo = c.effect === 'offline' ? 0.42 : c.effect === 'fade' ? 0.55 : 1;
        if (fadeTo < 1) mats.forEach(m => { if (!m.transparent) { m.transparent = true; m.needsUpdate = true; } });
        this.add(group, { start, dur: c.dur, hold, update: t => {
          const e = easeOut(t);
          mats.forEach(m => {
            const sm = m as THREE.MeshStandardMaterial;
            const orig = saves.get(m)!;
            if (c.effect === 'dim' && orig.color) sm.color.copy(orig.color).multiplyScalar(1 - 0.45 * e);
            if (c.effect === 'offline' && orig.color) sm.color.copy(orig.color).lerp(new THREE.Color('#7c7c7c'), 0.7 * e);
            if (fadeTo < 1) sm.opacity = 1 - (1 - fadeTo) * e;
            if ((c.effect === 'glow' || c.effect === 'shimmer') && sm.emissive) {
              sm.emissive.copy(tint);
              sm.emissiveIntensity = c.effect === 'shimmer' ? 0.55 * Math.sin(Math.PI * t) + (hold ? 0.18 * t : 0) : 0.28 * (hold ? e : Math.sin(Math.PI * t));
            }
          });
        }, dispose: () => { if (!hold) this.restoreMaterials(group, mats); } });
        return;
      }
      default:
        return; // titles, banners and counters are drawn by the DOM overlay
    }
  }

  private restoreMaterials(group: string, mats: THREE.Material[]) {
    const saves = this.materialSaves.get(group);
    if (!saves) return;
    mats.forEach(m => {
      const v = saves.get(m);
      if (!v) return;
      const sm = m as THREE.MeshStandardMaterial;
      if (v.color && sm.color) sm.color.copy(v.color);
      if (v.emissive && sm.emissive) sm.emissive.copy(v.emissive);
      if (v.emissiveIntensity !== undefined) sm.emissiveIntensity = v.emissiveIntensity;
      sm.opacity = v.opacity;
      if (sm.transparent !== v.transparent) { sm.transparent = v.transparent; sm.needsUpdate = true; }
      saves.delete(m);
    });
  }

  /** Pieces of a captured or shattered piece: few for a pawn, many heavy ones for a rook. */
  private particles(group: string, square: string, style: string, side: Side, color: string, start: number, dur: number, scale = 1) {
    const base = { pop: 4, jolt: 5, fragment: 7, crumble: 9, dissolve: 12 }[style] ?? 5;
    const n = Math.max(2, Math.round(base * this.host.particleScale * scale));
    const heavy = style === 'crumble';
    const rise = style === 'dissolve';
    const geo = heavy ? new THREE.BoxGeometry(0.11, 0.11, 0.11) : new THREE.TetrahedronGeometry(rise ? 0.04 : 0.07);
    const mat = rise ? basic(color, 1) : new THREE.MeshStandardMaterial({ color: side === 'w' ? '#e9dfcc' : '#2c2722', roughness: 0.6, transparent: true, opacity: 1 });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false;
    this.host.scene.add(mesh);
    const at = this.world(square, 0.35);
    const parts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = heavy ? 0.6 + Math.random() * 0.5 : 0.9 + Math.random() * 0.9;
      return { v: new THREE.Vector3(Math.cos(a) * sp, rise ? 1.4 + Math.random() : 1 + Math.random() * 1.4, Math.sin(a) * sp), r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6) };
    });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const secs = dur / 1000;
    this.add(group, { start, dur, hold: false, update: t => {
      const s = t * secs;
      parts.forEach((pt, i) => {
        const g = rise ? 0 : heavy ? 9 : 6;
        p.set(at.x + pt.v.x * s, Math.max(0.03, at.y + pt.v.y * s - 0.5 * g * s * s), at.z + pt.v.z * s);
        if (rise) { p.x = at.x + Math.cos(i + t * 6) * 0.3 * t; p.z = at.z + Math.sin(i + t * 6) * 0.3 * t; }
        e.set(pt.r.x * s, pt.r.y * s, pt.r.z * s);
        q.setFromEuler(e);
        sc.setScalar(1 - t * (rise ? 0.9 : 0.5));
        m4.compose(p, q, sc);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      (mat as THREE.Material & { opacity: number }).opacity = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    }, dispose: () => { mesh.removeFromParent(); geo.dispose(); mat.dispose(); mesh.dispose(); } });
  }
}
