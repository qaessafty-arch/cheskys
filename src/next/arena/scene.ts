import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Chess } from 'chess.js';
import { occupancyFromBoard, planTransition, type Occupancy } from '../../components/spatial/movePlan';
import { ContactShadows, mergePiece } from '../../components/spatial/pieceMesh';
import { AdaptiveQuality, type QualityLevel } from '../../components/spatial/quality';
import { pieceParts } from '../../components/spatialPieces';
import type { Point } from './homography';
import { surface } from './materials';
import { FILES, buildAir, buildBoard, buildStage, place, reflectionRoom } from './stage';
import type { World } from './worlds';
import type { SpatialFxHost } from '../../fx/spatialFx';

type Side = 'w' | 'b';
export interface Marks { from: string | null; targets: { square: string; capture: boolean }[]; last: string[]; check: string | null; points: string[]; planned: string[]; arrows: { from: string; to: string }[] }
interface Piece { group: THREE.Group; ghost: THREE.Object3D | null; type: string; color: Side; square: string }
/** Pieces of another make than the world's own carved stone, such as the Kurdish figures. */
export interface Cast { bodies: Map<string, THREE.BufferGeometry>; skin: Record<Side, THREE.MeshPhysicalMaterial>; scale: number; yaw: (type: string, side: Side) => number }
export type View = 'player' | 'opponent' | 'top' | 'side' | 'close';
interface Options {
  cast?: Cast;
  /** The camera may go all the way round. */
  free?: boolean;
  /** Off: taken pieces just leave. Read at every capture. */
  shatters?: () => boolean;
  world: World; level: QualityLevel; auto: boolean; reduced: boolean; side: Side; onQuad: (corners: [Point, Point, Point, Point]) => void; onLost: () => void;
}

const SCALE = 0.9;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t: number) => 1 - (1 - t) ** 3;
const PIXELS: Record<QualityLevel, number> = { low: 1, medium: 1.5, high: 2 };

/** The 3D board. It draws the position it is given and says which square is where; it knows no rules. */
export class ArenaScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.5, 220);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private time = { value: 0 };
  private shapes = new Map<string, { body: THREE.BufferGeometry; trim: THREE.BufferGeometry }>();
  private skin: Record<Side, THREE.MeshPhysicalMaterial>;
  private trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  private pieces = new Map<string, Piece>();
  private live = new Set<THREE.Object3D>();
  private below = new THREE.Group();
  private marks = new THREE.Group();
  /** Rings and splinters: gone when the position jumps. */
  private loose = new THREE.Group();
  private pools = new ContactShadows(40, 0.62);
  private key: THREE.DirectionalLight;
  private flash = new THREE.PointLight('#ffffff', 0, 9, 1.6);
  private env: THREE.Texture;
  private now: Occupancy | null = null;
  private jobs: ((t: number) => boolean)[] = [];
  /** Effects from outside. They go on when the position jumps. */
  private guests: ((t: number) => boolean)[] = [];
  private moving = new Set<THREE.Object3D>();
  private ghosts: THREE.Material[] = [];
  private view = { yaw: 0, pitch: 0, zoom: 1 };
  private goal = { yaw: 0, pitch: 0, zoom: 1 };
  private shake = 0;
  private size = { w: 1, h: 1 };
  private raf = 0;
  private before = 0;
  private drawnAt = 0;
  private dirty = true;
  private seen = true;
  private lost = false;
  private quality: AdaptiveQuality;
  private ray = new THREE.Raycaster();
  private held: Piece | null = null;
  private spin = 0;
  private base = { distance: 20, pitch: 0.9 };
  level: QualityLevel;

  constructor(private canvas: HTMLCanvasElement, private o: Options) {
    const w = o.world;
    this.level = o.level; this.quality = new AdaptiveQuality(o.level);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: o.level !== 'high', powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = w.exposure;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap; this.renderer.shadowMap.enabled = o.level !== 'low';
    this.scene.fog = new THREE.Fog(w.sky.low, 40, 95);
    const pm = new THREE.PMREMGenerator(this.renderer);
    const room = reflectionRoom(w); this.env = pm.fromScene(room, 0.02).texture; this.scene.environment = this.env; this.scene.environmentIntensity = w.env;
    pm.dispose(); disposeTree(room);

    this.scene.add(new THREE.HemisphereLight(w.fill.sky, w.fill.ground, w.fill.power));
    const key = this.key = new THREE.DirectionalLight(w.key.color, w.key.power); key.position.set(...w.key.from); key.castShadow = o.level !== 'low';
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 }); key.shadow.mapSize.setScalar(o.level === 'high' ? 2048 : 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
    const back = new THREE.DirectionalLight(w.back.color, w.back.power); back.position.set(-5, 5, -9);
    const front = new THREE.DirectionalLight(w.key.color, w.key.power * 0.16); front.position.set(2, 4, 10);
    this.scene.add(key, back, front, this.flash);

    this.skin = o.cast?.skin ?? { w: surface(w.white, this.time, { seed: 1 }), b: surface(w.black, this.time, { seed: 8 }) };
    this.below.scale.y = -1; this.below.position.y = -0.16;
    this.scene.add(buildStage(w, this.time, o.level !== 'low'), buildBoard(w, this.time, o.level === 'high'), this.below, this.marks, this.loose, this.pools.mesh);
    if (!o.reduced) this.scene.add(buildAir(w, this.time, { low: 60, medium: 180, high: 420 }[o.level]));
    this.pools.mesh.renderOrder = 2;

    if (o.level === 'high') {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, target);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), w.bloom, 0.5, 1.1);
      this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    }
    this.setSide(o.side, true);
    if (!o.reduced) { this.view.yaw += 0.55; this.view.pitch = -0.3; this.view.zoom = 1.35; }
    canvas.addEventListener('webglcontextlost', this.contextLost);
    this.raf = requestAnimationFrame(this.tick);
  }

  private contextLost = (e: Event) => { e.preventDefault(); this.lost = true; this.o.onLost(); };

  private shape(type: string): { body: THREE.BufferGeometry; trim?: THREE.BufferGeometry } {
    const own = this.o.cast?.bodies.get(type); if (own) return { body: own };
    let s = this.shapes.get(type);
    if (!s) { s = mergePiece(pieceParts(type), { accent: new THREE.Color(this.o.world.edge), felt: new THREE.Color('#0c0a08') }); this.shapes.set(type, s); }
    return s;
  }

  private spawn(square: string, type: string, color: Side): Piece {
    const { body, trim } = this.shape(type), group = new THREE.Group(), [x, z] = place(square);
    const main = new THREE.Mesh(body, this.skin[color]); main.castShadow = true; main.receiveShadow = true;
    group.add(main); if (trim) group.add(new THREE.Mesh(trim, this.trim)); group.position.set(x, 0, z); group.scale.setScalar(this.scale);
    group.rotation.y = this.o.cast ? this.o.cast.yaw(type, color) : type === 'n' ? (color === 'w' ? -Math.PI / 5 : Math.PI + Math.PI / 5) : 0;
    let ghost: THREE.Object3D | null = null;
    if (this.level === 'high' && this.o.world.polish > 0) { ghost = new THREE.Mesh(body, this.skin[color]); this.below.add(ghost); }
    this.scene.add(group); this.live.add(group);
    const p: Piece = { group, ghost, type, color, square }; group.userData.piece = p; return p;
  }
  private get scale() { return this.o.cast?.scale ?? SCALE; }
  private remove(p: Piece) { p.group.removeFromParent(); p.ghost?.removeFromParent(); this.live.delete(p.group); }

  /** Runs `step` with 0 to 1 over `ms`; `end` always happens. */
  private play(ms: number, step: (t: number) => void, end?: () => void, delay = 0) {
    const start = performance.now() + delay;
    this.jobs.push(now => { if (now < start) return true; const t = Math.min(1, (now - start) / ms); step(t); if (t >= 1) end?.(); return t < 1; });
    this.dirty = true;
  }

  setPosition(fen: string) {
    const next = occupancyFromBoard(new Chess(fen).board()), prev = this.now; this.now = next;
    const plan = prev && planTransition(prev, next);
    if (!prev || !plan || plan.snap) {
      this.jobs = []; this.moving.clear(); this.flash.intensity = 0; this.spin = 0; [...this.loose.children].forEach(x => { (x as THREE.Mesh).geometry.dispose(); x.removeFromParent(); });
      this.live.forEach(g => this.remove(g.userData.piece)); this.pieces.clear();
      next.forEach((v, sq) => this.pieces.set(sq, this.spawn(sq, v.type, v.color)));
      if (!prev && !this.o.reduced) this.enter();
      this.dirty = true; return;
    }
    const taken = plan.captures.map(sq => { const p = this.pieces.get(sq)!; this.pieces.delete(sq); return p; }).filter(Boolean);
    const trips = [...plan.slides, ...plan.promotions].map(m => { const p = this.pieces.get(m.from)!; this.pieces.delete(m.from); return { p, to: m.to, becomes: plan.promotions.some(x => x.to === m.to) ? next.get(m.to)! : null }; }).filter(t => t.p);
    let wait = 0;
    trips.forEach(({ p, to, becomes }, i) => {
      p.square = to; this.pieces.set(to, p);
      const [x, z] = place(to), a = p.group.position.clone(), b = new THREE.Vector3(x, 0, z), far = Math.hypot(b.x - a.x, b.z - a.z);
      const ms = this.o.reduced ? 1 : p === this.held ? 90 : Math.min(620, 230 + 75 * far) + (p.type === 'n' ? 90 : 0), lift = p.type === 'n' || (trips.length > 1 && p.type === 'r') ? 1.25 : 0.1 + far * 0.02;
      if (!i) wait = ms;
      this.moving.add(p.group);
      const yaw = p.group.rotation.y, way = new THREE.Vector3(b.z - a.z, 0, -(b.x - a.x)).normalize();
      this.play(ms, t => {
        const k = ease(t); p.group.position.lerpVectors(a, b, k); p.group.position.y = a.y * (1 - k) + Math.sin(Math.PI * k) * lift;
        p.group.quaternion.setFromAxisAngle(way, Math.sin(Math.PI * 2 * t) * -0.1).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)));
      }, () => {
        p.group.rotation.set(0, yaw, 0); this.moving.delete(p.group);
        if (becomes) { this.remove(p); const q = this.spawn(to, becomes.type, becomes.color); this.pieces.set(to, q); this.rise(q); this.ring(to, this.o.world.accent, 2.4); }
        else if (!this.o.reduced && !taken.length) this.ring(to, this.o.world.edge, 0.9, 0.5);
      });
    });
    this.held = null;
    taken.forEach(p => { if (this.o.reduced) this.remove(p); else if (this.o.shatters?.() === false) this.play(200, t => p.group.scale.setScalar(Math.max(0.001, this.scale * (1 - t))), () => this.remove(p), Math.max(0, wait * 0.6)); else this.shatter(p, Math.max(0, wait * 0.72)); });
    plan.appears.forEach(sq => { const v = next.get(sq)!; const p = this.spawn(sq, v.type, v.color); this.pieces.set(sq, p); this.rise(p); });
    this.dirty = true;
  }

  /** The armies come up out of the board, from the back. */
  private enter() {
    this.pieces.forEach(p => { p.group.scale.setScalar(0.001); const [x, z] = place(p.square); this.play(520, t => { p.group.scale.setScalar(Math.max(0.001, this.scale * out(t))); p.group.position.y = (1 - out(t)) * 1.6; }, undefined, 250 + Math.abs(x) * 45 + (4 - Math.abs(z)) * 90); });
  }
  private rise(p: Piece) { p.group.scale.setScalar(0.001); this.play(this.o.reduced ? 1 : 380, t => p.group.scale.setScalar(Math.max(0.001, this.scale * out(t)))); }

  /** A ring of light running out from a square. */
  private ring(square: string, color: string, power: number, grow = 1) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.46, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const [x, z] = place(square); m.position.set(x, 0.02, z); m.renderOrder = 3; this.loose.add(m);
    this.play(520, t => { m.scale.setScalar(1 + out(t) * 1.7 * grow); m.material.opacity = 1 - t; }, () => disposeTree(m));
  }

  /** The taken piece breaks into pieces of its own stone. */
  private shatter(p: Piece, delay: number) {
    const n = { low: 14, medium: 30, high: 64 }[this.level], tall = { p: 0.8, n: 1, b: 1.2, r: 0.9, q: 1.2, k: 1.4 }[p.type] ?? 1;
    const bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.12), this.skin[p.color], n); bits.castShadow = true; bits.visible = false; bits.frustumCulled = false; this.loose.add(bits);
    const [x, z] = place(p.square), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
    const parts = Array.from({ length: n }, () => { const a = Math.random() * 6.283, h = Math.random() * tall, r = 0.24 * Math.random(), f = 1.2 + Math.random() * 3.4; return { x: x + Math.cos(a) * r, y: h, z: z + Math.sin(a) * r, vx: Math.cos(a) * f, vy: 1.2 + Math.random() * 3.6, vz: Math.sin(a) * f, k: 0.4 + Math.random() * 1.1, turn: Math.random() * 14 }; });
    this.play(1250, t => {
      if (!bits.visible) { bits.visible = true; this.remove(p); this.ring(p.square, this.o.world.edge, 2.6, 1.3); this.shake = 0.13; this.flash.color.set(this.o.world.edge); this.flash.position.set(x, 0.9, z); }
      this.flash.intensity = 26 * Math.max(0, 1 - t * 3.4); const sec = t * 1.25;
      parts.forEach((b, i) => { const ground = b.y + b.vy * sec - 5.4 * sec * sec; v.set(b.x + b.vx * sec * (1 - 0.3 * t), Math.max(0.03, ground), b.z + b.vz * sec * (1 - 0.3 * t)); e.set(b.turn * sec, b.turn * 0.7 * sec, 0); s.setScalar(b.k * (1 - ease(Math.max(0, t * 1.6 - 0.6)))); bits.setMatrixAt(i, m.compose(v, q.setFromEuler(e), s)); });
      bits.instanceMatrix.needsUpdate = true;
    }, () => { this.flash.intensity = 0; bits.removeFromParent(); bits.geometry.dispose(); bits.dispose(); }, delay);
  }

  /** The beaten king falls and the camera circles the board once. */
  mate(loser: Side) {
    const king = [...this.pieces.values()].find(p => p.type === 'k' && p.color === loser); if (!king) return;
    const g = king.group, start = g.rotation.clone(), side = king.group.position.x > 0 ? 1 : -1;
    this.play(this.o.reduced ? 1 : 900, t => { const k = t < 0.72 ? (t / 0.72) ** 2.4 : 1 - Math.sin(((t - 0.72) / 0.28) * Math.PI) * 0.06; g.rotation.set(start.x, start.y, side * k * 1.42); g.position.y = 0.26 * k; }, () => { this.ring(king.square, '#ff4b3a', 3, 2); this.shake = this.o.reduced ? 0 : 0.1; }, this.o.reduced ? 0 : 700);
    this.orbit(500);
  }
  /** The camera goes slowly round the board and comes back. */
  orbit(delay = 0) {
    if (this.o.reduced) return;
    this.play(5200, t => { this.spin = Math.sin(Math.min(1, t) * Math.PI) * 0.55; const k = Math.sin(t * Math.PI); this.goal.zoom = 1 + 0.1 * k; this.goal.pitch = -0.38 * k; }, () => { this.spin = 0; this.goal.zoom = 1; this.goal.pitch = 0; }, delay);
  }

  setMarks(m: Marks) {
    disposeTree(this.marks, true); const w = this.o.world;
    const tile = (sq: string, color: string, power: number, opacity: number) => { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.97, 0.97).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), transparent: true, opacity, depthWrite: false })); const [x, z] = place(sq); t.position.set(x, 0.006, z); t.renderOrder = 2; this.marks.add(t); };
    const outline = (sq: string, color: string, power: number, r0: number, r1: number, seg = 48, turn = 0) => { const t = new THREE.Mesh(new THREE.RingGeometry(r0, r1, seg).rotateX(-Math.PI / 2).rotateY(turn), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), transparent: true, opacity: 0.95, depthWrite: false })); const [x, z] = place(sq); t.position.set(x, 0.012, z); t.renderOrder = 3; this.marks.add(t); return t; };
    m.last.forEach(sq => tile(sq, w.last, 0.9, 0.4));
    m.planned.forEach(sq => { tile(sq, '#e5484d', 0.9, 0.45); outline(sq, '#ff6b6b', 1.4, 0.63, 0.68, 4, Math.PI / 4); });
    m.points.forEach(sq => { tile(sq, w.accent, 0.8, 0.3); outline(sq, w.accent, 1.5, 0.62, 0.68, 4, Math.PI / 4); });
    if (m.from) { tile(m.from, w.accent, 1, 0.42); outline(m.from, w.accent, 2, 0.63, 0.68, 4, Math.PI / 4); }
    m.targets.forEach(t => (t.capture ? outline(t.square, '#ff6a4a', 1.9, 0.4, 0.47) : outline(t.square, w.accent, 1.7, 0.001, 0.13)));
    if (m.check) { tile(m.check, '#ff2a1c', 1.6, 0.6); outline(m.check, '#ff4b3a', 2.6, 0.44, 0.49); }
    m.arrows.forEach(a => {
      const [x0, z0] = place(a.from), [x1, z1] = place(a.to), long = Math.hypot(x1 - x0, z1 - z0), s = new THREE.Shape();
      [[0.28, 0.07], [long - 0.42, 0.07], [long - 0.42, 0.2], [long - 0.05, 0], [long - 0.42, -0.2], [long - 0.42, -0.07], [0.28, -0.07]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
      const t = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(w.accent).multiplyScalar(1.3), transparent: true, opacity: 0.9, depthWrite: false })); t.position.set(x0, 0.03, z0); t.rotation.y = Math.atan2(z0 - z1, x1 - x0); t.renderOrder = 4; this.marks.add(t);
    });
    this.dirty = true;
  }

  setSide(side: Side, instant = false) { const yaw = side === 'w' ? 0 : Math.PI; this.o.side = side; this.goal = { yaw, pitch: 0, zoom: 1 }; if (instant || this.o.reduced) this.view = { ...this.goal }; this.dirty = true; }
  turn(dx: number, dy: number) { const home = this.o.side === 'w' ? 0 : Math.PI; this.goal.yaw -= dx * 0.006; if (!this.o.free) this.goal.yaw = THREE.MathUtils.clamp(this.goal.yaw, home - 1.1, home + 1.1); this.goal.pitch = THREE.MathUtils.clamp(this.goal.pitch + dy * 0.004, -0.5, 0.62); this.dirty = true; }
  zoom(by: number) { this.goal.zoom = THREE.MathUtils.clamp(this.goal.zoom * by, 0.6, 1.25); this.dirty = true; }
  home() { this.setSide(this.o.side); }
  look(view: View) {
    const home = this.o.side === 'w' ? 0 : Math.PI, { yaw, pitch, zoom } = { player: { yaw: 0, pitch: 0, zoom: 1 }, opponent: { yaw: Math.PI, pitch: 0, zoom: 1 }, top: { yaw: 0, pitch: 0.75, zoom: 1.05 }, side: { yaw: Math.PI / 2, pitch: -0.1, zoom: 1.1 }, close: { yaw: 0, pitch: -0.24, zoom: 0.72 } }[view];
    // The short way round, however often the board was turned.
    const turn = Math.PI * 2, to = home + yaw; this.goal = { yaw: to + Math.round((this.view.yaw - to) / turn) * turn, pitch, zoom }; if (this.o.reduced) this.view = { ...this.goal }; this.dirty = true;
  }

  /** What effects from outside the scene (src/fx) need to play on this board. */
  fxHost(decorative: () => boolean): SpatialFxHost {
    const scene = this;
    return {
      scene: this.scene, squareToXZ: place, pieceAt: sq => this.pieces.get(sq)?.group, sideMaterials: side => [this.skin[side]],
      ghostPiece: (type, color) => {
        const { body } = this.shape(type), m = new THREE.MeshBasicMaterial({ color: color === 'w' ? '#f3ead8' : '#4a4038', transparent: true, opacity: 0, depthWrite: false }); this.ghosts.push(m);
        const g = new THREE.Group(); g.add(new THREE.Mesh(body, m)); g.scale.setScalar(this.scale); g.rotation.y = this.o.cast?.yaw(type, color) ?? 0; return g;
      },
      addTicker: f => { this.guests.push(f); this.dirty = true; }, isMoving: o => this.moving.has(o), invalidate: () => { this.dirty = true; },
      get particleScale() { return { low: 0.5, medium: 0.75, high: 1 }[scene.level]; }, get decorative() { return decorative(); },
    };
  }

  private aim(x: number, y: number) { this.ray.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2), this.camera); }
  /** The square on the board under a point of the canvas. */
  squareAt(x: number, y: number): string | null {
    this.aim(x, y); const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()); if (!p) return null;
    const f = Math.floor(p.x + 4), r = Math.floor(4 - p.z); return f < 0 || f > 7 || r < 0 || r > 7 ? null : `${FILES[f]}${r + 1}`;
  }
  /**
   * The piece someone means at a point: the one they see there. But where a tall piece in front covers the
   * foot of another, the middle of a square is that square's own piece, if `mine` says it can be picked up.
   */
  pick(x: number, y: number, mine: (square: string) => boolean): string | null {
    const seen = this.pieceAt(x, y), flat = this.squareAt(x, y); if (!flat || seen === flat || !mine(flat)) return seen ?? flat;
    const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())!, [cx, cz] = place(flat);
    return Math.hypot(p.x - cx, p.z - cz) < 0.27 ? flat : seen ?? flat;
  }
  /** The square of the piece seen at a point. */
  pieceAt(x: number, y: number): string | null {
    this.aim(x, y); let hit: THREE.Object3D | null = this.ray.intersectObjects([...this.pieces.values()].map(p => p.group), true)[0]?.object ?? null;
    while (hit && !hit.userData.piece) hit = hit.parent; return (hit?.userData.piece as Piece | undefined)?.square ?? null;
  }
  carry(square: string, x: number, y: number) {
    const p = this.pieces.get(square); if (!p) return; this.held = p; this.aim(x, y);
    const at = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.55), new THREE.Vector3()); if (at) p.group.position.set(THREE.MathUtils.clamp(at.x, -4.6, 4.6), 0.55, THREE.MathUtils.clamp(at.z, -4.6, 4.6)); this.dirty = true;
  }
  /** Puts a carried piece back. */
  release() { const p = this.held; if (!p) return; this.held = null; const [x, z] = place(p.square), a = p.group.position.clone(), b = new THREE.Vector3(x, 0, z); this.play(this.o.reduced ? 1 : 180, t => p.group.position.lerpVectors(a, b, out(t))); }

  /** What stands where. For tests. */
  get board() { return [...this.pieces.values()].map(p => `${p.color}${p.type}${p.square}`); }
  get made() { return this.o.cast ? 'cast' : 'carved'; }
  sizeOf(square: string) { return this.pieces.get(square)?.group.scale.x ?? 0; }
  get settled() { return !this.jobs.length && !this.guests.length; }
  /** Where a square is on the canvas. For tests and pointers. */
  point(square: string): Point { const [x, z] = place(square); return this.toScreen(x, 0, z); }
  private toScreen(x: number, y: number, z: number): Point { const v = new THREE.Vector3(x, y, z).project(this.camera); return [((v.x + 1) / 2) * this.size.w, ((1 - v.y) / 2) * this.size.h]; }

  resize(w: number, h: number) {
    if (!w || !h) return; this.size = { w, h }; this.camera.aspect = w / h;
    const ratio = Math.min(window.devicePixelRatio || 1, PIXELS[this.level]); this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(ratio); this.composer?.setSize(w, h);
    // Low and wide on a monitor, to see the hall; steep on a phone, to see the squares.
    const tight = w < 480; this.base.pitch = tight ? 1.17 : THREE.MathUtils.lerp(1.06, 0.7, THREE.MathUtils.clamp((w / h - 0.85) / 0.75, 0, 1));
    // On a phone the frame may run off the sides: the squares need the room.
    const wide = tight ? 4.12 : 4.75, edge = tight ? 0.004 : 0.015;
    const yaw = this.o.side === 'w' ? 0 : Math.PI; let lo = 8, hi = 70;
    for (let i = 0; i < 22; i++) { const d = (lo + hi) / 2; this.pose(yaw, this.base.pitch, d); const fits = [-wide, wide].every(x => [-wide, wide].every(z => [0, 1.1].every(y => { const [px, py] = this.toScreen(x, y, z); return px > w * edge && px < w * (1 - edge) && py > h * 0.03 && py < h * 0.97; }))); if (fits) hi = d; else lo = d; }
    this.base.distance = hi; this.dirty = true;
  }
  private pose(yaw: number, pitch: number, d: number) {
    const c = Math.cos(pitch) * d; this.camera.position.set(Math.sin(yaw) * c, Math.sin(pitch) * d, Math.cos(yaw) * c);
    this.camera.lookAt(0, 0.1, 0); this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
  }

  show(on: boolean) { this.seen = on; this.dirty = true; }

  private tick = (t: number) => {
    this.raf = requestAnimationFrame(this.tick);
    if (!this.seen || this.lost) { this.before = t; return; }
    const dt = Math.min(0.05, (t - this.before) / 1000 || 0); this.before = t;
    const v = this.view, g = this.goal, k = this.o.reduced ? 1 : 1 - Math.exp(-dt * 5.5), busy = this.jobs.length + this.guests.length > 0;
    const moving = Math.abs(v.yaw - g.yaw) + Math.abs(v.pitch - g.pitch) + Math.abs(v.zoom - g.zoom) > 0.0006;
    if (moving) { v.yaw += (g.yaw - v.yaw) * k; v.pitch += (g.pitch - v.pitch) * k; v.zoom += (g.zoom - v.zoom) * k; } else Object.assign(v, g);
    if (busy) { const now = performance.now(), run = (list: typeof this.jobs) => list.filter(j => j(now)); const jobs = this.jobs, guests = this.guests; this.jobs = []; this.guests = []; this.jobs = [...run(jobs), ...this.jobs]; this.guests = [...run(guests), ...this.guests]; }
    // The air moves on its own, at half rate, only where the device has power to spare.
    const ambient = !this.o.reduced && this.level !== 'low' && t - this.drawnAt > 31;
    if (!(moving || busy || this.dirty || this.shake > 0.002 || ambient)) return;
    this.dirty = false; this.time.value += Math.min(0.1, (t - this.drawnAt) / 1000);
    this.pose(v.yaw + this.spin, THREE.MathUtils.clamp(this.base.pitch + v.pitch, 0.42, 1.5), this.base.distance * v.zoom);
    const c = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([x, z]) => (this.o.side === 'w' ? this.toScreen(x, 0, z) : this.toScreen(-x, 0, -z))) as [Point, Point, Point, Point];
    this.o.onQuad(c);
    if (this.shake > 0.002) { this.camera.position.x += (Math.random() - 0.5) * this.shake; this.camera.position.y += (Math.random() - 0.5) * this.shake; this.shake *= 0.86; }
    this.pieces.forEach(p => { if (p.ghost) { p.ghost.position.copy(p.group.position); p.ghost.quaternion.copy(p.group.quaternion); p.ghost.scale.copy(p.group.scale); } });
    this.pools.sync(this.live);
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    if (this.o.auto && (busy || moving)) { const drop = this.quality.push(t - this.drawnAt); if (drop) this.lower(drop); }
    this.drawnAt = t;
  };

  /** Slow frames were measured: draw less from now on. */
  private lower(level: QualityLevel) {
    this.level = level; this.composer?.dispose(); this.composer = null; this.bloom?.dispose(); this.bloom = null;
    this.below.visible = false; if (level === 'low') this.key.castShadow = false; this.resize(this.size.w, this.size.h);
  }

  dispose() {
    cancelAnimationFrame(this.raf); this.canvas.removeEventListener('webglcontextlost', this.contextLost);
    this.ghosts.forEach(m => m.dispose()); disposeTree(this.scene); this.shapes.forEach(s => { s.body.dispose(); s.trim.dispose(); }); this.skin.w.dispose(); this.skin.b.dispose(); this.trim.dispose(); this.env.dispose(); this.pools.dispose(); this.bloom?.dispose(); this.composer?.dispose(); this.renderer.dispose();
  }
}

/** Frees everything below `o`. With `inside`, `o` itself stays. */
function disposeTree(o: THREE.Object3D, inside = false) {
  o.traverse(x => { const m = x as THREE.Mesh; m.geometry?.dispose(); (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach(y => { (y as THREE.MeshBasicMaterial).map?.dispose(); y.dispose(); }); });
  if (inside) o.clear(); else o.removeFromParent();
}
