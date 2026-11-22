/**
 * Spatial Chess Mode: a 3D board for relaxed and immersive play.
 *
 * Pieces are turned from Staunton-like profiles (no model files to download):
 * ceramic white, metallic graphite black. Drag to rotate the camera, tap or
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
import { Chess, Move, Square } from 'chess.js';
import { BoardThemeId } from '../types/chess';
import { useTranslation } from 'react-i18next';
import { buildRoom, Room, RoomMood } from './SpatialRoom';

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

/** Square colours per board theme; unknown themes use Classic Ivory. */
const BOARD_COLORS: Partial<Record<BoardThemeId, [string, string]>> = {
  ivory: ['#F0E9DA', '#B7977A'],
  'apple-midnight': ['#8E97A8', '#4E5768'],
  titanium: ['#D9D6D0', '#8F8B84'],
  'natural-wood': ['#EBD3AE', '#B5835A'],
  silver: ['#F2F3F5', '#B9BFC9'],
  peshmerga: ['#DFD0B0', '#435433'],
  ukh: ['#E8EEF5', '#1A3B5C'],
  emerald: ['#EEEED2', '#769656'],
  wood: ['#E2C499', '#9C6A38'],
  ocean: ['#DEE3E6', '#678292'],
  marble: ['#E8EBF0', '#8CA2B0'],
  classic: ['#F0D9B5', '#B58863'],
};

const FILES = 'abcdefgh';
const squareToXZ = (sq: string): [number, number] => [FILES.indexOf(sq[0]) - 3.5, -(Number(sq[1]) - 4.5)];

/* ------------------------------------------------------------------ *
 * Piece geometry
 * ------------------------------------------------------------------ */

const lathe = (points: [number, number][]) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 48);

const BASE: [number, number][] = [[0, 0], [0.37, 0], [0.38, 0.03], [0.37, 0.07], [0.32, 0.1], [0.3, 0.13]];

function pieceParts(type: string): THREE.BufferGeometry[] {
  switch (type) {
    case 'p':
      return [
        lathe([...BASE, [0.2, 0.22], [0.14, 0.38], [0.21, 0.42], [0.21, 0.45], [0.12, 0.48], [0, 0.48]]),
        new THREE.SphereGeometry(0.15, 32, 24).translate(0, 0.6, 0),
      ];
    case 'r': {
      const parts: THREE.BufferGeometry[] = [lathe([...BASE, [0.25, 0.2], [0.21, 0.6], [0.27, 0.64], [0.27, 0.8], [0.19, 0.8], [0.19, 0.74], [0, 0.74]])];
      for (let i = 0; i < 4; i++) {
        const merlon = new THREE.BoxGeometry(0.11, 0.09, 0.08);
        merlon.translate(0, 0.845, 0.22);
        merlon.rotateY((i * Math.PI) / 2);
        parts.push(merlon);
      }
      return parts;
    }
    case 'b':
      return [
        lathe([...BASE, [0.21, 0.22], [0.12, 0.62], [0.2, 0.66], [0.2, 0.69], [0.11, 0.72], [0, 0.72]]),
        new THREE.SphereGeometry(0.15, 32, 24).scale(1, 1.35, 1).translate(0, 0.88, 0),
        new THREE.SphereGeometry(0.045, 16, 12).translate(0, 1.11, 0),
      ];
    case 'q':
      return [
        lathe([...BASE, [0.25, 0.22], [0.13, 0.78], [0.24, 0.83], [0.24, 0.86], [0.15, 0.9], [0.22, 1.04], [0.17, 1.04], [0.1, 0.98], [0, 0.98]]),
        new THREE.SphereGeometry(0.065, 20, 16).translate(0, 1.07, 0),
      ];
    case 'k':
      return [
        lathe([...BASE, [0.26, 0.22], [0.14, 0.84], [0.25, 0.89], [0.25, 0.92], [0.16, 0.96], [0.2, 1.05], [0.12, 1.1], [0, 1.1]]),
        new THREE.BoxGeometry(0.06, 0.24, 0.06).translate(0, 1.21, 0),
        new THREE.BoxGeometry(0.18, 0.06, 0.06).translate(0, 1.24, 0),
      ];
    case 'n': {
      const shape = new THREE.Shape();
      const pts: [number, number][] = [
        [-0.2, 0.16], [0.2, 0.16], [0.19, 0.34], [0.1, 0.46], [0.29, 0.6], [0.33, 0.71], [0.27, 0.76],
        [0.13, 0.86], [0.07, 0.99], [0.0, 0.9], [-0.13, 0.84], [-0.2, 0.62], [-0.23, 0.38],
      ];
      shape.moveTo(...pts[0]);
      for (const p of pts.slice(1)) shape.lineTo(...p);
      shape.closePath();
      const head = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 3 });
      head.translate(0, 0, -0.1);
      return [lathe([...BASE, [0.26, 0.17], [0, 0.17]]), head];
    }
    default:
      return [];
  }
}

const PIECE_SCALE = 0.92;

/* ------------------------------------------------------------------ *
 * Component
 * ------------------------------------------------------------------ */

interface SceneRefs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  squares: THREE.Mesh[];
  squareMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  pieces: Map<string, THREE.Group>;
  overlays: THREE.Group;
  materials: { w: THREE.Material; b: THREE.Material };
  geometries: Map<string, THREE.BufferGeometry[]>;
  invalidate: () => void;
  animations: { mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; start: number; duration: number; lift: number; remove?: boolean }[];
}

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

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.6;
    controls.minDistance = 10;
    controls.maxDistance = 21;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = 1.25;
    controls.target.set(0, 0, 0);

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

    // Board: squares on a bevelled frame
    const [lightHex, darkHex] = BOARD_COLORS[boardTheme] ?? BOARD_COLORS.ivory!;
    const squareMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
      new THREE.MeshStandardMaterial({ color: lightHex, roughness: 0.7, metalness: 0 }),
      new THREE.MeshStandardMaterial({ color: darkHex, roughness: 0.7, metalness: 0 }),
    ];
    const squareGeo = new THREE.BoxGeometry(1, 0.1, 1);
    const squares: THREE.Mesh[] = [];
    for (let f = 0; f < 8; f++) {
      for (let r = 1; r <= 8; r++) {
        const sq = `${FILES[f]}${r}`;
        const isLight = (f + r) % 2 === 0; // a1 (0 + 1) is dark, h1 (7 + 1) is light
        const mesh = new THREE.Mesh(squareGeo, isLight ? squareMats[0] : squareMats[1]);
        const [x, z] = squareToXZ(sq);
        mesh.position.set(x, -0.05, z);
        mesh.receiveShadow = true;
        mesh.userData.square = sq;
        scene.add(mesh);
        squares.push(mesh);
      }
    }
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(8.9, 0.22, 8.9),
      new THREE.MeshPhysicalMaterial({ color: '#1c1d20', roughness: 0.35, metalness: 0.6, clearcoat: 0.6 })
    );
    frame.position.y = -0.17;
    frame.receiveShadow = true;
    scene.add(frame);

    const overlays = new THREE.Group();
    scene.add(overlays);

    // The library around the board follows the app's light or dark mode
    const currentMood = (): RoomMood => (document.documentElement.getAttribute('data-color-mode') === 'light' ? 'day' : 'night');
    let room: Room | null = null;
    const setRoom = (mood: RoomMood) => {
      if (room) { scene.remove(room.group); room.dispose(); }
      room = buildRoom(mood);
      scene.add(room.group);
      scene.fog = room.fog;
      scene.background = room.fog.color.clone();
    };
    setRoom(currentMood());
    const moodObserver = new MutationObserver(() => {
      setRoom(currentMood());
      needsRender = true;
    });
    moodObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode', 'data-ui-style'] });

    const materials = {
      w: new THREE.MeshPhysicalMaterial({ color: '#e6e0d4', roughness: 0.38, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.18 }),
      b: new THREE.MeshPhysicalMaterial({ color: '#2a2c31', roughness: 0.26, metalness: 0.85, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
    };

    let needsRender = true;
    const refs: SceneRefs = {
      renderer, scene, camera, controls, squares, squareMats, overlays, materials,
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
      const targets: THREE.Object3D[] = [...squares, ...[...refs.pieces.values()]];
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
        renderer.render(scene, camera);
        needsRender = false;
      }
    };
    raf = requestAnimationFrame(loop);
    setReady(true);

    return () => {
      cancelAnimationFrame(raf);
      moodObserver.disconnect();
      if (room) { scene.remove(room.group); room.dispose(); }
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
      refs.geometries.forEach(list => list.forEach(g => g.dispose()));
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

  // Board colours follow the theme
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const [lightHex, darkHex] = BOARD_COLORS[boardTheme] ?? BOARD_COLORS.ivory!;
    refs.squareMats[0].color.set(lightHex);
    refs.squareMats[1].color.set(darkHex);
    refs.invalidate();
  }, [boardTheme, ready]);

  // Camera faces the side at the bottom of the 2D board
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const z = isFlipped ? -14.5 : 14.5;
    refs.camera.position.set(0, 8.4, z);
    refs.controls.target.set(0, 0, 0);
    refs.controls.update();
    refs.invalidate();
  }, [isFlipped, ready]);

  // Pieces: animate the last move, then make the board match the position
  useEffect(() => {
    const refs = sceneRef.current;
    if (!refs) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const makePiece = (type: string, color: 'w' | 'b', sq: string) => {
      const key = type;
      if (!refs.geometries.has(key)) refs.geometries.set(key, pieceParts(type));
      const group = new THREE.Group();
      for (const geo of refs.geometries.get(key)!) {
        const mesh = new THREE.Mesh(geo, refs.materials[color]);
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
      <p className="mt-2 text-center text-[12px] text-[var(--ds-text-3,rgba(255,255,255,0.45))]">{t('board.spatialHint', 'Drag to rotate · Tap a piece, then a square')}</p>
    </div>
  );
};

export default SpatialBoard;
