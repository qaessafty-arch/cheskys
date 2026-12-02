/**
 * Spatial Chess Mode: a 3D board for relaxed and immersive play.
 *
 * Pieces are turned Staunton shapes (no model files to download): ivory
 * white, polished ebony black. The board shows the chosen board theme as a
 * real object (wood, marble or stone squares in a frame), set in a room the
 * player can change. Drag to rotate the camera, tap or
 * click to move. Moves go through the same `onMove(from, to)` as the 2D board,
 * so legality, promotion and every rule stay in the existing game logic.
 *
 * The scene renders only when something changes (a move, a selection, the
 * camera), so an idle board costs nothing.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Chess, Move, Square } from 'chess.js';
import { BoardThemeId } from '../types/chess';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { buildRoom, Room, RoomKind, RoomMood, ROOM_KINDS } from './SpatialRoom';
import type { CameraPreset } from './room/kit';
import { BoardLook, boardLook, mixHex } from '../utils/boardPalette';
import { glyphTexture, marbleTexture, sunTexture, woodTexture } from './spatialTextures';
import { PiecePart, pieceParts } from './spatialPieces';

interface SpatialBoardProps {
  game: Chess;
  isFlipped: boolean;
  boardTheme: BoardThemeId;
  lastMove: { from: string; to: string } | null;
  onMove: (from: Square, to: Square) => void;
  disabled?: boolean;
  showLegalMoves?: boolean;
  highlightLastMove?: boolean;
  /** Called when WebGL is not available, so the caller can fall back to 2D. */
  onUnsupported?: () => void;
}

const FILES = 'abcdefgh';
const squareToXZ = (sq: string): [number, number] => [FILES.indexOf(sq[0]) - 3.5, -(Number(sq[1]) - 4.5)];

/* ------------------------------------------------------------------ *
 * The physical board: squares in the theme's material, a frame, an inlay
 * line, coordinates and (for some themes) an emblem
 * ------------------------------------------------------------------ */

function roundedRect(w: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const h = w / 2;
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

/** A square ring (rounded corners) standing `height` high with its top at `topY`. */
function ring(outer: number, inner: number, rOuter: number, rInner: number, height: number, topY: number, bevel = 0): THREE.BufferGeometry {
  const shape = roundedRect(outer, rOuter);
  shape.holes.push(roundedRect(inner, rInner));
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, topY - height, 0);
  return g;
}

interface BoardBuild {
  group: THREE.Group;
  squares: THREE.Mesh[];
  dispose: () => void;
}

function buildBoard(look: BoardLook): BoardBuild {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const own = <T extends { dispose: () => void }>(d: T): T => (disposables.push(d), d);

  const grainMap = (color: string, seed: number): THREE.Texture | null => {
    if (look.grain === 'wood') return own(woodTexture(color, { size: 256, seed }));
    if (look.grain === 'marble') return own(marbleTexture(color, mixHex(color, luminance(color) > 0.5 ? '#000000' : '#ffffff', 0.4), { size: 256, seed, veins: 4 }));
    if (look.grain === 'stone') return own(marbleTexture(color, mixHex(color, luminance(color) > 0.5 ? '#000000' : '#ffffff', 0.22), { size: 256, seed, veins: 2 }));
    return null;
  };
  const squareMaterial = (color: string, seed: number) => {
    const map = grainMap(color, seed);
    return own(new THREE.MeshPhysicalMaterial({
      color: map ? '#ffffff' : color, map, roughness: look.roughness, metalness: 0,
      clearcoat: look.clearcoat, clearcoatRoughness: 0.3,
    }));
  };
  const mats: [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial] = [squareMaterial(look.light, 3), squareMaterial(look.dark, 9)];

  const base = new THREE.BoxGeometry(1, 0.1, 1);
  const squares: THREE.Mesh[] = [];
  let n = 0;
  for (let f = 0; f < 8; f++) {
    for (let r = 1; r <= 8; r++) {
      const sq = `${FILES[f]}${r}`;
      const isLight = (f + r) % 2 === 0; // a1 is dark, h1 is light
      // Each square shows a different part of the grain
      const geo = own(base.clone());
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const ox = ((n * 0.37) % 1) * 0.5;
      const oy = ((n * 0.61) % 1) * 0.5;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 + ox, uv.getY(i) * 0.5 + oy);
      n++;
      const mesh = new THREE.Mesh(geo, isLight ? mats[0] : mats[1]);
      const [x, z] = squareToXZ(sq);
      mesh.position.set(x, -0.05, z);
      mesh.receiveShadow = true;
      mesh.userData.square = sq;
      group.add(mesh);
      squares.push(mesh);
    }
  }
  base.dispose();

  // Frame: a raised border and a solid body under the squares
  let frameMap: THREE.Texture | null = null;
  if (look.grain === 'wood') frameMap = own(woodTexture(look.frame, { size: 256, seed: 5, repeat: [2, 2] }));
  else if (look.grain === 'marble' || look.grain === 'stone') frameMap = own(marbleTexture(look.frame, mixHex(look.frame, '#ffffff', 0.3), { size: 256, seed: 6, veins: 3, repeat: [2, 2] }));
  const frameMat = own(new THREE.MeshPhysicalMaterial({
    color: frameMap ? '#ffffff' : look.frame, map: frameMap, roughness: look.frameMetal > 0.4 ? 0.28 : 0.4,
    metalness: look.frameMetal, clearcoat: look.frameMetal > 0.4 ? 0.2 : 0.55, clearcoatRoughness: 0.22,
  }));
  const body = new THREE.Mesh(own(new RoundedBoxGeometry(9.5, 0.22, 9.5, 4, 0.09)), frameMat);
  body.position.y = -0.21;
  body.receiveShadow = true;
  group.add(body);
  const border = new THREE.Mesh(own(ring(9.5, 8.04, 0.12, 0.0, 0.14, 0.02, 0.035)), frameMat);
  border.castShadow = true;
  border.receiveShadow = true;
  group.add(border);
  const inlayMat = own(new THREE.MeshStandardMaterial({ color: look.inlay, roughness: 0.35, metalness: 0.5 }));
  const inlay = new THREE.Mesh(own(ring(8.12, 8.02, 0, 0, 0.03, 0.016)), inlayMat);
  group.add(inlay);

  // Coordinates on all four sides, upright from either player's seat
  const labelColor = look.inlay;
  const glyph = (text: string) => own(glyphTexture(text, labelColor));
  const labelGeo = own(new THREE.PlaneGeometry(0.34, 0.34));
  const label = (text: string, x: number, z: number, flip: boolean) => {
    const m = new THREE.Mesh(labelGeo, own(new THREE.MeshBasicMaterial({ map: glyph(text), transparent: true, depthWrite: false })));
    m.rotation.x = -Math.PI / 2;
    if (flip) m.rotation.z = Math.PI;
    m.position.set(x, 0.026, z);
    group.add(m);
  };
  for (let i = 0; i < 8; i++) {
    const [fx] = squareToXZ(`${FILES[i]}1`);
    const [, rz] = squareToXZ(`a${i + 1}`);
    label(FILES[i].toUpperCase(), fx, 4.36, false);
    label(FILES[i].toUpperCase(), fx, -4.36, true);
    label(String(i + 1), -4.36, rz, false);
    label(String(i + 1), 4.36, rz, true);
  }
  if (look.emblem === 'sun') {
    const sun = new THREE.Mesh(own(new THREE.PlaneGeometry(0.56, 0.56)), own(new THREE.MeshBasicMaterial({ map: own(sunTexture(look.inlay)), transparent: true, depthWrite: false })));
    sun.rotation.x = -Math.PI / 2;
    sun.position.set(0, 0.026, 4.36);
    group.add(sun);
    const sun2 = sun.clone();
    sun2.rotation.z = Math.PI;
    sun2.position.set(0, 0.026, -4.36);
    group.add(sun2);
  }

  return { group, squares, dispose: () => disposables.forEach(d => d.dispose()) };
}

const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

const PIECE_SCALE = 0.88;

/* ------------------------------------------------------------------ *
 * Component
 * ------------------------------------------------------------------ */

interface SceneRefs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  board: BoardBuild | null;
  pieces: Map<string, THREE.Group>;
  overlays: THREE.Group;
  materials: { w: THREE.Material; b: THREE.Material; wAccent: THREE.Material; bAccent: THREE.Material; felt: THREE.Material };
  geometries: Map<string, PiecePart[]>;
  key: THREE.DirectionalLight;
  cameraPreset: CameraPreset;
  /** The room's ceiling parts, hidden while the camera is above them. */
  overhead: Room['overhead'] | null;
  invalidate: () => void;
  animations: { mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; start: number; duration: number; lift: number; remove?: boolean }[];
}

const DEFAULT_CAMERA: CameraPreset = { y: 8.6, z: 16.2, targetY: 1.8 };

const ROOM_LABEL_KEYS: Record<RoomKind, [string, string]> = {
  library: ['board.roomLibrary', 'Library'],
  hall: ['board.roomHall', 'Grand hall'],
  terrace: ['board.roomTerrace', 'Terrace'],
  studio: ['board.roomStudio', 'Studio'],
};

export const SpatialBoard: React.FC<SpatialBoardProps> = ({
  game,
  isFlipped,
  boardTheme,
  lastMove,
  onMove,
  disabled = false,
  showLegalMoves = true,
  highlightLastMove = true,
  onUnsupported,
}) => {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const roomKind: RoomKind = settings.spatialRoom && ROOM_KINDS.includes(settings.spatialRoom) ? settings.spatialRoom : 'library';
  const lightPref = settings.spatialLight ?? 'auto';
  const readAppMode = () => (document.documentElement.getAttribute('data-color-mode') === 'light' ? 'light' : 'dark');
  const [appMode, setAppMode] = useState<'light' | 'dark'>(readAppMode);
  useEffect(() => {
    const observer = new MutationObserver(() => setAppMode(readAppMode()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode'] });
    return () => observer.disconnect();
  }, []);
  const mood: RoomMood = lightPref === 'auto' ? (appMode === 'light' ? 'day' : 'night') : lightPref;
  const look = React.useMemo(() => boardLook(boardTheme), [boardTheme]);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneRefs | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [ready, setReady] = useState(false);
  const propsRef = useRef({ game, disabled, onMove, selected });
  propsRef.current = { game, disabled, onMove, selected };
  const fen = game.fen();

  // Scene setup, once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      onUnsupported?.();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(40, 1, 1, 260);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.6;
    controls.minDistance = 10;
    controls.maxDistance = 21;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = 1.25;
    controls.target.set(0, 1.8, 0);

    // Cinematic studio light: soft key with shadows, cool fill, warm rim
    scene.add(new THREE.HemisphereLight('#ffffff', '#3a3530', 0.3));
    const key = new THREE.DirectionalLight('#fff5e8', 1.7);
    key.position.set(5, 11, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0005;
    key.shadow.radius = 4;
    scene.add(key);
    const fill = new THREE.DirectionalLight('#dbe6ff', 0.35);
    fill.position.set(-7, 6, 3);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#ffd9a8', 0.9);
    rim.position.set(-2, 5, -9);
    scene.add(rim);

    const overlays = new THREE.Group();
    scene.add(overlays);

    const materials = {
      // ivory and ebony: lacquered, with a soft sheen
      w: new THREE.MeshPhysicalMaterial({ color: '#efe6d3', roughness: 0.34, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.16 }),
      b: new THREE.MeshPhysicalMaterial({ color: '#1b1918', roughness: 0.26, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.08 }),
      wAccent: new THREE.MeshStandardMaterial({ color: '#3a3128', roughness: 0.5 }),
      bAccent: new THREE.MeshStandardMaterial({ color: '#d2c5a4', roughness: 0.35, metalness: 0.6 }),
      felt: new THREE.MeshStandardMaterial({ color: '#2a241e', roughness: 1 }),
    };

    let needsRender = true;
    const refs: SceneRefs = {
      renderer, scene, camera, controls, board: null, overlays, materials, key, cameraPreset: DEFAULT_CAMERA, overhead: null,
      pieces: new Map(), geometries: new Map(), animations: [],
      invalidate: () => { needsRender = true; },
    };
    sceneRef.current = refs;
    controls.addEventListener('change', refs.invalidate);

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRender = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    // Tap or click picks a square; a drag rotates the camera instead
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downAt: { x: number; y: number } | null = null;
    const onPointerDown = (e: PointerEvent) => { downAt = { x: e.clientX, y: e.clientY }; };
    const onPointerUp = (e: PointerEvent) => {
      if (!downAt) return;
      const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
      downAt = null;
      if (moved > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const targets: THREE.Object3D[] = [...(refs.board?.squares ?? []), ...[...refs.pieces.values()]];
      const hit = raycaster.intersectObjects(targets, true)[0];
      let obj: THREE.Object3D | null = hit?.object ?? null;
      while (obj && !obj.userData.square) obj = obj.parent;
      handlePick((obj?.userData.square as Square | undefined) ?? null);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let visible = true;
    const io = new IntersectionObserver(entries => { visible = entries.some(en => en.isIntersecting); if (visible) needsRender = true; });
    io.observe(host);

    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible) return;
      const moving = controls.update();
      if (refs.animations.length) {
        needsRender = true;
        refs.animations = refs.animations.filter(a => {
          const t = Math.min(1, (now - a.start) / a.duration);
          const ease = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
          a.mesh.position.lerpVectors(a.from, a.to, ease);
          a.mesh.position.y = a.from.y + Math.sin(Math.PI * t) * a.lift;
          if (a.remove) a.mesh.scale.setScalar(PIECE_SCALE * (1 - ease));
          if (t >= 1 && a.remove) a.mesh.removeFromParent();
          return t < 1;
        });
      }
      if (needsRender || moving) {
        for (const oh of refs.overhead ?? []) {
          let inWay = camera.position.y > oh.y;
          if (inWay && oh.radius !== undefined) {
            // where the line from the camera to the board crosses height y
            const t = (camera.position.y - oh.y) / (camera.position.y - controls.target.y);
            const x = camera.position.x + (controls.target.x - camera.position.x) * t;
            const z = camera.position.z + (controls.target.z - camera.position.z) * t;
            inWay = Math.hypot(x, z) < oh.radius;
          }
          for (const o of oh.objects) o.visible = !inWay;
        }
        renderer.render(scene, camera);
        needsRender = false;
      }
    };
    raf = requestAnimationFrame(loop);
    setReady(true);

    return () => {
      cancelAnimationFrame(raf);
      refs.board?.dispose();
      Object.values(refs.materials).forEach(m => m.dispose());
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      scene.traverse(o => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      });
      refs.geometries.forEach(list => list.forEach(part => part.geo.dispose()));
      envTexture.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
    };
    // The scene is built once; props are read through refs and the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePick = (sq: Square | null) => {
    const { game: g, disabled: off, onMove: move, selected: sel } = propsRef.current;
    if (off || !sq) { setSelected(null); return; }
    if (sel && sel !== sq) {
      const legal = g.moves({ square: sel, verbose: true }) as Move[];
      if (legal.some(m => m.to === sq)) {
        setSelected(null);
        move(sel, sq);
        return;
      }
    }
    const piece = g.get(sq);
    setSelected(piece && piece.color === g.turn() && sel !== sq ? sq : null);
  };

  // The board is rebuilt in the chosen theme's material, frame and colours
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const build = buildBoard(look);
    refs.scene.add(build.group);
    refs.board = build;
    refs.invalidate();
    return () => {
      refs.scene.remove(build.group);
      build.dispose();
      if (refs.board === build) refs.board = null;
    };
  }, [look, ready]);

  // The room around the table, in the chosen light
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const room: Room = buildRoom(roomKind, mood, { tint: look.dark });
    refs.scene.add(room.group);
    refs.scene.fog = room.fog;
    refs.scene.background = room.background;
    refs.renderer.toneMappingExposure = room.lighting.exposure;
    refs.key.color.set(room.lighting.key);
    refs.key.intensity = room.lighting.keyIntensity;
    refs.scene.environmentIntensity = room.lighting.env;
    refs.cameraPreset = room.camera ?? DEFAULT_CAMERA;
    refs.overhead = room.overhead ?? null;
    refs.invalidate();
    return () => {
      refs.scene.remove(room.group);
      refs.overhead = null;
      room.dispose();
    };
    // the studio backdrop takes the theme's colour; the other rooms ignore it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomKind, mood, roomKind === 'studio' ? look.dark : '', ready]);

  // Camera faces the side at the bottom of the 2D board
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    // High enough to see every piece, low enough to see the room behind the board
    const { y, z, targetY } = refs.cameraPreset;
    refs.camera.position.set(0, y, isFlipped ? -z : z);
    refs.controls.target.set(0, targetY, 0);
    refs.controls.update();
    refs.invalidate();
  }, [isFlipped, roomKind, ready]);

  // Pieces: animate the last move, then make the board match the position
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const makePiece = (type: string, color: 'w' | 'b', sq: string) => {
      const key = type;
      if (!refs.geometries.has(key)) refs.geometries.set(key, pieceParts(type));
      const group = new THREE.Group();
      for (const { geo, slot } of refs.geometries.get(key)!) {
        const material = slot === 'felt' ? refs.materials.felt : slot === 'accent' ? (color === 'w' ? refs.materials.wAccent : refs.materials.bAccent) : refs.materials[color];
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      // Knights turn three-quarters toward the opponent so their profile reads from either side
      if (type === 'n') group.rotation.y = color === 'w' ? Math.PI / 4 : Math.PI + Math.PI / 4;
      group.scale.setScalar(PIECE_SCALE);
      const [x, z] = squareToXZ(sq);
      group.position.set(x, 0, z);
      group.userData = { square: sq, type, color };
      refs.scene.add(group);
      return group;
    };

    const desired = new Map<string, { type: string; color: 'w' | 'b' }>();
    for (const row of game.board()) for (const cell of row) if (cell) desired.set(cell.square, { type: cell.type, color: cell.color });

    const animate = (mesh: THREE.Object3D, toSq: string, remove = false) => {
      const [x, z] = squareToXZ(toSq);
      const to = new THREE.Vector3(x, 0, z);
      if (reduceMotion) {
        if (remove) mesh.removeFromParent();
        else mesh.position.copy(to);
        return;
      }
      refs.animations.push({ mesh, from: mesh.position.clone(), to: remove ? mesh.position.clone() : to, start: performance.now(), duration: remove ? 220 : 320, lift: remove ? 0 : 0.35, remove });
    };

    // The piece that moved slides (with a small lift) to its new square
    if (lastMove && refs.pieces.has(lastMove.from) && desired.has(lastMove.to) && !desired.has(lastMove.from)) {
      const mover = refs.pieces.get(lastMove.from)!;
      const target = desired.get(lastMove.to)!;
      if (mover.userData.color === target.color) {
        const captured = refs.pieces.get(lastMove.to);
        if (captured && captured !== mover) animate(captured, lastMove.to, true);
        refs.pieces.delete(lastMove.from);
        refs.pieces.set(lastMove.to, mover);
        mover.userData.square = lastMove.to;
        animate(mover, lastMove.to);
        // Castling: the rook comes along
        if (target.type === 'k' && Math.abs(FILES.indexOf(lastMove.from[0]) - FILES.indexOf(lastMove.to[0])) === 2) {
          const rank = lastMove.to[1];
          const [rookFrom, rookTo] = lastMove.to[0] === 'g' ? [`h${rank}`, `f${rank}`] : [`a${rank}`, `d${rank}`];
          const rook = refs.pieces.get(rookFrom);
          if (rook) {
            refs.pieces.delete(rookFrom);
            refs.pieces.set(rookTo, rook);
            rook.userData.square = rookTo;
            animate(rook, rookTo);
          }
        }
      }
    }

    // Everything else (promotion, en passant, undo, jumping through history) snaps
    for (const [sq, mesh] of [...refs.pieces]) {
      const want = desired.get(sq);
      if (!want || want.type !== mesh.userData.type || want.color !== mesh.userData.color) {
        if (!refs.animations.some(a => a.mesh === mesh)) mesh.removeFromParent();
        else if (want) {
          // a promoted pawn: let the slide finish, then swap the piece
          setTimeout(() => { mesh.removeFromParent(); refs.pieces.set(sq, makePiece(want.type, want.color, sq)); refs.invalidate(); }, 330);
          continue;
        }
        refs.pieces.delete(sq);
      }
    }
    for (const [sq, want] of desired) {
      if (!refs.pieces.has(sq)) refs.pieces.set(sq, makePiece(want.type, want.color, sq));
    }
    setSelected(null);
    refs.invalidate();
  }, [fen, ready]);

  // Highlights: last move, selection, legal targets, check
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    refs.overlays.children.slice().forEach(child => {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      child.removeFromParent();
    });
    const tile = (sq: string, color: string, opacity: number) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      const [x, z] = squareToXZ(sq);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, 0.002, z);
      refs.overlays.add(mesh);
    };
    if (highlightLastMove && lastMove) {
      tile(lastMove.from, '#FFD60A', 0.28);
      tile(lastMove.to, '#FFD60A', 0.38);
    }
    if (game.inCheck()) {
      const king = game.board().flat().find(c => c && c.type === 'k' && c.color === game.turn());
      if (king) tile(king.square, '#FF453A', 0.55);
    }
    if (selected) {
      tile(selected, '#0A84FF', 0.45);
      if (showLegalMoves) {
        for (const m of game.moves({ square: selected, verbose: true }) as Move[]) {
          const [x, z] = squareToXZ(m.to);
          const capture = !!m.captured;
          const geo = capture ? new THREE.RingGeometry(0.38, 0.46, 40) : new THREE.CircleGeometry(0.13, 32);
          const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#0A0A0A', transparent: true, opacity: capture ? 0.35 : 0.3, depthWrite: false }));
          mesh.rotation.x = -Math.PI / 2;
          mesh.position.set(x, 0.004, z);
          refs.overlays.add(mesh);
        }
      }
    }
    refs.invalidate();
  }, [selected, fen, lastMove, showLegalMoves, highlightLastMove, ready]);

  return (
    <div className="relative w-full select-none" data-ds-keep>
      <div ref={hostRef} className="w-full aspect-[4/3] rounded-[14px] overflow-hidden" role="img" aria-label={t('board.spatialLabel', '3D chess board. Drag to rotate; tap a piece, then a square, to move.')} />
      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
        <Segmented
          label={t('board.room', 'Room')}
          value={roomKind}
          options={ROOM_KINDS.map(kind => [kind, t(ROOM_LABEL_KEYS[kind][0], ROOM_LABEL_KEYS[kind][1])] as const)}
          onChange={kind => updateSettings({ spatialRoom: kind })}
        />
        <Segmented
          label={t('board.light', 'Light')}
          value={lightPref}
          options={[
            ['auto', t('board.lightAuto', 'Auto')],
            ['day', t('board.lightDay', 'Day')],
            ['night', t('board.lightNight', 'Night')],
          ] as const}
          onChange={light => updateSettings({ spatialLight: light })}
        />
      </div>
      <p className="mt-2 text-center text-[12px] text-[var(--ds-text-3,rgba(255,255,255,0.45))]">{t('board.spatialHint', 'Drag to rotate · Tap a piece, then a square')}</p>
    </div>
  );
};

/** A small segmented control for the room and light pickers. */
function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-0.5 p-0.5 rounded-[9px] bg-[var(--ds-fill,rgba(255,255,255,0.06))]">
      {options.map(([v, text]) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={`px-2.5 py-1 rounded-[7px] text-[12px] font-medium transition-colors ${on ? 'bg-[var(--ds-elevated,rgba(255,255,255,0.14))] text-[var(--ds-text,#fff)] shadow-[0_1px_3px_rgba(0,0,0,0.2)]' : 'text-[var(--ds-text-2,rgba(255,255,255,0.6))] hover:text-[var(--ds-text,#fff)]'}`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

export default SpatialBoard;
