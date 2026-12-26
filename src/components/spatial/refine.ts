/**
 * The still picture of a resting board.
 *
 * A moving board has one sixtieth of a second for a frame. A resting one has all the time the
 * player spends thinking, so it is drawn again and again, each time from a point a fraction of a
 * pixel away, with the lamp moved a little and the corners probed in other directions. The
 * average has smooth edges, shadows that soften with distance, and shade where pieces meet the
 * board. Then drawing stops, as it did before. Anything that moves ends it at once.
 */
import * as THREE from 'three';
import type { QualityLevel } from './quality';

/** How many drawings make one still. None on the lightest level: those devices keep the plain frame. */
export const STILL_SAMPLES: Record<QualityLevel, number> = { low: 0, medium: 32, high: 64 };
/** The first drawings are too rough to show; from here the still fades in over the plain frame. */
const SHOW_FROM = 6, SHOWN_BY = 20;

/** Evenly spread numbers from 0 to 1 (Halton): few of them already cover the range well. */
export function spread(index: number, base: number): number {
  let f = 1, r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); }
  return r;
}

/** How much of the still shows after `n` drawings of `total`. */
export function stillWeight(n: number, total: number): number {
  const by = Math.min(SHOWN_BY, total), t = Math.min(1, Math.max(0, (n - SHOW_FROM) / (by - SHOW_FROM)));
  return t * t * (3 - 2 * t);
}

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Adds one drawing to the sum, darkened where nearby things block the light from around. */
const ADD = /* glsl */`
  #include <packing>
  varying vec2 vUv;
  uniform sampler2D tColor, tDepth;
  uniform mat4 unproject, project;
  uniform float near, far, turn, reach, strength;
  float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }
  vec3 viewAt(vec2 uv, float d) { vec4 p = unproject * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec4 c = texture2D(tColor, vUv);
    float d = depthAt(vUv), open = 1.0;
    if (d < 1.0) {
      vec2 px = 1.0 / vec2(textureSize(tDepth, 0));
      vec3 p = viewAt(vUv, d);
      // the surface direction, from whichever neighbour lies on the same surface
      vec3 r = viewAt(vUv + vec2(px.x, 0.0), depthAt(vUv + vec2(px.x, 0.0))) - p, l = p - viewAt(vUv - vec2(px.x, 0.0), depthAt(vUv - vec2(px.x, 0.0)));
      vec3 u = viewAt(vUv + vec2(0.0, px.y), depthAt(vUv + vec2(0.0, px.y))) - p, b = p - viewAt(vUv - vec2(0.0, px.y), depthAt(vUv - vec2(0.0, px.y)));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
      float blocked = 0.0, a0 = noise(gl_FragCoord.xy) + turn;
      for (int i = 0; i < 6; i++) {
        float k = (float(i) + fract(a0 * 7.13 + float(i) * 0.618)) / 6.0, a = 6.2831853 * (a0 + float(i) * 0.381966);
        // a point in the half ball over the surface, more of them close by
        vec3 dir = normalize(n + 0.98 * normalize(vec3(cos(a) * sqrt(1.0 - k * k), sin(a) * sqrt(1.0 - k * k), 2.0 * fract(a0 * 3.7 + float(i) * 0.5698) - 1.0)));
        vec3 s = p + n * 0.012 + dir * reach * (0.06 + 0.94 * k * k);
        vec4 q = project * vec4(s, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
        float front = viewAt(uv, depthAt(uv)).z - s.z;
        // only things within reach count: a far piece in front of a wall does not shade the wall
        blocked += front > 0.008 ? 1.0 - smoothstep(reach * 0.6, reach * 1.6, front) : 0.0;
      }
      open = 1.0 - strength * blocked / 6.0;
    }
    // one mirror-bright pixel must not outweigh all the others
    gl_FragColor = vec4(min(c.rgb, vec3(8.0)) * open, c.a);
  }`;

const SHOW = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tPlain, tSum;
  uniform float n, weight;
  void main() {
    gl_FragColor = mix(texture2D(tPlain, vUv), texture2D(tSum, vUv) / n, weight);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class RestingStill {
  private plain: THREE.WebGLRenderTarget;
  private one: THREE.WebGLRenderTarget;
  private sum: THREE.WebGLRenderTarget;
  private add: THREE.ShaderMaterial;
  private show: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private n = 0;
  private total = 0;
  private lamp = new THREE.Vector3();
  private aside = new THREE.Vector3();
  private up = new THREE.Vector3();
  private slow = 0;
  private lastAt = 0;
  /** Materials whose programs the graphics chip is still building, or null before a rest has begun. */
  private building: THREE.Material[] | null = null;
  /** Set when this device turned out too slow for it, or cannot do it at all. */
  off: boolean;
  /** The longest a drawing may take, in milliseconds, before the device counts as too slow. */
  patience = 90;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private key: THREE.DirectionalLight) {
    this.off = !renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float');
    const half = { type: THREE.HalfFloatType, depthBuffer: true };
    this.plain = new THREE.WebGLRenderTarget(1, 1, { ...half, samples: 4 });
    this.one = new THREE.WebGLRenderTarget(1, 1, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.sum = new THREE.WebGLRenderTarget(1, 1, { ...half, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const common = { vertexShader: QUAD, depthTest: false, depthWrite: false };
    this.add = new THREE.ShaderMaterial({
      ...common, fragmentShader: ADD, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { tColor: { value: this.one.texture }, tDepth: { value: this.one.depthTexture }, unproject: { value: new THREE.Matrix4() }, project: { value: new THREE.Matrix4() }, near: { value: 1 }, far: { value: 1 }, turn: { value: 0 }, reach: { value: 0.55 }, strength: { value: 0.85 } },
    });
    this.show = new THREE.ShaderMaterial({ ...common, fragmentShader: SHOW, blending: THREE.NoBlending, uniforms: { tPlain: { value: this.plain.texture }, tSum: { value: this.sum.texture }, n: { value: 1 }, weight: { value: 0 } } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.add); this.quad.frustumCulled = false; this.quadScene.add(this.quad);
  }

  /** Something moved: the plain frame is on screen again and the next rest starts from nothing. */
  stop() { this.n = 0; this.total = 0; this.lastAt = 0; this.building = null; }
  /** Drawings made so far, and wanted. For tests. */
  get progress(): [number, number] { return [this.n, this.total]; }
  get finished() { return this.total > 0 && this.n >= this.total; }

  /** Draws the scene once more and shows the average. Call once a frame while nothing moves. */
  step(level: QualityLevel, now: number) {
    const want = STILL_SAMPLES[level];
    if (this.off || !want || this.finished) return;
    if (this.n && this.lastAt) {
      // a device that needs this long for one drawing would stutter when the player touches the board
      this.slow = now - this.lastAt > this.patience ? this.slow + 1 : 0;
      if (this.slow > 4) { this.off = true; this.stop(); return; }
    }
    this.lastAt = now;
    const { renderer, scene, camera, key } = this, before = renderer.getRenderTarget(), auto = renderer.autoClear;
    if (!this.prepared()) { this.lastAt = 0; return; }
    if (!this.n) {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      [this.plain, this.one, this.sum].forEach(t => t.setSize(size.x, size.y));
      renderer.setRenderTarget(this.plain); renderer.clear(); renderer.render(scene, camera);
      renderer.setRenderTarget(this.sum); renderer.clear();
      this.total = want;
      this.lamp.copy(key.position);
      this.aside.crossVectors(this.lamp, camera.up).normalize(); this.up.crossVectors(this.aside, this.lamp).normalize();
    }
    const i = this.n + 1, { width: w, height: h } = this.one, u = this.add.uniforms;
    camera.setViewOffset(w, h, spread(i, 2) - 0.5, spread(i, 3) - 0.5, w, h);
    // the lamp is a round shade, not a point: each drawing is lit from another part of it
    const r = 1.15 * Math.sqrt(spread(i, 5)), a = Math.PI * 2 * spread(i, 7);
    key.position.copy(this.lamp).addScaledVector(this.aside, Math.cos(a) * r).addScaledVector(this.up, Math.sin(a) * r);
    try {
      renderer.setRenderTarget(this.one); renderer.clear(); renderer.render(scene, camera);
      u.unproject.value.copy(camera.projectionMatrixInverse); u.project.value.copy(camera.projectionMatrix); u.turn.value = spread(i, 11);
      renderer.autoClear = false; this.quad.material = this.add;
      renderer.setRenderTarget(this.sum); renderer.render(this.quadScene, this.quadCamera);
    } finally {
      camera.clearViewOffset(); key.position.copy(this.lamp); renderer.setRenderTarget(before); renderer.autoClear = auto;
    }
    this.n = i;
    this.show.uniforms.n.value = i; this.show.uniforms.weight.value = stillWeight(i, this.total);
    this.quad.material = this.show; renderer.render(this.quadScene, this.quadCamera);
  }

  /**
   * Drawing into a texture needs its own programs. They are built in the background at the start of
   * a rest, so the first still does not freeze the page; later ones find them ready.
   */
  private prepared(): boolean {
    const { renderer } = this;
    if (!this.building) {
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(this.one);
      this.building = [...renderer.compile(this.scene, this.camera)];
      renderer.setRenderTarget(before);
    }
    this.building = this.building.filter(m => (renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram?.isReady() === false);
    return this.building.length === 0;
  }

  dispose() {
    [this.plain, this.one, this.sum].forEach(t => t.dispose()); this.one.depthTexture?.dispose();
    this.add.dispose(); this.show.dispose(); this.quad.geometry.dispose(); this.off = true;
  }
}
