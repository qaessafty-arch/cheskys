/**
 * A coach rendered from a rigged GLB character (docs/mentor-assets.md).
 *
 * What it drives, each only when the file provides it:
 *   - Skeletal clips named for a mood (idle, explaining, happy, concerned,
 *     thinking, pointing, celebrate, talking), crossfaded as the mood changes.
 *   - ARKit face shapes: eyeBlink*, jawOpen, mouthSmile*, mouthFrown*, browInnerUp,
 *     browDown*, browOuterUp*, eyeSquint*, eyeLook*. Oculus visemes (viseme_aa,
 *     viseme_E, viseme_I, viseme_O, viseme_U) while the coach is speaking.
 *   - Head and eye bones that turn toward the pointer.
 *
 * Lighting: image-based light from a generated room (no files), a soft key light
 * with a shadow, a restrained blue rim, ACES tone mapping in sRGB.
 * Performance: a lighter file on phones, 30 fps on touch screens, nothing is
 * drawn while the stage is off screen or the tab is hidden.
 */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CoachCharacter, CoachModelSpec } from '../../coach/characters';
import type { AvatarMood } from './CoachAvatar3D';

export interface CoachModel3DProps {
  coach: CoachCharacter;
  model: CoachModelSpec;
  mood: AvatarMood;
  speaking: boolean;
  gestureKey: number;
  width: number;
  height: number;
  onPoke?: () => void;
  onReady?: () => void;
  onFail?: (reason: string) => void;
}

/** Face-shape weights for each mood (ARKit names). Unlisted shapes ease to 0. */
const EXPRESSIONS: Record<AvatarMood, Record<string, number>> = {
  idle: { mouthSmileLeft: 0.12, mouthSmileRight: 0.12 },
  explaining: { browInnerUp: 0.15, mouthSmileLeft: 0.08, mouthSmileRight: 0.08 },
  happy: { mouthSmileLeft: 0.6, mouthSmileRight: 0.6, eyeSquintLeft: 0.3, eyeSquintRight: 0.3, cheekSquintLeft: 0.3, cheekSquintRight: 0.3 },
  celebrate: { mouthSmileLeft: 0.8, mouthSmileRight: 0.8, browOuterUpLeft: 0.4, browOuterUpRight: 0.4, eyeSquintLeft: 0.35, eyeSquintRight: 0.35 },
  concerned: { browInnerUp: 0.55, mouthFrownLeft: 0.3, mouthFrownRight: 0.3 },
  thinking: { browDownLeft: 0.3, mouthPressLeft: 0.2, mouthPressRight: 0.2, eyeLookUpLeft: 0.25, eyeLookUpRight: 0.25 },
  pointing: { browOuterUpLeft: 0.2, browOuterUpRight: 0.2, mouthSmileLeft: 0.15, mouthSmileRight: 0.15 },
};

const VISEMES = ['viseme_aa', 'viseme_E', 'viseme_I', 'viseme_O', 'viseme_U'];

/** Clip names that count for each mood, most specific first. */
const CLIP_NAMES: Record<AvatarMood, string[]> = {
  idle: ['idle'],
  explaining: ['explaining', 'explain', 'talking', 'talk'],
  happy: ['happy', 'nod'],
  celebrate: ['celebrate', 'cheer', 'happy'],
  concerned: ['concerned', 'shake', 'sad'],
  thinking: ['thinking', 'think'],
  pointing: ['pointing', 'point', 'explaining'],
};

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Pick the file for this device: the lighter one on phones and low-memory devices. */
export function chooseModelUrl(model: CoachModelSpec, width: number): string {
  const memory = (navigator as any).deviceMemory as number | undefined;
  const small = width < 520 || (memory !== undefined && memory <= 4);
  return small && model.mobileUrl ? model.mobileUrl : model.url;
}

function findBone(root: THREE.Object3D, test: RegExp, not?: RegExp): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse(o => {
    if (!found && (o as THREE.Bone).isBone && test.test(o.name) && !(not && not.test(o.name))) found = o;
  });
  return found;
}

/** A soft round shadow texture for under the feet. */
function contactShadow(): THREE.Mesh {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

export const CoachModel3D: React.FC<CoachModel3DProps> = ({ coach, model, mood, speaking, gestureKey, width, height, onPoke, onReady, onFail }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const live = useRef({ mood, speaking, gestureKey });
  live.current.mood = mood;
  live.current.speaking = speaking;
  live.current.gestureKey = gestureKey;
  const callbacks = useRef({ onReady, onFail });
  callbacks.current = { onReady, onFail };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      callbacks.current.onFail?.('webgl');
      return;
    }
    const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = !touch;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.55;

    const key = new THREE.DirectionalLight('#fff4ea', 2.2);
    key.position.set(1.6, 3.2, 2.6);
    key.castShadow = !touch;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 4;
    key.shadow.bias = -0.0004;
    scene.add(key);
    const fill = new THREE.DirectionalLight('#cfdcf0', 0.5);
    fill.position.set(-2.5, 1.5, 2);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#49a5ff', 1.3);
    rim.position.set(-1.5, 2.6, -3);
    scene.add(rim);

    const camera = new THREE.PerspectiveCamera(24, width / height, 0.05, 50);

    let mixer: THREE.AnimationMixer | null = null;
    const clips: THREE.AnimationClip[] = [];
    let current: THREE.AnimationAction | null = null;
    let currentMood: AvatarMood | null = null;
    let lastGesture = live.current.gestureKey;
    const morphMeshes: THREE.Mesh[] = [];
    const weights = new Map<string, number>();
    let head: THREE.Object3D | null = null;
    let eyes: THREE.Object3D[] = [];
    let character: THREE.Object3D | null = null;

    const setMorph = (name: string, value: number) => {
      for (const m of morphMeshes) {
        const i = m.morphTargetDictionary![name];
        if (i !== undefined) m.morphTargetInfluences![i] = value;
      }
    };
    const hasMorph = (name: string) => morphMeshes.some(m => m.morphTargetDictionary![name] !== undefined);

    const clipFor = (m: AvatarMood): THREE.AnimationClip | null => {
      for (const want of CLIP_NAMES[m]) {
        const c = clips.find(c => c.name.toLowerCase().includes(want));
        if (c) return c;
      }
      return clips.find(c => c.name.toLowerCase().includes('idle')) ?? clips[0] ?? null;
    };
    const play = (m: AvatarMood, restart: boolean) => {
      if (!mixer) return;
      const clip = clipFor(m);
      if (!clip) return;
      const action = mixer.clipAction(clip);
      if (action === current && !restart) return;
      action.reset().setEffectiveWeight(1).fadeIn(0.4).play();
      if (current && current !== action) current.fadeOut(0.4);
      current = action;
    };

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      chooseModelUrl(model, width),
      gltf => {
        if (disposed) return;
        character = gltf.scene;
        character.traverse(o => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = !touch;
          m.receiveShadow = false;
          // Skinned meshes move outside their bind-pose bounds; do not cull them
          if ((m as THREE.SkinnedMesh).isSkinnedMesh) m.frustumCulled = false;
          if (m.morphTargetDictionary && m.morphTargetInfluences) morphMeshes.push(m);
        });
        scene.add(character);

        // Stand on the floor, centred; frame from the top of the head to the hips
        const box = new THREE.Box3().setFromObject(character);
        character.position.x -= (box.min.x + box.max.x) / 2;
        character.position.z -= (box.min.z + box.max.z) / 2;
        character.position.y -= box.min.y;
        box.setFromObject(character);
        const tall = box.max.y - box.min.y;
        const shadow = contactShadow();
        shadow.scale.setScalar(tall * 0.45);
        shadow.position.y = 0.002;
        scene.add(shadow);

        head = findBone(character, /head/i, /top|end|nub/i);
        eyes = [findBone(character, /(left.?eye|eye.?l\b|eye_l|eyeleft|(^|_)L_?Eye$)/i, /blink|lid|brow/i), findBone(character, /(right.?eye|eye.?r\b|eye_r|eyeright|(^|_)R_?Eye$)/i, /blink|lid|brow/i)].filter(Boolean) as THREE.Object3D[];
        const top = box.max.y;
        const framedFrom = tall * 0.5; // the upper half: head, chest and hands
        const visible = top - framedFrom + tall * 0.08;
        const centreY = top - visible / 2 + tall * 0.05; // headroom above the hair
        const vFov = THREE.MathUtils.degToRad(camera.fov);
        // Fit the height, and the width on wide stages
        const fitH = (visible / 2) / Math.tan(vFov / 2);
        const fitW = ((box.max.x - box.min.x) * 0.75 / 2) / (Math.tan(vFov / 2) * camera.aspect);
        const distance = Math.max(fitH, fitW);
        camera.position.set(0, centreY + tall * 0.02, distance);
        camera.lookAt(0, centreY, 0);
        key.target.position.set(0, centreY, 0);
        scene.add(key.target);

        if (gltf.animations.length) {
          mixer = new THREE.AnimationMixer(character);
          clips.push(...gltf.animations);
          currentMood = live.current.mood;
          play(currentMood, true);
        }
        if (/[?&]coachModel=/.test(window.location.search)) {
          // Preview mode: say what the file provides and what is missing (see docs/mentor-assets.md)
          const shapes = new Set(morphMeshes.flatMap(mm => Object.keys(mm.morphTargetDictionary!)));
          const wanted = ['eyeBlinkLeft', 'eyeBlinkRight', 'jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight', 'browInnerUp', 'browDownLeft', 'browDownRight', ...VISEMES];
          const report = {
            file: chooseModelUrl(model, width),
            clips: clips.map(c => c.name),
            missingMoodClips: (Object.keys(CLIP_NAMES) as AvatarMood[]).filter(md => !CLIP_NAMES[md].some(n => clips.some(c => c.name.toLowerCase().includes(n)))),
            faceShapes: shapes.size,
            missingFaceShapes: wanted.filter(w => !shapes.has(w)),
            headBone: head?.name ?? null,
            eyeBones: eyes.map(e => e.name),
            triangles: (() => {
              let n = 0;
              character.traverse(o => {
                const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null;
                if (g) n += (g.index ? g.index.count : g.attributes.position.count) / 3;
              });
              return n;
            })(),
          };
          console.info('[coach model]', JSON.stringify(report));
          (window as any).__coachModelReport = { ...report, weights: () => Object.fromEntries(weights) };
        }
        callbacks.current.onReady?.();
      },
      undefined,
      err => {
        if (!disposed) callbacks.current.onFail?.((err as Error)?.message || 'load failed');
      }
    );

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer.x = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / 500));
      pointer.y = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height / 3)) / 500));
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let visible = true;
    const observer = new IntersectionObserver(entries => {
      visible = entries.some(e => e.isIntersecting);
    });
    observer.observe(host);

    const clock = new THREE.Clock();
    const look = { x: 0, y: 0 };
    const headTurn = new THREE.Quaternion();
    const euler = new THREE.Euler();
    // The turn added to each bone last frame, undone before the next one, so it never
    // piles up on bones that no clip resets
    const applied = new Map<THREE.Object3D, THREE.Quaternion>();
    const turnBone = (bone: THREE.Object3D, x: number, y: number) => {
      euler.set(x, y, 0);
      headTurn.setFromEuler(euler);
      bone.quaternion.multiply(headTurn);
      (applied.get(bone) ?? applied.set(bone, new THREE.Quaternion()).get(bone)!).copy(headTurn);
    };
    let nextBlink = performance.now() + 1500 + Math.random() * 2500;
    let blinkStart = -1;
    let doubleBlink = false;
    let visemeIndex = 0;
    let nextViseme = 0;
    let frame = 0;
    let lastDraw = 0;
    const minFrameMs = touch ? 1000 / 30 : 0;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.1);
      if (!visible || document.hidden || !character) return;
      if (now - lastDraw < minFrameMs) return;
      lastDraw = now;
      const { mood: m, speaking: talking, gestureKey: g } = live.current;

      // Body clips: change with the mood, restart for a new gesture
      if (m !== currentMood || g !== lastGesture) {
        play(m, g !== lastGesture);
        currentMood = m;
        lastGesture = g;
      }
      for (const [bone, q] of applied) bone.quaternion.multiply(q.invert());
      applied.clear();
      if (mixer) mixer.update(reduceMotion ? 0 : dt);

      // Head and eyes toward the pointer, added on top of the clip
      look.x = lerp(look.x, pointer.x, 0.08);
      look.y = lerp(look.y, pointer.y, 0.08);
      if (head && !reduceMotion) turnBone(head, look.y * 0.18, look.x * 0.35);
      for (const eye of eyes) turnBone(eye, look.y * 0.15, look.x * 0.3);

      // Expression for the mood, eased
      const target: Record<string, number> = { ...EXPRESSIONS[m] };
      // Eye look shapes when the file has no eye bones
      if (!eyes.length) {
        target.eyeLookOutLeft = Math.max(0, -look.x) * 0.5;
        target.eyeLookInRight = Math.max(0, -look.x) * 0.5;
        target.eyeLookInLeft = Math.max(0, look.x) * 0.5;
        target.eyeLookOutRight = Math.max(0, look.x) * 0.5;
      }

      // Irregular blinks, sometimes twice
      let blink = 0;
      if (blinkStart < 0 && now > nextBlink) blinkStart = now;
      if (blinkStart >= 0) {
        const k = (now - blinkStart) / 140;
        if (k >= 1) {
          blinkStart = -1;
          if (!doubleBlink && Math.random() < 0.18) {
            doubleBlink = true;
            nextBlink = now + 120;
          } else {
            doubleBlink = false;
            nextBlink = now + 1800 + Math.random() * 4200;
          }
        } else blink = Math.sin(k * Math.PI);
      }
      target.eyeBlinkLeft = Math.max(target.eyeBlinkLeft ?? 0, blink);
      target.eyeBlinkRight = Math.max(target.eyeBlinkRight ?? 0, blink);

      // Speaking: the dialogue has no audio, so the mouth follows "is speaking"
      // with varied vowel shapes rather than real phonemes
      if (talking) {
        if (now > nextViseme) {
          visemeIndex = Math.floor(Math.random() * VISEMES.length);
          nextViseme = now + 70 + Math.random() * 110;
        }
        const open = 0.25 + Math.abs(Math.sin(now / 90) * Math.sin(now / 230)) * 0.45;
        if (hasMorph(VISEMES[visemeIndex])) target[VISEMES[visemeIndex]] = open;
        else target.jawOpen = open * 0.6;
      }

      const seen = new Set<string>();
      for (const [name, value] of Object.entries(target)) {
        const next = lerp(weights.get(name) ?? 0, value, name.startsWith('eyeBlink') ? 0.7 : talking ? 0.45 : 0.15);
        weights.set(name, next);
        setMorph(name, next);
        seen.add(name);
      }
      for (const [name, value] of weights) {
        if (seen.has(name)) continue;
        const next = lerp(value, 0, 0.2);
        weights.set(name, next);
        setMorph(name, next);
      }

      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      mixer?.stopAllAction();
      scene.traverse(obj => {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
          mat.dispose();
        }
      });
      envTexture.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // Rebuild only for another character, file or size; mood and speech are read live.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coach.id, model.url, model.mobileUrl, width, height]);

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={`${coach.name}, your coach`}
      onClick={onPoke}
      style={{ width, height, cursor: onPoke ? 'pointer' : 'default' }}
    />
  );
};

export default CoachModel3D;
