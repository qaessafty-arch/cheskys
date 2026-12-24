import * as THREE from 'three';
import type { Finish, Place, World } from './worlds';

const NOISE = /* glsl */`
float h31(vec3 p){ p = fract(p * vec3(127.1, 311.7, 74.7)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
`;
export { NOISE };

/** A stone, wood, ice or metal surface whose pattern runs through the solid, so carved shapes have no seams. */
export function surface(f: Finish, time: { value: number }, opts: { world?: boolean; seed?: number } = {}): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: f.color, roughness: f.rough, metalness: f.metal, clearcoat: f.coat, clearcoatRoughness: 0.12 });
  const uniforms = {
    uTime: time, uVein: { value: new THREE.Color(f.vein ?? f.color) }, uAmount: { value: f.vein ? f.veinAmount ?? 0.5 : 0 }, uScale: { value: f.veinScale ?? 1 },
    uGlow: { value: f.glow ?? 0 }, uRim: { value: new THREE.Color(f.rim ?? '#000000') }, uRimPower: { value: f.rim ? f.rimPower ?? 0.5 : 0 }, uSeed: { value: opts.seed ?? 0 },
  };
  const wood = f.grain === 'wood';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSolid;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSolid = ${opts.world ? '(modelMatrix * vec4(position, 1.)).xyz' : 'position'};`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSolid; uniform float uTime, uAmount, uScale, uGlow, uRimPower, uSeed; uniform vec3 uVein, uRim;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 q = vSolid * uScale + uSeed;
        ${wood ? `float ringN = fbm(vec3(q.x * .35, q.y * .16, q.z * .35) * 1.4);
        float vein = smoothstep(.25, .95, fract((q.x + ringN * 3.2) * 1.1)) * .75 + .35 * vnoise(vec3(q.x * 14., q.y * .7, q.z * 1.2));`
        : `vec3 warp = q + 1.4 * vec3(fbm(q * .7), fbm(q * .7 + 5.2), fbm(q * .7 + 9.7));
        float crack = abs(fbm(warp) - .5);
        float vein = 1. - smoothstep(.0, .016, crack);
        vein = max(vein, .16 * (1. - smoothstep(.0, .09, crack)));`}
        diffuseColor.rgb = mix(diffuseColor.rgb * (.88 + .24 * vnoise(q * 2.3)), uVein, clamp(vein, 0., 1.) * uAmount);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${wood ? '' : 'totalEmissiveRadiance += uVein * uGlow * vein * vein * (.72 + .28 * sin(uTime * 1.3 + q.x * 3. + q.z * 2.));'}
        float edgeOn = 1. - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += uRim * uRimPower * pow(edgeOn, 3.2);`);
  };
  // Materials that differ only in their numbers share one compiled program.
  m.customProgramCacheKey = () => `solid-${wood}-${!!opts.world}`;
  return m;
}

const SKY: Record<Place, string> = {
  // Banked light behind the stage.
  arena: 'c += uGlowC * .5 * smoothstep(.22, .0, abs(h - .02)) * (.6 + .4 * sin(a * 24.)); ',
  // A lit city line.
  circuit: 'float b = h31(vec3(floor(a * 60.), 3., 1.)); c += uGlowC * 1.6 * step(h, .02 + .16 * b * b) * step(.0, h) * step(.55, fract(h * 90.)) * step(.3, h31(vec3(floor(a * 60.), floor(h * 90.), 2.))); c += uGlowC * .7 * smoothstep(.12, 0., abs(h));',
  // Northern lights.
  frost: 'float s = fbm(vec3(cos(a * 6.283) * 2.2, sin(a * 6.283) * 2.2, uTime * .05)); float band = smoothstep(.2, .0, abs(h - .18 - s * .32)); c += uGlowC * 1.5 * band * (.45 + .55 * vnoise(vec3(a * 90., h * 3., uTime * .25))); c += vec3(.8, .95, 1.) * step(.9975, h31(floor(dir * 160.))) * .8;',
  // Smoke lit from below.
  ember: 'float s = fbm(dir * 3. + vec3(0., -uTime * .05, uTime * .02)); c += uGlowC * 1.3 * smoothstep(.42, -.05, h) * smoothstep(.3, .75, s);',
  // Lamps far out of focus.
  salon: 'for (int i = 0; i < 2; i++) { float k = 14. + float(i) * 9.; vec2 g = vec2(a * k, h * k * .32); vec2 id = floor(g); float r = h31(vec3(id, float(i))); vec2 o = fract(g) - .5 - (vec2(r, fract(r * 7.)) - .5) * .4; c += uGlowC * (.16 + .5 * fract(r * 13.)) * step(.55, r) * smoothstep(.27, .22, length(o)) * smoothstep(.5, .05, h); }',
};

export function skyMaterial(w: World, time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: time, uTop: { value: new THREE.Color(w.sky.top) }, uLow: { value: new THREE.Color(w.sky.low) }, uGlowC: { value: new THREE.Color(w.sky.glow) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vDir; uniform float uTime; uniform vec3 uTop, uLow, uGlowC; ${NOISE}
      void main(){ vec3 dir = normalize(vDir); float h = dir.y; float a = atan(dir.z, dir.x) / 6.2831853 + .5;
        vec3 c = mix(uLow, uTop, smoothstep(-.02, .55, h)); ${SKY[w.place]} gl_FragColor = vec4(c, 1.); #include <colorspace_fragment> }`.replace('#include', '\n#include').replace('> }', '>\n}'),
  });
}
