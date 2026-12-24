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
import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { pieceParts } from './spatialPieces';
import { FigureSet, figureMaterial, loadFigures } from './spatial/kurdishFigures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ContactShadows, MergedPiece, mergePiece } from './spatial/pieceMesh';
import { occupancyFromBoard, planTransition, Occupancy } from './spatial/movePlan';
import { CAMERA_VIEWS, CameraView, LIMITS, Pose, presetPose } from './spatial/cameraPresets';
import { AdaptiveQuality, PROFILES, QualityLevel, QualitySetting, QUALITY_LEVELS, resolveLevel } from './spatial/quality';
import { RestingStill } from './spatial/refine';
import { SpatialFxPlayer } from '../fx/spatialFx';
import { chessEvents } from '../fx/manager';
import { BoardFxLayer } from '../fx/BoardFxLayer';
import { pieceLook3D, pieceShapeFor, pieceTrim, pieceScale, FIGURE_FINISH, pieceYaw, type PieceShape } from './spatial/pieceLooks';
import { SpatialControls } from './spatial/SpatialControls';
import { WorldBoard } from './spatial/WorldBoard';
import { defaultRoom, isWorldRoom } from './spatial/worldRooms';

export interface SpatialBoardProps {
  game: Chess;
  isFlipped: boolean;
  boardTheme: BoardThemeId;
  lastMove: { from: string; to: string } | null;
  onMove: (from: Square, to: Square) => void;
  disabled?: boolean;
  showLegalMoves?: boolean;
  highlightLastMove?: boolean;
  /** Squares a coach hint points at. */
  hintSquares?: string[];
  /** The side that may plan its next move while the other side thinks. */
  planFor?: 'w' | 'b' | null;
  /** Arrows from the page, such as a hint or the engine's best move. */
  arrows?: { from: string; to: string }[];
  /** Only the board, as in a shop preview: nothing under it. */
  bare?: boolean;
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

function buildBoard(look: BoardLook, onTexture?: () => void): BoardBuild {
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
  // A board drawn from a picture (the Kurdish inlay) shares one material: each square shows its own part
  const picture = look.squaresImage
    ? own(new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}${look.squaresImage}`, () => onTexture?.()))
    : null;
  if (picture) { picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 4; }
  const pictureMat = picture
    ? own(new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: picture, roughness: look.roughness, metalness: 0, clearcoat: look.clearcoat, clearcoatRoughness: 0.35 }))
    : null;
  const mats: [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial] = pictureMat ? [pictureMat, pictureMat] : [squareMaterial(look.light, 3), squareMaterial(look.dark, 9)];

  // 64 squares welded into two meshes (light, dark): two draw calls instead of sixty-four.
  // Each keeps its own slice of the grain and a softly rounded edge that catches the light.
  const base = new RoundedBoxGeometry(0.996, 0.1, 0.996, 2, 0.014);
  const lightGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];
  let n = 0;
  for (let f = 0; f < 8; f++) {
    for (let r = 1; r <= 8; r++) {
      const sq = `${FILES[f]}${r}`;
      const isLight = (f + r) % 2 === 0; // a1 is dark, h1 is light
      const geo = base.clone();
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const ox = ((n * 0.37) % 1) * 0.5;
      const oy = ((n * 0.61) % 1) * 0.5;
      if (picture) for (let i = 0; i < uv.count; i++) uv.setXY(i, (f + uv.getX(i)) / 8, (r - 1 + uv.getY(i)) / 8);
      else for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 + ox, uv.getY(i) * 0.5 + oy);
      n++;
      const [x, z] = squareToXZ(sq);
      geo.translate(x, -0.05, z);
      (isLight ? lightGeos : darkGeos).push(geo);
    }
  }
  base.dispose();
  for (const [list, mat] of [[lightGeos, mats[0]], [darkGeos, mats[1]]] as const) {
    const merged = own(mergeGeometries(list, false)!);
    list.forEach(g => g.dispose());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const squares: THREE.Mesh[] = [];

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
  body.castShadow = true;
  group.add(body);
  const border = new THREE.Mesh(own(ring(9.5, 8.04, 0.12, 0.0, 0.14, 0.02, 0.035)), frameMat);
  border.castShadow = true;
  border.receiveShadow = true;
  group.add(border);
  const inlayMat = own(new THREE.MeshStandardMaterial({ color: look.inlay, roughness: 0.35, metalness: 0.5 }));
  const inlay = new THREE.Mesh(own(ring(8.12, 8.02, 0, 0, 0.03, 0.016)), inlayMat);
  group.add(inlay);

  // Coordinates on all four sides, upright from either player's seat, drawn once into one texture
  const LABEL_SIZE = 9.5, ATLAS = 2048, K = ATLAS / LABEL_SIZE;
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = ATLAS;
  const actx = atlas.getContext('2d')!;
  actx.fillStyle = look.inlay;
  actx.font = `600 ${Math.round(0.223 * K)}px "Space Grotesk", Inter, system-ui, sans-serif`;
  actx.textAlign = 'center';
  actx.textBaseline = 'middle';
  const put = (text: string, x: number, z: number, flip: boolean) => {
    actx.save();
    actx.translate((x + LABEL_SIZE / 2) * K, (z + LABEL_SIZE / 2) * K);
    if (flip) actx.rotate(Math.PI);
    actx.fillText(text, 0, 0.02 * K);
    actx.restore();
  };
  for (let i = 0; i < 8; i++) {
    const [fx] = squareToXZ(`${FILES[i]}1`);
    const [, rz] = squareToXZ(`a${i + 1}`);
    put(FILES[i].toUpperCase(), fx, 4.36, false);
    put(FILES[i].toUpperCase(), fx, -4.36, true);
    put(String(i + 1), -4.36, rz, false);
    put(String(i + 1), 4.36, rz, true);
  }
  if (look.emblem === 'sun') {
    const sunTex = own(sunTexture(look.inlay));
    const img = sunTex.image as HTMLCanvasElement;
    const sz = 0.56 * K;
    for (const flip of [false, true]) {
      actx.save();
      actx.translate((LABEL_SIZE / 2) * K, (LABEL_SIZE / 2 + (flip ? -4.36 : 4.36)) * K);
      if (flip) actx.rotate(Math.PI);
      actx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
      actx.restore();
    }
  }
  const atlasTex = own(new THREE.CanvasTexture(atlas));
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = 8;
  const labels = new THREE.Mesh(own(new THREE.PlaneGeometry(LABEL_SIZE, LABEL_SIZE)), own(new THREE.MeshBasicMaterial({ map: atlasTex, transparent: true, depthWrite: false })));
  labels.rotation.x = -Math.PI / 2;
  labels.position.y = 0.026;
  group.add(labels);

  return { group, squares, dispose: () => disposables.forEach(d => d.dispose()) };
}

const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};


/* ------------------------------------------------------------------ *
 * Component
 * ------------------------------------------------------------------ */

type Anim = {
  mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; start: number; duration: number; lift: number;
  kind: 'slide' | 'out' | 'in'; done?: () => void;
};
type Pulse = { mesh: THREE.Mesh; start: number; duration: number };

/** One piece's geometry in the shapes on the board: a loaded figure, or Staunton built once and kept for the board's life. */
function mergedFor(refs: { merged: Map<string, MergedPiece>; figures: FigureSet | null }, type: string, color: 'w' | 'b'): MergedPiece {
  const figure = refs.figures?.get(type);
  if (figure) return { body: figure };
  const key = `${type}${color}`;
  let m = refs.merged.get(key);
  if (!m) {
    const trim = pieceTrim(color);
    m = mergePiece(pieceParts(type), { accent: new THREE.Color(trim.accent), felt: new THREE.Color(trim.felt) });
    refs.merged.set(key, m);
  }
  return m;
}

interface SceneRefs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  board: BoardBuild | null;
  /** Pieces by the square the engine says they are on. */
  pieces: Map<string, THREE.Group>;
  /** Every piece mesh still in the scene, including ones fading out. */
  live: Set<THREE.Object3D>;
  overlays: THREE.Group;
  contact: ContactShadows;
  materials: { w: THREE.Material; b: THREE.Material; wTrim: THREE.Material; bTrim: THREE.Material; wFigure: THREE.Material; bFigure: THREE.Material };
  /** The sculpted figures on the board now, or null while it shows the Staunton shapes. */
  figures: FigureSet | null;
  merged: Map<string, MergedPiece>;
  /** The piece shapes on the board now; a change rebuilds every piece. */
  shape?: PieceShape;
  key: THREE.DirectionalLight;
  lamps: THREE.Group;
  cameraPreset: CameraPreset;
  /** The room's ceiling parts, hidden while the camera is above them. */
  overhead: Room['overhead'] | null;
  invalidate: () => void;
  animations: Anim[];
  pulses: Pulse[];
  /** Chess event effects (src/fx): each returns false once it has finished. */
  fxTicks: ((now: number) => boolean)[];
  fx?: SpatialFxPlayer;
  flyTo: (pose: Pose, instant?: boolean) => void;
  applyLevel: (level: QualityLevel) => void;
  level: QualityLevel;
  cancelDrag?: () => void;
  room?: Room | null;
}

/** The dot that marks a square the selected piece can go to. */
const DOT_RADIUS = 0.13;
const DEFAULT_CAMERA: CameraPreset = { y: 8.6, z: 16.2, targetY: 1.8 };

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const slideMs = (from: THREE.Vector3, to: THREE.Vector3) => Math.min(560, 190 + 85 * Math.hypot(to.x - from.x, to.z - from.z));

const readReduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const deviceHints = () => ({
  coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  deviceMemory: (navigator as unknown as { deviceMemory?: number }).deviceMemory,
  cores: navigator.hardwareConcurrency,
});

const RoomBoard: React.FC<SpatialBoardProps> = ({
  game,
  isFlipped,
  boardTheme,
  lastMove,
  onMove,
  disabled = false,
  showLegalMoves = true,
  highlightLastMove = true,
  hintSquares,
  onUnsupported,
}) => {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const roomKind: RoomKind = ROOM_KINDS.find(k => k === settings.spatialRoom) ?? 'terrace';
  const lightPref = settings.spatialLight ?? 'auto';
  const qualitySetting: QualitySetting = settings.spatialQuality ?? 'auto';
  const effectsOn = settings.spatialEffects !== false;

  // The room belongs to the 3D scene, not to the app theme. "Auto" light follows the app's own
  // light/dark switch, but not the eight identities: while one is active Auto means Night, and
  // the studio backdrop keeps the colour it has with the default board. An explicit Day or Night is always honoured.
  const readAppState = () => {
    const root = document.documentElement;
    const identity = root.hasAttribute('data-identity');
    return { mode: (!identity && root.getAttribute('data-color-mode') === 'light' ? 'light' : 'dark') as 'light' | 'dark', identity };
  };
  const [appState, setAppState] = useState(readAppState);
  useEffect(() => {
    const observer = new MutationObserver(() => setAppState(prev => { const n = readAppState(); return n.mode === prev.mode && n.identity === prev.identity ? prev : n; }));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode', 'data-identity'] });
    return () => observer.disconnect();
  }, []);
  const mood: RoomMood = lightPref === 'auto' ? (appState.mode === 'light' ? 'day' : 'night') : lightPref;
  const look = React.useMemo(() => boardLook(boardTheme), [boardTheme]);
  // With an identity active the studio keeps the tint it has with the app's default board, whatever board the identity brings
  const studioTint = appState.identity ? boardLook('obsidian-blue').dark : look.dark;

  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneRefs | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [ready, setReady] = useState(false);
  const [gfxLost, setGfxLost] = useState(false);
  const [view, setView] = useState<CameraView>('player');
  const [isFs, setIsFs] = useState(false);
  const [liveLevel, setLiveLevel] = useState<QualityLevel>('high');
  const propsRef = useRef({ game, disabled, onMove, selected, isFlipped, effectsOn, qualitySetting, showLegalMoves });
  propsRef.current = { game, disabled, onMove, selected, isFlipped, effectsOn, qualitySetting, showLegalMoves };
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
    const hints = deviceHints();
    let level = resolveLevel(propsRef.current.qualitySetting, hints);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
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
    controls.minDistance = LIMITS.minDistance;
    controls.maxDistance = LIMITS.maxDistance;
    controls.minPolarAngle = LIMITS.minPolar;
    controls.maxPolarAngle = LIMITS.maxPolar;
    controls.target.set(0, 1.8, 0);
    // One finger turns the view (or drags a piece), two fingers pinch to zoom and twist to turn
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };

    // Cinematic studio light: soft key with shadows, cool fill, warm rim
    scene.add(new THREE.HemisphereLight('#ffffff', '#3a3530', 0.12));
    // The lamps stand round the player's seat and turn with it when the board is flipped
    const lamps = new THREE.Group();
    scene.add(lamps);
    // from the side and a little behind the board, so shadows fall across the squares and show each piece's shape
    const key = new THREE.DirectionalLight('#fff5e8', 1.7);
    key.position.set(-7.5, 9.5, -3.2);
    key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -6.6, right: 6.6, top: 6.6, bottom: -6.6, near: 2, far: 26 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    const fill = new THREE.DirectionalLight('#dbe6ff', 0.32);
    fill.position.set(5, 5, 8);
    // low behind the board: it draws the outline of the pieces, and its mirror image stays off the squares
    const rim = new THREE.DirectionalLight('#ffd9a8', 0.6);
    rim.position.set(3, 1.5, -9);
    lamps.add(key, fill, rim);

    const overlays = new THREE.Group();
    scene.add(overlays);
    const contact = new ContactShadows(40, 0.5);
    scene.add(contact.mesh);
    // the square under a dragged piece
    const hoverTile = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false }));
    hoverTile.rotation.x = -Math.PI / 2;
    hoverTile.position.y = 0.006;
    hoverTile.visible = false;
    scene.add(hoverTile);

    const materials = {
      // ivory and ebony: lacquered, with a soft sheen
      w: new THREE.MeshPhysicalMaterial({ color: '#efe6d3', roughness: 0.34, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.16 }),
      b: new THREE.MeshPhysicalMaterial({ color: '#1b1918', roughness: 0.26, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.08 }),
      // trim carries its own colours per vertex (inlays and the felt underside)
      wTrim: new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.5 }),
      bTrim: new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.35, metalness: 0.6 }),
      wFigure: figureMaterial({ ...pieceLook3D('kurdish').w, ...FIGURE_FINISH.w }),
      bFigure: figureMaterial({ ...pieceLook3D('kurdish').b, ...FIGURE_FINISH.b }),
    };

    let needsRender = true;
    let gfxOut = false;
    const applyLevel = (next: QualityLevel) => {
      level = next;
      refs.level = next;
      const prof = PROFILES[next];
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prof.dprCap));
      const shadows = prof.shadowMap > 0;
      if (renderer.shadowMap.enabled !== shadows) {
        renderer.shadowMap.enabled = shadows;
        scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { x.needsUpdate = true; }); });
      }
      key.castShadow = shadows;
      if (shadows && key.shadow.mapSize.x !== prof.shadowMap) {
        key.shadow.mapSize.set(prof.shadowMap, prof.shadowMap);
        key.shadow.map?.dispose();
        key.shadow.map = null;
      }
      contact.mesh.visible = prof.contactShadows;
      resize();
      setLiveLevel(next);
    };
    const refs: SceneRefs = {
      renderer, scene, camera, controls, board: null, overlays, contact, materials, key, lamps, cameraPreset: DEFAULT_CAMERA, overhead: null,
      pieces: new Map(), live: new Set(), merged: new Map(), figures: null, animations: [], pulses: [], fxTicks: [], level,
      invalidate: () => { needsRender = true; },
      flyTo: () => {}, applyLevel,
    };
    sceneRef.current = refs;
    controls.addEventListener('change', refs.invalidate);

    function resize() {
      const w = host!.clientWidth;
      const h = host!.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRender = true;
    }
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    // ---- camera moves: a short eased flight, cancelled the moment the player touches the view
    let tween: { fp: THREE.Vector3; tp: THREE.Vector3; ft: THREE.Vector3; tt: THREE.Vector3; start: number; dur: number } | null = null;
    refs.flyTo = (pose, instant) => {
      const tp = new THREE.Vector3(...pose.position), tt = new THREE.Vector3(...pose.target);
      if (instant || readReduced()) {
        tween = null;
        camera.position.copy(tp);
        controls.target.copy(tt);
        controls.update();
        needsRender = true;
        return;
      }
      tween = { fp: camera.position.clone(), tp, ft: controls.target.clone(), tt, start: performance.now(), dur: 520 };
    };
    const cancelTween = () => { tween = null; };
    controls.addEventListener('start', cancelTween);

    // ---- picking: pieces first, then the board plane, whichever the ray reaches first
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const planePoint = new THREE.Vector3();
    const setRay = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
    };
    const squareAtPlane = (): { sq: Square; x: number; z: number } | null => {
      if (!raycaster.ray.intersectPlane(plane, planePoint)) return null;
      const f = Math.floor(planePoint.x + 4), r = Math.floor(-planePoint.z + 4);
      if (f < 0 || f > 7 || r < 0 || r > 7) return null;
      return { sq: `${FILES[f]}${r + 1}` as Square, x: planePoint.x, z: planePoint.z };
    };
    /** The legal-move dot under the pointer. Dots show through the pieces in front of them, so a tap on one means that square. */
    const dotUnder = (): Square | null => {
      const { game: g, selected: sel, showLegalMoves: dots } = propsRef.current;
      const spot = sel && dots ? squareAtPlane() : null;
      if (!sel || !spot) return null;
      const [x, z] = squareToXZ(spot.sq);
      if (Math.hypot(spot.x - x, spot.z - z) > DOT_RADIUS + 0.05) return null;
      return (g.moves({ square: sel, verbose: true }) as Move[]).some(m => m.to === spot.sq && !m.captured) ? spot.sq : null;
    };
    const pick = (e: PointerEvent): Square | null => {
      setRay(e);
      const dot = dotUnder();
      if (dot) return dot;
      const hit = raycaster.intersectObjects([...refs.pieces.values()], true)[0];
      const ground = raycaster.ray.intersectPlane(plane, planePoint) ? raycaster.ray.origin.distanceTo(planePoint) : Infinity;
      if (hit && hit.distance <= ground + 0.05) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj && !obj.userData.square) obj = obj.parent;
        if (obj) return obj.userData.square as Square;
      }
      return squareAtPlane()?.sq ?? null;
    };

    // ---- tap to move, or drag a piece. The engine decides legality; this only reports squares.
    type Drag = { sq: Square; mesh: THREE.Group; id: number; x: number; y: number; active: boolean };
    let drag: Drag | null = null;
    let tapFrom: { x: number; y: number } | null = null;
    const returnHome = (mesh: THREE.Object3D, sq: string) => {
      const [x, z] = squareToXZ(sq);
      const to = new THREE.Vector3(x, 0, z);
      refs.animations = refs.animations.filter(a => a.mesh !== mesh);
      refs.animations.push({ mesh, from: mesh.position.clone(), to, start: performance.now(), duration: readReduced() ? 1 : 200, lift: 0, kind: 'slide' });
      needsRender = true;
    };
    const endDrag = () => {
      hoverTile.visible = false;
      controls.enabled = true;
      drag = null;
    };
    const onPointerDown = (e: PointerEvent) => {
      if (gfxOut) return;
      tapFrom = { x: e.clientX, y: e.clientY };
      const { game: g, disabled: off } = propsRef.current;
      if (off || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const sq = pick(e);
      const mesh = sq ? refs.pieces.get(sq) : undefined;
      if (sq && mesh && mesh.userData.color === g.turn()) {
        controls.enabled = false; // this finger belongs to the piece, not the camera
        drag = { sq, mesh, id: e.pointerId, x: e.clientX, y: e.clientY, active: false };
        try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
        drag.active = true;
        if (propsRef.current.selected !== drag.sq) handlePick(drag.sq);
        refs.animations = refs.animations.filter(a => a.mesh !== drag!.mesh);
      }
      setRay(e);
      const hit = squareAtPlane();
      const px = hit ? hit.x : planePoint.x, pz = hit ? hit.z : planePoint.z;
      drag.mesh.position.set(Math.max(-4.3, Math.min(4.3, px)), 0.55, Math.max(-4.3, Math.min(4.3, pz)));
      if (hit) { const [hx, hz] = squareToXZ(hit.sq); hoverTile.position.set(hx, 0.006, hz); hoverTile.visible = true; } else hoverTile.visible = false;
      needsRender = true;
    };
    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (drag && e.pointerId === drag.id) {
        const d = drag;
        try { renderer.domElement.releasePointerCapture(d.id); } catch {}
        endDrag();
        if (!d.active) { if (!cancelled) handlePick(d.sq); tapFrom = null; return; }
        tapFrom = null;
        setRay(e);
        const to = cancelled ? null : squareAtPlane()?.sq ?? null;
        const { game: g, onMove: move } = propsRef.current;
        const legal = to && to !== d.sq && (g.moves({ square: d.sq, verbose: true }) as Move[]).some(m => m.to === to);
        if (legal && to) {
          const before = g.fen();
          setSelected(null);
          move(d.sq, to);
          // a promotion choice (or a refused move) leaves the position unchanged: put the piece back
          setTimeout(() => { if (propsRef.current.game.fen() === before && d.mesh.parent) returnHome(d.mesh, d.sq); }, 260);
        } else {
          returnHome(d.mesh, d.sq);
        }
        return;
      }
      if (!tapFrom || cancelled) { tapFrom = null; return; }
      const moved = Math.hypot(e.clientX - tapFrom.x, e.clientY - tapFrom.y);
      tapFrom = null;
      if (moved > 6) return;
      handlePick(pick(e));
    };
    const onPointerUp = (e: PointerEvent) => finish(e, false);
    const onPointerCancel = (e: PointerEvent) => finish(e, true);
    // capture phase, so the camera controls see `enabled = false` before they start turning
    renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    refs.cancelDrag = () => { if (drag) { returnHome(drag.mesh, drag.sq); endDrag(); } };

    // ---- WebGL context loss: say so, keep the game, redraw when the browser gives the context back
    const onLost = (e: Event) => { e.preventDefault(); gfxOut = true; setGfxLost(true); };
    const onRestored = () => { gfxOut = false; setGfxLost(false); applyLevel(level); needsRender = true; };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    let visible = true;
    const io = new IntersectionObserver(entries => { visible = entries.some(en => en.isIntersecting); if (visible) needsRender = true; });
    io.observe(host);

    // quality: start from the device, and in Auto step down only if frames are slow while redrawing
    const adaptive = new AdaptiveQuality(level);
    let lastRenderAt = 0;
    applyLevel(level);
    resize();

    // read-only hooks for tests and profiling (no behaviour attached)
    (window as unknown as { __spatial?: unknown }).__spatial = {
      info: renderer.info,
      get level() { return level; },
      get camera() { return camera.position.toArray(); },
      get target() { return controls.target.toArray(); },
      get lost() { return gfxOut; },
      /** The resting picture: drawings made and wanted, and whether this device skips it. */
      get still() { return { made: still.progress[0], wanted: still.progress[1], off: still.off }; },
      /** Lets a test on a machine without a graphics chip wait for the resting picture. */
      waitForStill() { still.patience = Infinity; still.off = false; },
      /** A fingerprint of the room layer (backdrop, fog, light, every object), for the background-preservation test. */
      get roomSignature() {
        const r = refs.room;
        if (!r) return '';
        const f = (n: number) => n.toFixed(3);
        const parts: string[] = [
          `bg:${(scene.background as THREE.Color | null)?.getHexString()}`,
          `fog:${scene.fog ? (scene.fog as THREE.Fog).color.getHexString() + f((scene.fog as THREE.Fog).near) + f((scene.fog as THREE.Fog).far) : 'none'}`,
          `exp:${f(renderer.toneMappingExposure)}`,
          `key:${key.color.getHexString()}${f(key.intensity)}`,
          `env:${f(scene.environmentIntensity)}`,
        ];
        r.group.traverse(o => {
          const m = o as THREE.Mesh;
          let line = `${o.type}|${f(o.position.x)},${f(o.position.y)},${f(o.position.z)}|${f(o.scale.x)},${f(o.scale.y)},${f(o.scale.z)}|${f(o.rotation.x)},${f(o.rotation.y)},${f(o.rotation.z)}|${o.visible}`;
          if (m.isMesh) {
            const mat = Array.isArray(m.material) ? m.material[0] : m.material;
            line += `|${m.geometry.attributes.position.count}|${(mat as THREE.MeshStandardMaterial).color?.getHexString?.() ?? ''}|${f((mat as THREE.MeshStandardMaterial).roughness ?? 0)}`;
          }
          parts.push(line);
        });
        let h = 5381;
        const text = parts.join('\n');
        for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
        return `${parts.length}:${h >>> 0}`;
      },
      get pieceCount() { return refs.pieces.size; },
      /** Chess event effects running or holding in the scene. */
      get fxActive() { return refs.fx?.active ?? 0; },
      /** Rotation of the piece on a square (for the event effect tests). */
      pieceTilt: (sq: string) => { const m = refs.pieces.get(sq); return m ? [m.rotation.x, m.rotation.z, m.scale.x] : null; },
      get squares() { return [...refs.pieces.keys()].sort(); },
      get animating() { return refs.animations.length; },
      project: (sq: string, height = 0.3, dz = 0) => {
        const [x, z] = squareToXZ(sq);
        const v = new THREE.Vector3(x, height, z + dz).project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
    };

    const still = new RestingStill(renderer, scene, camera, key);
    let restingSince = 0;
    const tmp = new THREE.Vector3();
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || gfxOut) return;
      if (tween) {
        const t = Math.min(1, (now - tween.start) / tween.dur);
        const e = easeInOut(t);
        camera.position.lerpVectors(tween.fp, tween.tp, e);
        controls.target.lerpVectors(tween.ft, tween.tt, e);
        if (t >= 1) tween = null;
        needsRender = true;
      }
      const moving = controls.update();
      let pieceMoved = false;
      if (refs.animations.length) {
        needsRender = true;
        pieceMoved = true;
        refs.animations = refs.animations.filter(a => {
          const t = Math.min(1, (now - a.start) / a.duration);
          if (a.kind === 'in') {
            a.mesh.scale.setScalar(pieceScale(refs.shape ?? 'staunton') * easeOut(t));
          } else {
            const ease = easeInOut(t);
            tmp.lerpVectors(a.from, a.to, ease);
            a.mesh.position.set(tmp.x, tmp.y + Math.sin(Math.PI * t) * a.lift, tmp.z);
            if (a.kind === 'out') a.mesh.scale.setScalar(pieceScale(refs.shape ?? 'staunton') * (1 - ease));
          }
          if (t >= 1) {
            if (a.kind === 'out') { a.mesh.removeFromParent(); refs.live.delete(a.mesh); }
            a.done?.();
          }
          return t < 1;
        });
      }
      if (refs.pulses.length) {
        needsRender = true;
        refs.pulses = refs.pulses.filter(p => {
          const t = Math.min(1, (now - p.start) / p.duration);
          p.mesh.scale.setScalar(1 + easeOut(t) * 1.5);
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - t);
          if (t >= 1) { p.mesh.removeFromParent(); p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); }
          return t < 1;
        });
      }
      if (refs.fxTicks.length) {
        needsRender = true;
        pieceMoved = true;
        refs.fxTicks = refs.fxTicks.filter(f => f(now));
      }
      if (pieceMoved || drag?.active) contact.sync(refs.live);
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
        still.stop();
        restingSince = now;
        if (propsRef.current.qualitySetting === 'auto') {
          if (lastRenderAt) { const drop = adaptive.push(now - lastRenderAt); if (drop) applyLevel(drop); }
          lastRenderAt = now;
        }
      } else {
        lastRenderAt = 0;
        // Nothing has moved for a moment: spend the pause on a better picture
        if (!drag && !tapFrom && now - restingSince > 220) still.step(level, now);
      }
    };
    raf = requestAnimationFrame(loop);
    setReady(true);

    return () => {
      cancelAnimationFrame(raf);
      delete (window as unknown as { __spatial?: unknown }).__spatial;
      refs.fx?.dispose();
      still.dispose();
      refs.board?.dispose();
      Object.values(refs.materials).forEach(m => m.dispose());
      contact.dispose();
      hoverTile.geometry.dispose();
      (hoverTile.material as THREE.Material).dispose();
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      controls.removeEventListener('start', cancelTween);
      controls.dispose();
      scene.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (mesh === contact.mesh) return;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      });
      refs.merged.forEach(m => { m.body.dispose(); m.trim?.dispose(); });
      // figures are shared by every board on the page: only this renderer's copy goes
      refs.figures?.forEach(g => g.dispose());
      Object.values(materials).forEach(m => m.dispose());
      refs.pulses.forEach(p => { p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); });
      envTexture.dispose();
      pmrem.dispose();
      renderer.dispose();
      // Hand the GPU context back now: browsers keep only ~16 and drop the oldest.
      renderer.forceContextLoss();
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

  // Quality follows the setting
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    refs.applyLevel(resolveLevel(qualitySetting, deviceHints()));
    refs.invalidate();
  }, [qualitySetting, ready]);

  // The board is rebuilt in the chosen theme's material, frame and colours
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const build = buildBoard(look, () => refs.invalidate());
    refs.scene.add(build.group);
    refs.board = build;
    refs.invalidate();
    return () => {
      refs.scene.remove(build.group);
      build.dispose();
      if (refs.board === build) refs.board = null;
    };
  }, [look, ready]);

  // The pieces take the colour and finish of the piece style chosen in Settings
  const pieceTheme = settings.pieceTheme;
  const wantsFigures = pieceShapeFor(pieceTheme) === 'kurdish';
  // The figures are downloaded; if that takes long or fails, Staunton pieces stand in so a game can always be played
  const [figures, setFigures] = useState<FigureSet | null>(null);
  const [standIn, setStandIn] = useState(false);
  const figureDetail = liveLevel === 'high' ? 'full' : 'light';
  useEffect(() => {
    if (!wantsFigures || !ready) return;
    let current = true;
    const slow = setTimeout(() => setStandIn(true), 1200);
    loadFigures(figureDetail)
      .then(set => { if (current) setFigures(set); })
      .catch(() => { if (current) setStandIn(true); })
      .finally(() => clearTimeout(slow));
    return () => { current = false; clearTimeout(slow); };
  }, [wantsFigures, figureDetail, ready]);
  const shownFigures = wantsFigures ? figures : null;
  const pieceShape: PieceShape | null = !wantsFigures ? 'staunton' : figures ? 'kurdish' : standIn ? 'staunton' : null;
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const look = pieceLook3D(pieceTheme);
    (['w', 'b'] as const).forEach(side => {
      const m = refs.materials[side] as THREE.MeshPhysicalMaterial;
      const f = look[side];
      m.color.set(f.color);
      m.roughness = f.roughness;
      m.metalness = f.metalness;
      m.clearcoat = f.clearcoat;
      m.needsUpdate = true;
    });
    refs.invalidate();
  }, [pieceTheme, ready]);

  // The room around the table, in the chosen light
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const room: Room = buildRoom(roomKind, mood, { tint: studioTint, light: refs.level !== 'high', onChange: () => refs.invalidate() });
    refs.scene.add(room.group);
    refs.scene.fog = room.fog;
    refs.scene.background = room.background;
    refs.renderer.toneMappingExposure = room.lighting.exposure;
    refs.key.color.set(room.lighting.key);
    refs.key.intensity = room.lighting.keyIntensity;
    refs.scene.environmentIntensity = room.lighting.env;
    refs.cameraPreset = room.camera ?? DEFAULT_CAMERA;
    refs.overhead = room.overhead ?? null;
    refs.room = room;
    refs.invalidate();
    return () => {
      refs.scene.remove(room.group);
      refs.overhead = null;
      if (refs.room === room) refs.room = null;
      room.dispose();
    };
    // the studio backdrop takes the board theme's colour (not an app identity's); the other rooms ignore it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomKind, mood, roomKind === 'studio' ? studioTint ?? '' : '', ready]);

  // Camera faces the side at the bottom of the 2D board
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    // High enough to see every piece, low enough to see the room behind the board
    refs.flyTo(presetPose('player', refs.cameraPreset, isFlipped), true);
    refs.lamps.rotation.y = isFlipped ? Math.PI : 0;
    setView('player');
    refs.invalidate();
  }, [isFlipped, roomKind, ready]);

  const goView = useCallback((v: CameraView) => {
    const refs = sceneRef.current;
    if (!refs) return;
    refs.flyTo(presetPose(v, refs.cameraPreset, propsRef.current.isFlipped));
    setView(v);
    refs.invalidate();
  }, []);

  // Keyboard: arrows turn and tilt the view, + and - zoom, 0 or R resets, 1 to 5 pick a view
  const onKeyDown = (e: React.KeyboardEvent) => {
    const refs = sceneRef.current;
    if (!refs || e.target !== e.currentTarget) return;
    const { camera, controls } = refs;
    const off = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft': sph.theta -= 0.15; break;
      case 'ArrowRight': sph.theta += 0.15; break;
      case 'ArrowUp': sph.phi = Math.max(LIMITS.minPolar, sph.phi - 0.08); break;
      case 'ArrowDown': sph.phi = Math.min(LIMITS.maxPolar, sph.phi + 0.08); break;
      case '+': case '=': sph.radius = Math.max(LIMITS.minDistance, sph.radius - 1); break;
      case '-': case '_': sph.radius = Math.min(LIMITS.maxDistance, sph.radius + 1); break;
      case '0': case 'r': case 'R': goView('player'); return;
      default: {
        const n = Number(e.key);
        if (n >= 1 && n <= CAMERA_VIEWS.length) { goView(CAMERA_VIEWS[n - 1]); return; }
        handled = false;
      }
    }
    if (!handled) return;
    e.preventDefault();
    camera.position.copy(controls.target).add(off.setFromSpherical(sph));
    controls.update();
    refs.invalidate();
  };

  // Chess event effects (src/fx/spatialFx): the same plans as the 2D board, drawn in the scene
  const fxFenRef = useRef(fen);
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs || !ready) return;
    const ghostMats: THREE.Material[] = [];
    const player = new SpatialFxPlayer({
      scene: refs.scene,
      squareToXZ,
      pieceAt: sq => refs.pieces.get(sq),
      sideMaterials: side => (side === 'w' ? [refs.materials.w, refs.materials.wTrim, refs.materials.wFigure] : [refs.materials.b, refs.materials.bTrim, refs.materials.bFigure]),
      ghostPiece: (type, color) => {
        const m = mergedFor(refs, type, color);
        const group = new THREE.Group();
        for (const geo of m.trim ? [m.body, m.trim] : [m.body]) {
          const mat = new THREE.MeshBasicMaterial({ color: color === 'w' ? '#f3ead8' : '#4a4038', transparent: true, opacity: 0, depthWrite: false });
          ghostMats.push(mat);
          group.add(new THREE.Mesh(geo, mat));
        }
        group.rotation.y = pieceYaw(refs.shape ?? 'staunton', type, color);
        group.scale.setScalar(pieceScale(refs.shape ?? 'staunton'));
        return group;
      },
      addTicker: fn => { refs.fxTicks.push(fn); refs.invalidate(); },
      isMoving: obj => refs.animations.some(a => a.mesh === obj),
      invalidate: () => refs.invalidate(),
      get particleScale() { return refs.level === 'low' ? 0.5 : refs.level === 'medium' ? 0.75 : 1; },
      get decorative() { return propsRef.current.effectsOn; },
    });
    refs.fx = player;
    let n = 0;
    const unsub = chessEvents.subscribe(({ event, plan }) => {
      if (!plan || event.fen !== fxFenRef.current) return;
      const conn = event.type === 'disconnect' || event.type === 'reconnect';
      const group = conn ? `conn:${(event as { side: string }).side}` : `${plan.event}:${++n}`;
      if (conn) player.clear(g => g === group);
      if (plan.cinematic) player.clear(g => !g.startsWith('conn:'));
      player.play(group, plan);
    });
    return () => {
      unsub();
      player.dispose();
      ghostMats.forEach(m => m.dispose());
      if (refs.fx === player) refs.fx = undefined;
    };
  }, [ready]);

  // Pieces: the position is the engine's; the board only animates the difference
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs || !pieceShape) return;
    fxFenRef.current = fen;
    // A new position ends the effects that held on the old one, and puts their pieces back first
    refs.fx?.clear(g => !g.startsWith('conn:'));
    refs.cancelDrag?.();
    const reduceMotion = readReduced();
    const fx = propsRef.current.effectsOn && !reduceMotion;

    // A change of piece shapes (Staunton or the Kurdish figures) redraws every piece in the new one
    if (refs.shape !== pieceShape || refs.figures !== shownFigures) {
      for (const mesh of refs.pieces.values()) { mesh.removeFromParent(); refs.live.delete(mesh); }
      refs.animations = refs.animations.filter(a => !(a.mesh as THREE.Object3D).userData?.square);
      refs.pieces.clear();
      refs.shape = pieceShape;
      refs.figures = shownFigures;
    }

    const makePiece = (type: string, color: 'w' | 'b', sq: string) => {
      const m = mergedFor(refs, type, color);
      const group = new THREE.Group();
      const body = new THREE.Mesh(m.body, m.trim ? refs.materials[color] : color === 'w' ? refs.materials.wFigure : refs.materials.bFigure);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);
      if (m.trim) {
        const trim = new THREE.Mesh(m.trim, color === 'w' ? refs.materials.wTrim : refs.materials.bTrim);
        trim.receiveShadow = true;
        group.add(trim);
      }
      // Staunton knights turn three-quarters; the figures face the opponent (see pieceYaw)
      group.rotation.y = pieceYaw(pieceShape, type, color);
      group.scale.setScalar(pieceScale(pieceShape));
      const [x, z] = squareToXZ(sq);
      group.position.set(x, 0, z);
      group.userData = { square: sq, type, color };
      refs.scene.add(group);
      refs.live.add(group);
      return group;
    };
    const drop = (mesh: THREE.Object3D) => { mesh.removeFromParent(); refs.live.delete(mesh); refs.animations = refs.animations.filter(a => a.mesh !== mesh); };
    const move = (mesh: THREE.Object3D, toSq: string, done?: () => void) => {
      const [x, z] = squareToXZ(toSq);
      const to = new THREE.Vector3(x, 0, z);
      mesh.userData.square = toSq;
      refs.animations = refs.animations.filter(a => a.mesh !== mesh);
      refs.animations.push({ mesh, from: mesh.position.clone(), to, start: performance.now(), duration: slideMs(mesh.position, to), lift: mesh.userData.type === 'n' ? 0.45 : 0.12, kind: 'slide', done });
    };
    const pulse = (sq: string) => {
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false }));
      const [x, z] = squareToXZ(sq);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, 0.008, z);
      refs.scene.add(mesh);
      refs.pulses.push({ mesh, start: performance.now(), duration: 420 });
    };

    const next: Occupancy = occupancyFromBoard(game.board() as never);
    const prev: Occupancy = new Map();
    for (const [sq, mesh] of refs.pieces) prev.set(sq, { type: mesh.userData.type, color: mesh.userData.color });
    const plan = planTransition(prev, next);

    if (!plan.snap && !reduceMotion) {
      const moving = plan.slides.map(s => ({ ...s, mesh: refs.pieces.get(s.from)! }));
      for (const s of moving) refs.pieces.delete(s.from);
      for (const sq of plan.captures) {
        const mesh = refs.pieces.get(sq);
        if (!mesh) continue;
        refs.pieces.delete(sq);
        refs.animations.push({ mesh, from: mesh.position.clone(), to: mesh.position.clone(), start: performance.now(), duration: 240, lift: 0, kind: 'out' });
        if (fx) pulse(sq);
      }
      for (const s of moving) { refs.pieces.set(s.to, s.mesh); move(s.mesh, s.to); }
      for (const pr of plan.promotions) {
        const pawn = refs.pieces.get(pr.from);
        if (!pawn) continue;
        refs.pieces.delete(pr.from);
        const want = next.get(pr.to)!;
        const queen = makePiece(want.type, want.color, pr.to);
        queen.visible = false;
        refs.pieces.set(pr.to, queen);
        move(pawn, pr.to, () => { drop(pawn); queen.visible = true; refs.invalidate(); });
      }
      for (const sq of plan.appears) {
        const want = next.get(sq)!;
        const mesh = makePiece(want.type, want.color, sq);
        mesh.scale.setScalar(0.001);
        refs.pieces.set(sq, mesh);
        refs.animations.push({ mesh, from: mesh.position.clone(), to: mesh.position.clone(), start: performance.now(), duration: 260, lift: 0, kind: 'in' });
      }
    }

    // Whatever is left (a jump through history, reduced motion, a first draw) is drawn as it is
    for (const [sq, mesh] of [...refs.pieces]) {
      const want = next.get(sq);
      if (!want || want.type !== mesh.userData.type || want.color !== mesh.userData.color) { drop(mesh); refs.pieces.delete(sq); }
      else if (reduceMotion || plan.snap) { drop(mesh); refs.pieces.delete(sq); }
    }
    for (const [sq, want] of next) if (!refs.pieces.has(sq)) refs.pieces.set(sq, makePiece(want.type, want.color, sq));
    contact_sync(refs);
    setSelected(null);
    refs.invalidate();
  }, [fen, ready, pieceShape, shownFigures]);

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
    const add = (geo: THREE.BufferGeometry, color: string, opacity: number, sq: string, y: number, hidden = false) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, ...(hidden ? { depthFunc: THREE.GreaterDepth } : {}) }));
      if (hidden) mesh.renderOrder = 3;
      const [x, z] = squareToXZ(sq);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      refs.overlays.add(mesh);
    };
    const tile = (sq: string, color: string, opacity: number) => add(new THREE.PlaneGeometry(1, 1), color, opacity, sq, 0.002);
    if (highlightLastMove && lastMove) {
      tile(lastMove.from, '#FFD60A', 0.28);
      tile(lastMove.to, '#FFD60A', 0.38);
    }
    hintSquares?.forEach(sq => { tile(sq, '#0A84FF', 0.35); add(new THREE.RingGeometry(0.4, 0.47, 40), '#FFFFFF', 0.9, sq, 0.005); });
    if (game.inCheck()) {
      const king = game.board().flat().find(c => c && c.type === 'k' && c.color === game.turn());
      if (king) {
        // red tile plus two concentric rings, so the warning is a shape and not only a colour
        tile(king.square, '#FF453A', 0.55);
        add(new THREE.RingGeometry(0.3, 0.35, 48), '#FFFFFF', 0.95, king.square, 0.006);
        add(new THREE.RingGeometry(0.36, game.isCheckmate() ? 0.47 : 0.42, 48), '#A3150E', 0.95, king.square, 0.005);
      }
    }
    if (selected) {
      tile(selected, '#0A84FF', 0.45);
      if (showLegalMoves) {
        for (const m of game.moves({ square: selected, verbose: true }) as Move[]) {
          const capture = !!m.captured;
          const geo = capture ? new THREE.RingGeometry(0.38, 0.46, 40) : new THREE.CircleGeometry(DOT_RADIUS, 32);
          add(geo, '#0A0A0A', capture ? 0.35 : 0.3, m.to, 0.004);
          // where a piece stands in front of the dot, it shows through
          if (!capture) {
            add(new THREE.CircleGeometry(DOT_RADIUS, 32), '#0A84FF', 0.8, m.to, 0.004, true);
            add(new THREE.RingGeometry(DOT_RADIUS, DOT_RADIUS + 0.03, 32), '#FFFFFF', 0.9, m.to, 0.004, true);
          }
        }
      }
    }
    refs.invalidate();
  }, [selected, fen, lastMove, showLegalMoves, highlightLastMove, hintSquares, ready]);

  const status = game.isCheckmate() ? t('board.statusMate', 'Checkmate') : game.inCheck() ? t('board.statusCheck', '{{side}} is in check', { side: game.turn() === 'w' ? t('board.white', 'White') : t('board.black', 'Black') }) : '';

  return (
    <div ref={rootRef} className={`relative w-full select-none ${isFs ? 'bg-black flex flex-col justify-center' : ''}`} data-ds-keep>
      <div
        tabIndex={0}
        role="group"
        aria-label={t('board.spatialLabel', '3D chess board. Drag to rotate; tap a piece, then a square, to move.')}
        aria-describedby="spatial-keys"
        onKeyDown={onKeyDown}
        className="relative rounded-[14px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-focus,#0A84FF)]"
      >
        <div ref={hostRef} className={`w-full overflow-hidden rounded-[14px] ${isFs ? 'h-[calc(100vh-7rem)]' : 'aspect-[4/3]'}`} />
        <BoardFxLayer fen={fen} isFlipped={isFlipped} mode="overlay" />
        {gfxLost && (
          <div role="status" className="absolute inset-0 flex items-center justify-center rounded-[14px] bg-black/60 text-white text-sm text-center px-6">
            {t('board.gfxLost', 'The graphics were interrupted by the browser. Your game is safe; the board will come back by itself.')}
          </div>
        )}
      </div>
      <p id="spatial-keys" className="sr-only">{t('board.spatialKeys', 'Arrow keys turn the view, plus and minus zoom, 0 resets, 1 to 5 choose a view.')}</p>
      <div role="status" aria-live="polite" className="sr-only">{status}</div>
      <SpatialControls view={view} onView={goView} rootRef={rootRef} level={liveLevel} onFullscreen={setIsFs} />
      <p className="mt-2 text-center text-[12px] text-[var(--ds-text-3,rgba(255,255,255,0.45))]">{t('board.spatialHint', 'Drag a piece or tap it, then a square · Drag empty space to rotate')}</p>
    </div>
  );
};

/** Keeps the soft contact shadows under every piece that is on the board. */
function contact_sync(refs: SceneRefs) { refs.contact.sync(refs.live); }


/** The 3D board: a room with the classic scene, or one of the arena's worlds. */
export const SpatialBoard: React.FC<SpatialBoardProps> = props => {
  const { settings } = useSettings();
  const room = settings.spatialRoom ?? defaultRoom(settings.pieceTheme, props.boardTheme);
  return isWorldRoom(room) ? <WorldBoard {...props} place={room} /> : <RoomBoard {...props} />;
};

export default SpatialBoard;
