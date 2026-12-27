import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Chess, Square, Move } from 'chess.js';
import { ChessPiece } from './ChessPiece';
import { PieceThemeId, BoardThemeId, PieceColor, PieceType } from '../types/chess';
import ukhLogo from '../assets/themes/ukh-logo.webp';
import { ComponentErrorBoundary } from "./ComponentErrorBoundary";
import { toast } from 'sonner';
import { useSettings } from '../context/SettingsContext';
import { BoardViewToggle, preloadSpatialBoard } from './BoardViewToggle';
import { coordinateColors } from '../utils/boardPalette';
import { BoardFxLayer } from '../fx/BoardFxLayer';
import { plannedTargets } from '../next/board/plan';
import { BoardArrows, toggleArrow, type Arrow } from './board/BoardArrows';
import { usePlannedMove } from './board/usePlannedMove';
import { useKeptFocus } from './board/useKeptFocus';

// three.js loads only when someone picks the 3D view
const SpatialBoard = React.lazy(() => preloadSpatialBoard().then(m => ({ default: m.SpatialBoard })));

interface ChessBoardProps {
  game: Chess;
  isFlipped: boolean;
  boardTheme: BoardThemeId;
  pieceTheme: PieceThemeId;
  whitePieceTheme?: PieceThemeId;
  blackPieceTheme?: PieceThemeId;
  showCoordinates: boolean;
  highlightLastMove: boolean;
  showLegalMoves: boolean;
  lastMove?: { from: string; to: string } | null;
  onMove: (from: Square, to: Square) => boolean | void;
  disabled?: boolean;
  evalScore?: number | null;
  showWeather?: boolean;
  showTerritory?: boolean;
  is3dPerspective?: boolean;
  showGameOverOverlay?: boolean;
  /**
   * Follow the app-wide 2D / 3D setting and show its switch above the board
   * (default). Pass false where the caller draws its own switch and 3D board.
   */
  allowSpatial?: boolean;
  /** Pass false where the caller places the 2D / 3D switch itself. */
  showViewToggle?: boolean;
  /** Squares a coach hint points at; outlined on the board. */
  hintSquares?: string[];
  /** The side that may plan its next move while the other side thinks; null for nobody. */
  planFor?: PieceColor | null;
  /** Arrows from the page, such as a hint or the engine's best move. */
  arrows?: Arrow[];
}

const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/** The Kurdish board's squares are cut from one inlaid-wood picture: each square shows its own
 * part of it (file a on the left, rank 8 at the top), so a flipped board keeps the same woods. */
const KURDISH_SQUARES = `url(${import.meta.env.BASE_URL}kurdish/board-squares.webp)`;
const kurdishSquareStyle = (square: string): React.CSSProperties => {
  const col = square.charCodeAt(0) - 97;
  const row = 8 - Number(square[1]);
  return {
    backgroundImage: KURDISH_SQUARES,
    backgroundSize: '800% 800%',
    backgroundPosition: `${(col / 7) * 100}% ${(row / 7) * 100}%`,
  };
};

const THEME_STYLES: Record<
  BoardThemeId,
  {
    light: string;
    dark: string;
    lightText: string;
    darkText: string;
    border: string;
    glow: string;
    /** Move markers default to dark ink; boards with dark squares override them. */
    marker?: string;
    captureRing?: string;
    /** Optional overrides for the square highlights (the Apple-inspired boards use them). */
    selected?: string;
    lastMove?: string;
    check?: string;
  }
> = {
  ivory: {
    light: 'bg-[#F0E9DA]',
    dark: 'bg-[#B7977A]',
    lightText: 'text-[#9C7E62]',
    darkText: 'text-[#F0E9DA]',
    border: 'border-[#8F7259]',
    glow: '',
    marker: 'bg-[#1D1D1F]/25',
    captureRing: 'border-[#1D1D1F]/30',
    selected: 'bg-[#0A84FF]/30',
    lastMove: 'bg-[#FFD60A]/35',
    check: 'bg-[radial-gradient(circle,rgba(255,69,58,0.85)_0%,rgba(255,69,58,0.35)_55%,transparent_80%)]'
  },
  // The Cheskys board: cool ivory and steel blue, every highlight in cobalt, check in red
  cobalt: {
    light: 'bg-[#DCE5EF]',
    dark: 'bg-[#52749A]',
    lightText: 'text-[#3D5C80]',
    darkText: 'text-[#EAF2FF]',
    border: 'border-[#23334A]',
    glow: 'shadow-[0_18px_40px_-20px_rgba(0,0,0,0.8)]',
    marker: 'bg-[#0C2242]/40',
    captureRing: 'border-[#0C2242]/45',
    selected: 'bg-[#2878DB]/60 shadow-[inset_0_0_0_3px_rgba(23,102,201,0.95)]',
    lastMove: 'bg-[#2878DB]/40',
    check: 'bg-[radial-gradient(circle,rgba(240,100,112,0.95)_0%,rgba(240,100,112,0.5)_55%,transparent_82%)]'
  },
  // Blue Obsidian: muted silver and deep steel squares (low glare), blue highlights
  'obsidian-blue': {
    light: 'bg-[#C8D2DF]',
    dark: 'bg-[#43617F]',
    lightText: 'text-[#43617F]',
    darkText: 'text-[#C8D2DF]',
    border: 'border-[#26354A]',
    glow: 'shadow-[0_0_0_1px_rgba(164,177,196,0.16),0_24px_60px_-12px_rgba(40,120,219,0.28)]',
    marker: 'bg-[#080D17]/35',
    captureRing: 'border-[#080D17]/40',
    selected: 'bg-[#2878DB]/45 shadow-[inset_0_0_0_3px_rgba(73,165,255,0.9)]',
    lastMove: 'bg-[#2878DB]/25',
    check: 'bg-[radial-gradient(circle,rgba(235,98,110,0.92)_0%,rgba(235,98,110,0.42)_55%,transparent_80%)]'
  },
  'apple-midnight': {
    light: 'bg-[#8E97A8]',
    dark: 'bg-[#4E5768]',
    lightText: 'text-[#4E5768]',
    darkText: 'text-[#8E97A8]',
    border: 'border-[#22262C]',
    glow: '',
    marker: 'bg-[#F5F5F7]/45',
    captureRing: 'border-[#F5F5F7]/50',
    selected: 'bg-[#0A84FF]/45',
    lastMove: 'bg-[#64D2FF]/30',
    check: 'bg-[radial-gradient(circle,rgba(255,69,58,0.9)_0%,rgba(255,69,58,0.4)_55%,transparent_80%)]'
  },
  titanium: {
    light: 'bg-[#D9D6D0]',
    dark: 'bg-[#8F8B84]',
    lightText: 'text-[#8F8B84]',
    darkText: 'text-[#D9D6D0]',
    border: 'border-[#6E6A64]',
    glow: '',
    marker: 'bg-[#1D1D1F]/25',
    captureRing: 'border-[#1D1D1F]/30',
    selected: 'bg-[#0A84FF]/30',
    lastMove: 'bg-[#FFD60A]/30',
    check: 'bg-[radial-gradient(circle,rgba(255,69,58,0.85)_0%,rgba(255,69,58,0.35)_55%,transparent_80%)]'
  },
  'natural-wood': {
    light: 'bg-[#EBD3AE]',
    dark: 'bg-[#B5835A]',
    lightText: 'text-[#B5835A]',
    darkText: 'text-[#EBD3AE]',
    border: 'border-[#7A5236]',
    glow: '',
    marker: 'bg-[#1D1D1F]/25',
    captureRing: 'border-[#1D1D1F]/30',
    selected: 'bg-[#0A84FF]/30',
    lastMove: 'bg-[#FFD60A]/35',
    check: 'bg-[radial-gradient(circle,rgba(255,69,58,0.85)_0%,rgba(255,69,58,0.35)_55%,transparent_80%)]'
  },
  silver: {
    light: 'bg-[#F2F3F5]',
    dark: 'bg-[#B9BFC9]',
    lightText: 'text-[#9198A3]',
    darkText: 'text-[#F2F3F5]',
    border: 'border-[#9198A3]',
    glow: '',
    marker: 'bg-[#1D1D1F]/22',
    captureRing: 'border-[#1D1D1F]/28',
    selected: 'bg-[#0A84FF]/28',
    lastMove: 'bg-[#0A84FF]/14',
    check: 'bg-[radial-gradient(circle,rgba(255,69,58,0.85)_0%,rgba(255,69,58,0.35)_55%,transparent_80%)]'
  },
  obsidian: {
    light: 'obsidian-texture-light bg-[#3f3f46]', // Zinc 700 (was Zinc 800, too close to the dark squares)
    dark: 'obsidian-texture-dark bg-[#09090b]',  // Zinc 950
    lightText: 'text-[#d4d4d8]', // Zinc 300
    darkText: 'text-[#52525b]',  // Zinc 600
    border: 'border-[#3f3f46]',  // Zinc 600
    glow: 'shadow-[0_0_50px_rgba(245,158,11,0.08)]',
    marker: 'bg-[#d4d4d8]/80', // fixed light ink, so dots stay visible whatever the UI palette is
    captureRing: 'border-[#d4d4d8]/80'
  },
  'one-piece': {
    light: 'bg-[#d4a359]',
    dark: 'bg-[#0b1d3a]',
    lightText: 'text-[#0b1d3a]',
    darkText: 'text-[#d4a359]',
    border: 'border-[#9C7A45]',
    glow: 'shadow-[0_0_40px_rgba(92,200,192,0.35)]'
  },
  batman: {
    light: 'bg-[#39445A]',
    dark: 'bg-[#0E141D]',
    lightText: 'text-[#0D1117]',
    darkText: 'text-[#FACC15]',
    border: 'border-[#FACC15]/80',
    glow: 'shadow-[0_0_35px_rgba(250,204,21,0.45)]'
  },
  'gotham-city': {
    light: 'bg-[#39445A]',
    dark: 'bg-[#0E141D]',
    lightText: 'text-[#0D1117]',
    darkText: 'text-[#FACC15]',
    border: 'border-[#FACC15]/80',
    glow: 'shadow-[0_0_35px_rgba(250,204,21,0.45)]'
  },
  aot: {
    light: 'wall-maria-stone-light bg-[#4A5D43]',
    dark: 'wall-maria-stone-dark bg-[#1C221A]',
    lightText: 'text-[#1C221A]',
    darkText: 'text-[#4A5D43]',
    border: 'border-[#2B3827]',
    glow: 'shadow-[0_0_35px_rgba(74,93,67,0.45)]'
  },
  'wall-maria': {
    light: 'wall-maria-stone-light bg-[#4A5D43]',
    dark: 'wall-maria-stone-dark bg-[#1C221A]',
    lightText: 'text-[#1C221A]',
    darkText: 'text-[#4A5D43]',
    border: 'border-[#2B3827]',
    glow: 'shadow-[0_0_35px_rgba(74,93,67,0.45)]'
  },
  classic: {
    light: 'bg-[#f0d9b5]',
    dark: 'bg-[#b58863]',
    lightText: 'text-[#b58863]',
    darkText: 'text-[#f0d9b5]',
    border: 'border-[#8B5A2B]',
    glow: 'shadow-[0_0_25px_rgba(181,136,99,0.3)]'
  },
  brutalist: {
    light: 'bg-[#FFF1C1]',
    dark: 'bg-[#5B8CFF]',
    lightText: 'text-[#0B0B0B]',
    darkText: 'text-[#0B0B0B]',
    border: 'border-[#0B0B0B]',
    glow: 'shadow-[8px_8px_0_0_#0B0B0B]',
    marker: 'bg-[#0B0B0B]/70',
    captureRing: 'border-[#0B0B0B]/75'
  },
  kurdish: {
    // The squares are inlaid wood from public/kurdish/board-squares.webp (set per square below);
    // these colours are the same woods, used while the picture loads.
    light: 'bg-[#E2C595]',
    dark: 'bg-[#6B4129]',
    lightText: 'text-[#6B4129]',
    darkText: 'text-[#F1E2C2]',
    border: 'border-[#C9A45C]',
    glow: 'shadow-[0_18px_40px_-12px_rgba(40,22,10,0.55)]',
    lastMove: 'bg-[#C9A45C]/35 shadow-[inset_0_0_0_2px_rgba(201,164,92,0.75)]',
  },
  peshmerga: {
    light: 'bg-[#DFD0B0]',
    dark: 'bg-[#435433]',
    lightText: 'text-[#435433]',
    darkText: 'text-[#DFD0B0]',
    border: 'border-[#8C2425]',
    glow: 'shadow-[0_0_35px_rgba(245,196,83,0.35)]'
  },
  ukh: {
    light: 'bg-[#E8EEF5]',
    dark: 'bg-[#1A3B5C]',
    lightText: 'text-[#1A3B5C]',
    darkText: 'text-[#E8EEF5]',
    border: 'border-[#D4AF37]',
    glow: 'shadow-[0_0_35px_rgba(229,169,59,0.38)]'
  },
  emerald: {
    light: 'bg-[#eeeed2]',
    dark: 'bg-[#769656]',
    lightText: 'text-[#769656]',
    darkText: 'text-[#eeeed2]',
    border: 'border-[#4a6333]',
    glow: 'shadow-[0_0_30px_rgba(118,150,86,0.25)]'
  },
  wood: {
    light: 'bg-[#e2c499]',
    dark: 'bg-[#9c6a38]',
    lightText: 'text-[#9c6a38]',
    darkText: 'text-[#e2c499]',
    border: 'border-[#5e381b]',
    glow: 'shadow-[0_0_30px_rgba(156,106,56,0.3)]'
  },
  ocean: {
    light: 'bg-[#dee3e6]',
    dark: 'bg-[#678292]',
    lightText: 'text-[#678292]',
    darkText: 'text-[#dee3e6]',
    border: 'border-[#3f525d]',
    glow: 'shadow-[0_0_30px_rgba(103,130,146,0.3)]'
  },
  midnight: {
    light: 'bg-[#3b4a7a]',
    dark: 'bg-[#1a1a2e]',
    lightText: 'text-[#0f3460]',
    darkText: 'text-[#4e5d7a]',
    border: 'border-[#0f3460]',
    glow: 'shadow-[0_0_50px_rgba(15,52,96,0.4)]',
    marker: 'bg-blue-400/75',
    captureRing: 'border-blue-400/75'
  },
  premium: {
    light: 'bg-[#334155]', // Slate 700
    dark: 'bg-[#0f172a]',  // Slate 900ish
    lightText: 'text-slate-500',
    darkText: 'text-slate-400',
    border: 'border-slate-700',
    glow: 'shadow-[0_20px_50px_rgba(0,0,0,0.5)]',
    marker: 'bg-emerald-400/75',
    captureRing: 'border-emerald-400/75'
  },
  marble: {
    light: 'bg-[#e8ebf0]',
    dark: 'bg-[#8ca2b0]',
    lightText: 'text-[#8ca2b0]',
    darkText: 'text-[#e8ebf0]',
    border: 'border-[#596d79]',
    glow: 'shadow-[0_0_30px_rgba(140,162,176,0.3)]'
  },
  custom: {
    light: 'bg-[var(--board-light,#eeeed2)]',
    dark: 'bg-[var(--board-dark,#769656)]',
    lightText: 'text-[var(--board-dark,#769656)]',
    darkText: 'text-[var(--board-light,#eeeed2)]',
    border: 'border-[var(--board-border,#4a6333)]',
    glow: 'shadow-[0_0_30px_var(--accent-glow,rgba(59,130,246,0.35))]',
    // Feedback colours come from the active theme's tokens, so each identity can set its own
    lastMove: 'bg-[var(--ds-board-last,rgba(234,179,8,0.2))]',
    selected: 'bg-[var(--ds-board-selected,rgba(250,204,21,0.45))] ring-2 ring-inset ring-[var(--ds-accent,#facc15)]',
    check: 'bg-[var(--ds-board-check,#e11d48)]/70',
    marker: 'bg-[var(--ds-board-legal,rgba(15,23,42,0.35))]',
    captureRing: 'border-[var(--ds-board-legal,rgba(15,23,42,0.45))]'
  }
};


// Peshmerga Royal Board Watermark
const PeshmergaBoardWatermark: React.FC = () => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-[8] select-none overflow-hidden p-6">
      <div className="w-[85%] h-[85%] transition-opacity duration-500 flex items-center justify-center relative" style={{ opacity: 'var(--fx-mark, 0.3)' }}>
        {!imgFailed ? (
          <img
            src="https://i.pinimg.com/originals/57/08/bb/5708bbf5c87fcc41897a809d11e96064.jpg"
            alt="Peshmerga Royal Kurdistan"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain mix-blend-multiply filter contrast-125 brightness-90 drop-shadow-[0_0_20px_rgba(245,196,83,0.3)]"
            onError={() => setImgFailed(true)}
          />
        ) : null}
      </div>
    </div>
  );
};

// Night City board: a skyline under a full moon (original artwork).
const BatmanBoardWatermark: React.FC = () => (
  <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-[8] select-none overflow-hidden p-6">
    <div className="w-[85%] h-[85%] transition-opacity duration-500 flex items-center justify-center relative" style={{ opacity: 'var(--fx-mark, 0.3)' }}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="50" cy="35" r="16" fill="#EAB308" opacity="0.85" />
        <path
          d="M 5 85 L 5 65 L 12 65 L 12 55 L 18 55 L 18 70 L 25 70 L 25 45 L 32 45 L 32 60 L 38 60 L 38 40 L 44 40 L 44 50 L 52 50 L 52 35 L 58 35 L 58 50 L 65 50 L 65 42 L 72 42 L 72 60 L 78 60 L 78 48 L 85 48 L 85 68 L 95 68 L 95 85 Z"
          fill="#1E293B"
          opacity="0.75"
        />
      </svg>
    </div>
  </div>
);

// University of Kurdistan Hewlêr logo, shown through the squares of the UKH board.
const UkhBoardWatermark: React.FC = () => (
  <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-[8] select-none overflow-hidden p-4">
    <img
      src={ukhLogo}
      alt=""
      draggable={false}
      // Difference blending lightens the logo on navy squares and darkens it on parchment ones,
      // so it reads on both colours of the board.
      className="w-[78%] mix-blend-difference transition-opacity duration-300"
      style={{ opacity: 'var(--fx-mark, 0.3)' }}
    />
  </div>
);
// Iron Wall board: stone battlements and crossed blades (original artwork).
const AotBoardWatermark: React.FC = () => (
  <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-[8] select-none overflow-hidden p-6">
    <div className="w-[82%] h-[82%] transition-opacity duration-500 flex items-center justify-center relative" style={{ opacity: 'var(--fx-mark, 0.3)' }}>
      <svg viewBox="0 0 100 100" className="w-full h-full" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path
          d="M 10 75 L 10 50 L 18 50 L 18 56 L 26 56 L 26 50 L 34 50 L 34 56 L 42 56 L 42 50 L 58 50 L 58 56 L 66 56 L 66 50 L 74 50 L 74 56 L 82 56 L 82 50 L 90 50 L 90 75 Z"
          fill="#5D6F54"
          opacity="0.5"
        />
        <path d="M 15 80 L 85 20 M 85 80 L 15 20" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M 12 83 L 18 77 M 82 83 L 88 77" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
      </svg>
    </div>
  </div>
);

const STATIC_RAIN_DROPS = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  left: `${((i * 17 + 7) % 95) + 2.5}%`,
  duration: `${0.35 + (i % 4) * 0.05}s`,
  delay: `${(i % 5) * 0.1}s`
}));

interface ActivePiece {
  id: string;
  type: PieceType;
  color: PieceColor;
  square: Square;
}

const ChessBoardInner: React.FC<ChessBoardProps> = React.memo(({
  game,
  isFlipped,
  boardTheme,
  pieceTheme,
  whitePieceTheme,
  blackPieceTheme,
  showCoordinates,
  highlightLastMove,
  showLegalMoves,
  lastMove,
  onMove,
  disabled = false,
  evalScore,
  showWeather = false,
  showTerritory = false,
  is3dPerspective = false,
  showGameOverOverlay = true,
  hintSquares,
  planFor = null,
  arrows
}) => {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [draggingSquare, setDraggingSquare] = useState<Square | null>(null);
  const { settings: fxSettings } = useSettings();
  // With board animations on, the event system shows the outcome (title card and cinematic);
  // the plain overlay below is kept for players who turn animations off.
  const fxOn = fxSettings.fxAnimations !== false;
  const renderFxPiece = useCallback(
    (type: PieceType, color: PieceColor) => <ChessPiece type={type} color={color} theme={color === 'w' ? (whitePieceTheme || pieceTheme) : (blackPieceTheme || pieceTheme)} />,
    [pieceTheme, whitePieceTheme, blackPieceTheme]
  );

  // Checkmate celebration confetti (only if moves were actually played in this game). Off by
  // default: wins are shown by the board itself; confetti is an option in Settings.
  useEffect(() => {
    if (fxSettings.celebrationConfetti && showGameOverOverlay && game.isCheckmate() && game.history().length > 0) {
      // Loaded on demand: it is only needed at checkmate, not for the first paint.
      import('canvas-confetti').then(({ default: confetti }) => confetti({
        particleCount: 75,
        spread: 80,
        origin: { y: 0.5 },
        colors: ['#F5C453', '#4EA8FF', '#4ECDC4', '#FF6B6B']
      })).catch(() => {});
    }
  }, [game.isGameOver(), showGameOverOverlay, fxSettings.celebrationConfetti]);

  const boardRef = useRef<HTMLDivElement>(null);
  const { planned, planning, plan, unplan } = usePlannedMove({ game, planFor, disabled, onMove });
  const [drawn, setDrawn] = useState<Arrow[]>([]);
  const arrowFromRef = useRef<Square | null>(null);
  const [cursor, setCursor] = useState<Square>(isFlipped ? 'e7' : 'e2');
  const byKeyboard = useKeptFocus(isFlipped, () => boardRef.current?.querySelector<HTMLElement>(`#square-${cursor}`)?.focus());
  const dragPieceRef = useRef<HTMLDivElement>(null);
  const dragPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerStartPosRef = useRef<{ x: number; y: number; square: Square | null }>({ x: 0, y: 0, square: null });
  const isActivelyDraggingRef = useRef<boolean>(false);
  const ignoreNextClickRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);

  // Keep previous board map for diffing and rotation tracking
  const prevBoardMapRef = useRef<Map<Square, { type: PieceType; color: PieceColor }>>(new Map());
  const prevFlippedRef = useRef<boolean>(isFlipped);
  const [isRotating, setIsRotating] = useState(false);

  useEffect(() => {
    if (prevFlippedRef.current !== isFlipped) {
      prevFlippedRef.current = isFlipped;
      setIsRotating(true);
      const timer = setTimeout(() => setIsRotating(false), 200);
      return () => clearTimeout(timer);
    }
  }, [isFlipped]);

  // Active Pieces State for Smooth Motion Transitions
  const [activePieces, setActivePieces] = useState<ActivePiece[]>(() => {
    const initial: ActivePiece[] = [];
    const counts: Record<string, number> = {};
    const bState = game.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = bState[r][f];
        if (piece) {
          const fileStr = String.fromCharCode('a'.charCodeAt(0) + f);
          const rankStr = (8 - r).toString();
          const sq = (fileStr + rankStr) as Square;
          const key = `${piece.color}_${piece.type}`;
          counts[key] = (counts[key] || 0) + 1;
          initial.push({
            id: `${key}_${counts[key]}_${sq}`,
            type: piece.type,
            color: piece.color as PieceColor,
            square: sq
          });
        }
      }
    }
    return initial;
  });

  const fen = game.fen();
  // A new position is a new question: arrows drawn for the last one go.
  useEffect(() => { setDrawn([]); }, [fen]);

  // Reconcile and track persistent piece IDs across moves & board updates
  useEffect(() => {
    const currentBoard = game.board();
    const currentOccupied: { square: Square; type: PieceType; color: PieceColor }[] = [];
    const currentBoardMap = new Map<Square, { type: PieceType; color: PieceColor }>();

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = currentBoard[r][f];
        if (p) {
          const fileStr = String.fromCharCode('a'.charCodeAt(0) + f);
          const rankStr = (8 - r).toString();
          const sq = (fileStr + rankStr) as Square;
          currentOccupied.push({
            square: sq,
            type: p.type,
            color: p.color as PieceColor
          });
          currentBoardMap.set(sq, { type: p.type, color: p.color as PieceColor });
        }
      }
    }

    setActivePieces(prevPieces => {
      // If previous pieces were empty or board was completely reset (e.g. new game)
      if (prevPieces.length === 0 || Math.abs(prevPieces.length - currentOccupied.length) > 3 && !lastMove) {
        const counts: Record<string, number> = {};
        prevBoardMapRef.current = currentBoardMap;
        return currentOccupied.map(p => {
          const key = `${p.color}_${p.type}`;
          counts[key] = (counts[key] || 0) + 1;
          return {
            id: `${key}_${counts[key]}_${p.square}`,
            type: p.type,
            color: p.color,
            square: p.square
          };
        });
      }

      const nextPieces: ActivePiece[] = [];
      const usedPrevIds = new Set<string>();
      const unplacedOccupied = [...currentOccupied];

      // 1. If we have a recorded lastMove, prioritize moving the piece at from -> to
      if (lastMove) {
        const fromSq = lastMove.from as Square;
        const toSq = lastMove.to as Square;

        const movingPiece = prevPieces.find(p => p.square === fromSq && !usedPrevIds.has(p.id));
        const targetOccIndex = unplacedOccupied.findIndex(o => o.square === toSq);

        if (movingPiece && targetOccIndex !== -1) {
          const targetOcc = unplacedOccupied[targetOccIndex];
          nextPieces.push({
            id: movingPiece.id,
            type: targetOcc.type, // handles pawn promotion
            color: targetOcc.color,
            square: toSq
          });
          usedPrevIds.add(movingPiece.id);
          unplacedOccupied.splice(targetOccIndex, 1);
        }

        // Handle Castling: White/Black King & Rook simultaneous slide
        let castlingRookFrom: Square | null = null;
        let castlingRookTo: Square | null = null;
        if (fromSq === 'e1' && toSq === 'g1') { castlingRookFrom = 'h1'; castlingRookTo = 'f1'; }
        else if (fromSq === 'e1' && toSq === 'c1') { castlingRookFrom = 'a1'; castlingRookTo = 'd1'; }
        else if (fromSq === 'e8' && toSq === 'g8') { castlingRookFrom = 'h8'; castlingRookTo = 'f8'; }
        else if (fromSq === 'e8' && toSq === 'c8') { castlingRookFrom = 'a8'; castlingRookTo = 'd8'; }

        if (castlingRookFrom && castlingRookTo) {
          const rookPiece = prevPieces.find(p => p.square === castlingRookFrom && !usedPrevIds.has(p.id));
          const rookOccIndex = unplacedOccupied.findIndex(o => o.square === castlingRookTo);
          if (rookPiece && rookOccIndex !== -1) {
            const rookOcc = unplacedOccupied[rookOccIndex];
            nextPieces.push({
              id: rookPiece.id,
              type: rookOcc.type,
              color: rookOcc.color,
              square: castlingRookTo
            });
            usedPrevIds.add(rookPiece.id);
            unplacedOccupied.splice(rookOccIndex, 1);
          }
        }
      }

      // 2. Diffing fallback: if lastMove is not supplied (e.g. puzzle / direct FEN step)
      if (!lastMove && prevBoardMapRef.current.size > 0) {
        const vacated: { square: Square; type: PieceType; color: PieceColor }[] = [];
        for (const [sq, p] of prevBoardMapRef.current.entries()) {
          const cur = currentBoardMap.get(sq);
          if (!cur || cur.color !== p.color || cur.type !== p.type) {
            vacated.push({ square: sq, type: p.type, color: p.color });
          }
        }

        if (vacated.length === 1 && unplacedOccupied.length > 0) {
          const vac = vacated[0];
          const movingPiece = prevPieces.find(p => p.square === vac.square && !usedPrevIds.has(p.id));
          const targetOccIndex = unplacedOccupied.findIndex(o => {
            const prevAtO = prevBoardMapRef.current.get(o.square);
            return !prevAtO || prevAtO.color !== o.color;
          });
          if (movingPiece && targetOccIndex !== -1) {
            const targetOcc = unplacedOccupied[targetOccIndex];
            nextPieces.push({
              id: movingPiece.id,
              type: targetOcc.type,
              color: targetOcc.color,
              square: targetOcc.square
            });
            usedPrevIds.add(movingPiece.id);
            unplacedOccupied.splice(targetOccIndex, 1);
          }
        }
      }

      // 3. Match exact stationary pieces (same square, color, type)
      for (let i = unplacedOccupied.length - 1; i >= 0; i--) {
        const occ = unplacedOccupied[i];
        const match = prevPieces.find(
          p => !usedPrevIds.has(p.id) && p.square === occ.square && p.color === occ.color && p.type === occ.type
        );
        if (match) {
          nextPieces.push({
            id: match.id,
            type: occ.type,
            color: occ.color,
            square: occ.square
          });
          usedPrevIds.add(match.id);
          unplacedOccupied.splice(i, 1);
        }
      }

      // 4. Match remaining pieces of same color and type
      for (let i = unplacedOccupied.length - 1; i >= 0; i--) {
        const occ = unplacedOccupied[i];
        const match = prevPieces.find(
          p => !usedPrevIds.has(p.id) && p.color === occ.color && p.type === occ.type
        );
        if (match) {
          nextPieces.push({
            id: match.id,
            type: occ.type,
            color: occ.color,
            square: occ.square
          });
          usedPrevIds.add(match.id);
          unplacedOccupied.splice(i, 1);
        }
      }

      // 5. Any newly spawned pieces get unique fresh IDs
      const timestamp = Date.now();
      let newCount = 0;
      for (const occ of unplacedOccupied) {
        newCount++;
        nextPieces.push({
          id: `${occ.color}_${occ.type}_${timestamp}_${newCount}`,
          type: occ.type,
          color: occ.color,
          square: occ.square
        });
      }

      prevBoardMapRef.current = currentBoardMap;
      return nextPieces;
    });
  }, [fen, lastMove]);

  const theme = THEME_STYLES[boardTheme] || THEME_STYLES.emerald;
  // Coordinate labels: the engraved look, moved only as far as needed to read at 4.5:1 on their square
  const coordColors = useMemo(() => coordinateColors(boardTheme), [boardTheme]);
  const isAotBoard = boardTheme === 'aot' || boardTheme === 'wall-maria';
  const isBatmanBoard = boardTheme === 'batman' || boardTheme === 'gotham-city';
  const isOnePieceBoard = boardTheme === 'one-piece';
  const isPeshmergaBoard = boardTheme === 'peshmerga';
  const isKurdishBoard = boardTheme === 'kurdish';

  // Board ranks and files
  const files = useMemo(() => ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], []);
  const ranks = useMemo(() => ['8', '7', '6', '5', '4', '3', '2', '1'], []);

  const displayFiles = useMemo(() => isFlipped ? [...files].reverse() : files, [isFlipped, files]);
  const displayRanks = useMemo(() => isFlipped ? [...ranks].reverse() : ranks, [isFlipped, ranks]);

  // Calculate territory heat map
  const territoryMap = useMemo(() => {
    const map = new Map<Square, 'w' | 'b' | 'both'>();
    if (!showTerritory) return map;
    try {
      const allFiles = ['a','b','c','d','e','f','g','h'];
      const allRanks = ['1','2','3','4','5','6','7','8'];
      for (const f of allFiles) {
        for (const r of allRanks) {
          const sq = (f + r) as Square;
          const byW = game.isAttacked(sq, 'w');
          const byB = game.isAttacked(sq, 'b');
          if (byW && byB) map.set(sq, 'both');
          else if (byW) map.set(sq, 'w');
          else if (byB) map.set(sq, 'b');
        }
      }
    } catch {}
    return map;
  }, [fen, showTerritory, game]);

  // Find king square in check
  const kingInCheckSquare = useMemo(() => {
    if (!game.inCheck()) return null;
    const turn = game.turn();
    const boardState = game.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = boardState[r][f];
        if (piece && piece.type === 'k' && piece.color === turn) {
          const fileStr = String.fromCharCode('a'.charCodeAt(0) + f);
          const rankStr = (8 - r).toString();
          return (fileStr + rankStr) as Square;
        }
      }
    }
    return null;
  }, [game]);

  // Calculate legal moves for selected square synchronously
  const legalTargets = useMemo(() => {
    if (!selectedSquare) return [];
    if (planning) return plannedTargets(game.fen(), selectedSquare, planFor!).map(sq => ({ square: sq as Square, isCapture: !!game.get(sq as Square) }));
    if (disabled) return [];
    try {
      const moves = game.moves({ square: selectedSquare, verbose: true });
      return moves.map((m: Move) => ({
        square: m.to as Square,
        isCapture: !!m.captured || m.flags.includes('e')
      }));
    } catch {
      return [];
    }
  }, [selectedSquare, game, disabled, planning, planFor]);

  // Fast O(1) hash map of legal target moves for 64-square lookups
  const legalTargetsMap = useMemo(() => {
    const map = new Map<Square, { square: Square; isCapture: boolean }>();
    for (let i = 0; i < legalTargets.length; i++) {
      map.set(legalTargets[i].square, legalTargets[i]);
    }
    return map;
  }, [legalTargets]);

  // Fast O(1) Board Pieces Map to avoid 64 game.get() calls on every render
  const boardPiecesMap = useMemo(() => {
    const map = new Map<Square, { type: PieceType; color: PieceColor }>();
    const bState = game.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = bState[r][f];
        if (p) {
          const fileStr = String.fromCharCode(97 + f);
          const rankStr = (8 - r).toString();
          map.set((fileStr + rankStr) as Square, { type: p.type as PieceType, color: p.color as PieceColor });
        }
      }
    }
    return map;
  }, [fen, game]);

  // Fast O(1) file and rank index maps for active pieces positioning
  const fileIndexMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < displayFiles.length; i++) {
      map[displayFiles[i]] = i;
    }
    return map;
  }, [displayFiles]);

  const rankIndexMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < displayRanks.length; i++) {
      map[displayRanks[i]] = i;
    }
    return map;
  }, [displayRanks]);

  // Reset selected square when disabled or game turn changes
  useEffect(() => {
    if (disabled && !planning) {
      setSelectedSquare(null);
      setDraggingSquare(null);
    }
  }, [disabled, planning]);

  // Update floating dragged piece position via GPU transform
  const updateDragElementPosition = (x: number, y: number) => {
    dragPosRef.current = { x, y };
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        if (dragPieceRef.current) {
          dragPieceRef.current.style.transform = `translate3d(${dragPosRef.current.x - 32}px, ${dragPosRef.current.y - 32}px, 0px) scale(1.1)`;
        }
        rafRef.current = null;
      });
    }
  };

  // Convert screen coordinates to Board Square
  const getSquareFromCoords = useCallback((clientX: number, clientY: number): Square | null => {
    if (!boardRef.current) return null;
    const rect = boardRef.current.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }

    const squareWidth = rect.width / 8;
    const squareHeight = rect.height / 8;
    const col = Math.min(7, Math.max(0, Math.floor((clientX - rect.left) / squareWidth)));
    const row = Math.min(7, Math.max(0, Math.floor((clientY - rect.top) / squareHeight)));

    const file = displayFiles[col];
    const rank = displayRanks[row];
    return (file + rank) as Square;
  }, [displayFiles, displayRanks]);

  /** Whether the piece here may be picked up now: to move it, or to plan its move. */
  const canPick = (square: Square) => {
    const color = boardPiecesMap.get(square)?.color;
    return !!color && (planning ? color === planFor : !disabled && color === game.turn());
  };

  // Handle Square Selection & Click-to-Move
  const handleSquareClick = (square: Square) => {
    if (disabled && !planning) return;
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }

    const isCurrentPlayerPiece = canPick(square);
    if (planned) unplan();
    if (planning && selectedSquare && selectedSquare !== square && legalTargetsMap.has(square)) {
      plan({ from: selectedSquare, to: square });
      setSelectedSquare(null);
      return;
    }

    if (selectedSquare === null) {
      // If clicking current player's piece, select it
      if (isCurrentPlayerPiece) {
        setSelectedSquare(square);
      }
    } else {
      // Already have a selected square
      if (selectedSquare === square) {
        // Deselect when clicking same square
        setSelectedSquare(null);
        return;
      }

      if (isCurrentPlayerPiece) {
        // Switch selection to another own piece
        setSelectedSquare(square);
        return;
      }

      // Target square is either empty or enemy piece: check legal move
      const isLegal = legalTargetsMap.has(square);
      if (isLegal) {
        onMove(selectedSquare, square);
        setSelectedSquare(null);
      } else {
        setSelectedSquare(null);
      }
    }
  };

  // Pointer / Mouse Down
  const handlePointerDown = (clientX: number, clientY: number, square: Square) => {
    if (!canPick(square)) return;

    pointerStartPosRef.current = { x: clientX, y: clientY, square };
    isActivelyDraggingRef.current = false;
    updateDragElementPosition(clientX, clientY);
  };

  // Pointer / Mouse Move
  const handlePointerMove = useCallback((clientX: number, clientY: number) => {
    const start = pointerStartPosRef.current;
    if (!start.square) return;

    const dx = clientX - start.x;
    const dy = clientY - start.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // If moved more than 4px, activate dragging
    if (dist >= 4 && !isActivelyDraggingRef.current) {
      isActivelyDraggingRef.current = true;
      setSelectedSquare(start.square);
      setDraggingSquare(start.square);
    }

    if (isActivelyDraggingRef.current) {
      updateDragElementPosition(clientX, clientY);
    }
  }, []);

  // Pointer / Mouse Up / Drop
  const handlePointerUp = useCallback((clientX: number, clientY: number) => {
    const start = pointerStartPosRef.current;
    const wasDragging = isActivelyDraggingRef.current;

    // Reset tracking refs
    pointerStartPosRef.current = { x: 0, y: 0, square: null };
    isActivelyDraggingRef.current = false;
    setDraggingSquare(null);

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (wasDragging && start.square) {
      ignoreNextClickRef.current = true;
      setTimeout(() => {
        ignoreNextClickRef.current = false;
      }, 50);

      const targetSquare = getSquareFromCoords(clientX, clientY);
      if (targetSquare && targetSquare !== start.square && planning) {
        if (plannedTargets(game.fen(), start.square, planFor!).includes(targetSquare)) plan({ from: start.square, to: targetSquare });
        setSelectedSquare(null);
      } else if (targetSquare && targetSquare !== start.square) {
        try {
          const legalMoves = game.moves({ square: start.square, verbose: true });
          const isLegal = legalMoves.some((m: Move) => m.to === targetSquare);
          if (isLegal) {
            setActivePieces(prev => {
              const moving = prev.find(p => p.square === start.square);
              if (!moving) return prev;
              return prev
                .filter(p => p.square !== targetSquare)
                .map(p => (p.id === moving.id ? { ...p, square: targetSquare } : p));
            });
            onMove(start.square, targetSquare);
            setSelectedSquare(null);
            return;
          }
        } catch {}
        setSelectedSquare(null);
      } else if (targetSquare === start.square) {
        // Dropped back on same square: keep selected for click-to-move
        setSelectedSquare(start.square);
      } else {
        setSelectedSquare(null);
      }
    }
  }, [game, getSquareFromCoords, onMove, planning, planFor, plan]);

  // Stabilize listener handlers with refs to avoid re-attaching on each game update
  const handlePointerMoveRef = useRef(handlePointerMove);
  handlePointerMoveRef.current = handlePointerMove;
  const handlePointerUpRef = useRef(handlePointerUp);
  handlePointerUpRef.current = handlePointerUp;

  // Global window listeners for drag tracking - registered once
  useEffect(() => {
    const onWindowMouseMove = (e: MouseEvent) => {
      if (pointerStartPosRef.current.square) {
        handlePointerMoveRef.current(e.clientX, e.clientY);
      }
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      if (pointerStartPosRef.current.square) {
        handlePointerUpRef.current(e.clientX, e.clientY);
      }
    };

    const onWindowTouchMove = (e: TouchEvent) => {
      if (pointerStartPosRef.current.square && e.touches[0]) {
        if (isActivelyDraggingRef.current && e.cancelable) {
          e.preventDefault();
        }
        handlePointerMoveRef.current(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const onWindowTouchEnd = (e: TouchEvent) => {
      if (pointerStartPosRef.current.square) {
        const lastTouch = e.changedTouches[0];
        const clientX = lastTouch ? lastTouch.clientX : dragPosRef.current.x;
        const clientY = lastTouch ? lastTouch.clientY : dragPosRef.current.y;
        handlePointerUpRef.current(clientX, clientY);
      }
    };

    window.addEventListener('mousemove', onWindowMouseMove, { passive: true });
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowTouchEnd);

    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  // Right button: draw an arrow between two squares; on a planned move, take it back.
  const startArrow = (e: React.MouseEvent) => { if (e.button === 2) arrowFromRef.current = getSquareFromCoords(e.clientX, e.clientY); };
  const endArrow = (e: React.MouseEvent) => {
    const from = arrowFromRef.current;
    if (e.button !== 2 || !from) return;
    arrowFromRef.current = null;
    if (planned) { unplan(); return; }
    const to = getSquareFromCoords(e.clientX, e.clientY);
    if (to && to !== from) setDrawn(list => toggleArrow(list, { from, to }));
  };

  // Arrow keys walk over the squares, Enter or Space picks up and puts down, Escape lets go.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    byKeyboard.current = true;
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key];
    if (step) {
      const col = Math.min(7, Math.max(0, displayFiles.indexOf(cursor[0]) + step[0]));
      const row = Math.min(7, Math.max(0, displayRanks.indexOf(cursor[1]) - step[1]));
      const next = (displayFiles[col] + displayRanks[row]) as Square;
      setCursor(next);
      boardRef.current?.querySelector<HTMLElement>(`#square-${next}`)?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') handleSquareClick(cursor);
    else if (e.key === 'Escape' && (selectedSquare || planned || drawn.length)) { setSelectedSquare(null); unplan(); setDrawn([]); }
    else return;
    e.preventDefault();
  };
  const shownArrows = arrows?.length ? [...arrows, ...drawn] : drawn;

  return (
    <div
      onPointerDownCapture={() => { byKeyboard.current = false; }}
      onMouseDown={startArrow}
      onMouseUp={endArrow}
      onContextMenu={e => e.preventDefault()}
      className={`relative block w-full flex-1 min-w-[240px] max-w-[min(760px,88svh)] select-none touch-none mx-auto board-3d-frame ${isKurdishBoard ? 'kurdish-board-frame p-1 sm:p-1.5' : 'p-2 sm:p-4 rounded-2xl'}`}
      dir="ltr"
    >
      {/* 3D Rim Lighting for tactical feel */}
      <div className="absolute inset-0 rounded-2xl pointer-events-none shadow-[inset_0_2px_4px_rgba(255,255,255,0.1),inset_0_-2px_4px_rgba(0,0,0,0.4)] z-50" />
      
      {/* Outer Frosted Glass Chess Frame */}
      <div
        ref={boardRef}
        id="chess-board-container"
        data-board-theme={boardTheme}
        role="grid"
        aria-label="Chess board"
        onKeyDown={handleKeyDown}
        className={`relative aspect-square w-full rounded-xl overflow-hidden shadow-[0_25px_50px_-12px_rgba(0,0,0,0.9)] border border-white/5 ${theme.glow} bg-[#111827] grid grid-cols-8 grid-rows-8 touch-none will-change-transform`}
        style={{ 
          willChange: 'transform',
          transform: is3dPerspective ? 'perspective(1000px) rotateX(15deg) rotateZ(-0.5deg) scale(0.96)' : 'none',
          boxShadow: is3dPerspective ? '0 30px 60px -12px rgba(0,0,0,0.85), 0 0 30px rgba(40,120,219,0.15)' : undefined,
          transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.4s ease'
        }}
      >
        {displayRanks.map((rank, rankIdx) => (
          <div key={rank} role="row" className="contents">{displayFiles.map((file, fileIdx) => {
            const square = (file + rank) as Square;
            const isLight = (fileIdx + rankIdx) % 2 === 0;
            const piece = boardPiecesMap.get(square);

            const isSelected = selectedSquare === square;
            const isLegalTarget = legalTargetsMap.get(square);
            const isLastMoveSquare =
              highlightLastMove &&
              lastMove &&
              (lastMove.from === square || lastMove.to === square);
            const isKingInCheck = kingInCheckSquare === square;
            const isHiddenByDrag = draggingSquare === square;
            const isPlanned = planned?.from === square || planned?.to === square;
            const isHint = !!hintSquares && hintSquares.includes(square);

            return (
              <div
                key={square}
                id={`square-${square}`}
                onClick={() => handleSquareClick(square)}
                onMouseDown={e => {
                  if (e.button === 0) {
                    handlePointerDown(e.clientX, e.clientY, square);
                  }
                }}
                onTouchStart={e => {
                  if (e.touches[0]) {
                    handlePointerDown(e.touches[0].clientX, e.touches[0].clientY, square);
                  }
                }}
                role="gridcell"
                tabIndex={cursor === square ? 0 : -1}
                onFocus={() => setCursor(square)}
                aria-label={`${square}${piece ? `, ${piece.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[piece.type]}` : ', empty'}${isLegalTarget ? `, ${isLegalTarget.isCapture ? 'capture' : 'legal'} move` : ''}${isHint ? ', hint' : ''}${isPlanned ? ', planned move' : ''}${isKingInCheck ? ', in check' : ''}`}
                aria-selected={isSelected}
                data-hint={isHint || undefined}
                className={`relative flex items-center justify-center transition-all duration-200 outline-none! focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:z-40 focus-visible:after:pointer-events-none focus-visible:after:shadow-[inset_0_0_0_3px_#fff,inset_0_0_0_6px_#0A84FF] ${
                  piece || isLegalTarget ? 'cursor-pointer' : 'cursor-default'
                } ${isLight ? theme.light : theme.dark} group`}
                style={isKurdishBoard ? kurdishSquareStyle(square) : undefined}
              >
                {/* Gradient Square Overlays for Premium Look */}
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent pointer-events-none" />
                
                {/* Last Move Overlay */}
                {isLastMoveSquare && (
                  theme.lastMove ? (
                    <div className={`absolute inset-0 ${theme.lastMove} pointer-events-none z-10`} />
                  ) : (
                    <div className="absolute inset-0 bg-yellow-500/20 border border-yellow-400/30 shadow-[inset_0_0_12px_rgba(234,179,8,0.2)] pointer-events-none z-10" />
                  )
                )}

                {/* A planned move: both of its squares, until it is played or taken back */}
                {isPlanned && <div className="absolute inset-0 bg-[#e5484d]/45 shadow-[inset_0_0_0_2px_#e5484d] z-10 pointer-events-none" />}

                {isHint && (
                  <div className="absolute inset-[3px] pointer-events-none z-20 motion-safe:animate-pulse" style={{ boxShadow: '0 0 0 3px var(--ds-focus, #0a84ff), inset 0 0 0 2px rgba(255,255,255,0.6)' }} aria-hidden />
                )}

                {/* Selected Square Highlight (green glow for Iron Wall, moon yellow for Night City) */}
                {isSelected && (
                  isAotBoard ? (
                    <div className="absolute inset-0 bg-emerald-500/25 aot-odm-gas-aura border-2 border-emerald-400 shadow-[inset_0_0_18px_rgba(34,197,94,0.7),0_0_24px_rgba(34,197,94,0.5)] z-10 pointer-events-none" />
                  ) : isBatmanBoard ? (
                    <div className="absolute inset-0 bg-yellow-400/30 border-2 border-yellow-400 shadow-[inset_0_0_18px_rgba(234,179,8,0.7),0_0_25px_rgba(234,179,8,0.6)] z-10 pointer-events-none" />
                  ) : isOnePieceBoard ? (
                    <div className="absolute inset-0 bg-purple-500/20 haki-aura-active border-2 border-purple-400 z-10 pointer-events-none overflow-hidden">
                      <div className="absolute inset-0 bg-gradient-to-t from-purple-800/40 via-transparent to-purple-800/20 mix-blend-overlay" />
                      {/* Storm lightning bolts */}
                      <div className="haki-lightning-particle top-1 left-2 h-6" style={{ animationDelay: '0.1s' }} />
                      <div className="haki-lightning-particle top-3 right-3 h-8" style={{ animationDelay: '0.4s' }} />
                      <div className="haki-lightning-particle bottom-2 left-1/2 h-5" style={{ animationDelay: '0.8s' }} />
                    </div>
                  ) : theme.selected ? (
                    <div className={`absolute inset-0 ${theme.selected} z-10 pointer-events-none`} />
                  ) : (
                    <div className="absolute inset-0 bg-yellow-400/40 border-2 border-yellow-300 shadow-[inset_0_0_12px_rgba(234,179,8,0.6)] z-10 pointer-events-none" />
                  )
                )}

                {/* Territory Heat Map Overlay */}
                {showTerritory && territoryMap.has(square) && (
                  <div className={`absolute inset-0 z-[5] pointer-events-none mix-blend-color-burn dark:mix-blend-color-dodge transition-colors duration-500 opacity-30 ${
                    territoryMap.get(square) === 'w' ? 'bg-emerald-500' :
                    territoryMap.get(square) === 'b' ? 'bg-red-500' : 'bg-yellow-500'
                  }`} />
                )}

                {/* Check King Red Steam Glow */}
                {isKingInCheck && (
                  isAotBoard ? (
                    <div className="absolute inset-0 bg-red-600/75 aot-steam-danger z-10 pointer-events-none overflow-hidden">
                      <div className="absolute inset-0 bg-gradient-to-t from-red-800/80 via-rose-600/50 to-transparent" />
                      <div className="absolute top-1 left-2 w-3 h-3 rounded-full bg-red-200/70 aot-steam-particle" />
                      <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-rose-200/60 aot-steam-particle" style={{ animationDelay: '0.4s' }} />
                      <div className="absolute bottom-2 left-3 w-3.5 h-3.5 rounded-full bg-red-100/50 aot-steam-particle" style={{ animationDelay: '0.8s' }} />
                    </div>
                  ) : isOnePieceBoard ? (
                    <div className="absolute inset-0 bg-red-600/70 aot-steam-danger z-10 pointer-events-none overflow-hidden mix-blend-color-burn">
                      <div className="absolute inset-0 bg-gradient-to-t from-orange-600/80 via-red-600/50 to-transparent" />
                      <div className="absolute top-1 left-2 w-3 h-3 rounded-full bg-orange-300/70 aot-steam-particle" />
                      <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-orange-400/60 aot-steam-particle" style={{ animationDelay: '0.4s' }} />
                      <div className="absolute bottom-2 left-3 w-3.5 h-3.5 rounded-full bg-red-400/50 aot-steam-particle" style={{ animationDelay: '0.8s' }} />
                    </div>
                  ) : theme.check ? (
                    <div className={`absolute inset-0 ${theme.check} pulse-check z-10 pointer-events-none`} />
                  ) : (
                    <div className="absolute inset-0 bg-rose-600/70 pulse-check shadow-[inset_0_0_20px_rgba(225,29,72,0.8)] z-10 pointer-events-none" />
                  )
                )}

                {/* Legal Move Indicators (green vapour for Iron Wall, moon yellow for Night City) */}
                {showLegalMoves && isLegalTarget && (
                  <div className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
                    {isLegalTarget.isCapture ? (
                      isAotBoard ? (
                        <div className="w-[88%] h-[88%] border-4 border-emerald-400 shadow-[0_0_14px_rgba(34,197,94,0.85)] rounded-full scale-95 transition-transform" />
                      ) : isBatmanBoard ? (
                        <div className="w-[88%] h-[88%] border-4 border-yellow-400 shadow-[0_0_14px_rgba(234,179,8,0.85)] rounded-full scale-95 transition-transform" />
                      ) : (
                        <div className={`w-[85%] h-[85%] border-4 rounded-full scale-95 transition-transform ${theme.captureRing || (isLight ? 'border-slate-900/45' : 'border-white/55')}`} />
                      )
                    ) : (
                      isAotBoard ? (
                        <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 bg-emerald-400 shadow-[0_0_12px_rgba(34,197,94,0.9)] aot-odm-vapor rounded-full ring-2 ring-emerald-300/80" />
                      ) : isBatmanBoard ? (
                        <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 bg-yellow-400 shadow-[0_0_12px_rgba(234,179,8,0.9)] rounded-full ring-2 ring-yellow-300/80" />
                      ) : (
                        <div className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full shadow-sm ${theme.marker || (isLight ? 'bg-slate-900/35' : 'bg-white/50')}`} />
                      )
                    )}
                  </div>
                )}

                {/* Board Coordinates - Engraved Look */}
                {showCoordinates && (
                  <>
                    {/* Rank label on left column */}
                    {fileIdx === 0 && (
                      <span
                        className="board-coord board-coord-rank absolute top-0.5 left-0.5 sm:top-1.5 sm:left-1.5 text-[9px] sm:text-[11px] font-bold select-none leading-none z-15 pointer-events-none uppercase"
                        style={{ color: isLight ? coordColors.onLight : coordColors.onDark }}
                      >
                        {rank}
                      </span>
                    )}
                    {/* File label on bottom row */}
                    {rankIdx === 7 && (
                      <span
                        className="board-coord board-coord-file absolute bottom-0.5 right-0.5 sm:bottom-1.5 sm:right-1.5 text-[9px] sm:text-[11px] font-bold select-none leading-none z-15 pointer-events-none uppercase"
                        style={{ color: isLight ? coordColors.onLight : coordColors.onDark }}
                      >
                        {file}
                      </span>
                    )}
                  </>
                )}
              </div>
            );
          })}</div>
        ))}

        {/* Checkmate / Draw Overlays */}
        <AnimatePresence>
          {showGameOverOverlay && !fxOn && game.isGameOver() && game.history().length > 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/40 backdrop-blur-sm pointer-events-none"
            >
              <div className="text-center space-y-2 p-6 rounded-3xl bg-black/80 border border-white/10 shadow-2xl">
                <h2 className="text-3xl font-black text-[#F5C453] uppercase tracking-widest animate-pulse">
                  {game.isCheckmate() ? 'Checkmate' : 'Game Over'}
                </h2>
                <p className="text-xs text-white/60 font-medium">
                  {game.isCheckmate() ? (game.turn() === 'w' ? 'Black Wins' : 'White Wins') : 'Draw'}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Animated Pieces Overlay Layer with Framer Motion Spring Transitions */}
        <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          <AnimatePresence initial={false}>
            {activePieces.map(p => {
              const file = p.square[0];
              const rank = p.square[1];
              const colIdx = fileIndexMap[file] ?? -1;
              const rankIdx = rankIndexMap[rank] ?? -1;

              if (colIdx === -1 || rankIdx === -1) return null;

              const isHiddenByDrag = draggingSquare === p.square;
              const themeToUse =
                p.color === 'w'
                  ? (whitePieceTheme || pieceTheme)
                  : (blackPieceTheme || pieceTheme);
              const isKingInCheck = p.type === 'k' && kingInCheckSquare === p.square;

              return (
                <motion.div
                  key={p.id}
                  id={`piece-${p.id}`}
                  initial={false}
                  animate={{
                    x: `${colIdx * 100}%`,
                    y: `${rankIdx * 100}%`,
                    opacity: isHiddenByDrag ? 0 : 1,
                    scale: isHiddenByDrag ? 0.9 : 1,
                  }}
                  exit={{
                    opacity: 0,
                    scale: 0.2,
                    transition: { duration: 0.2, ease: 'easeOut' }
                  }}
                  transition={
                    isRotating
                      ? { duration: 0 }
                      : {
                          type: 'spring',
                          stiffness: 500,
                          damping: 28,
                          mass: 0.4
                        }
                  }
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '12.5%',
                    height: '12.5%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div
                    className="chess-board-piece w-[85%] h-[85%] flex items-center justify-center pointer-events-none select-none"
                    data-piece-color={p.color}
                    data-square={p.square}
                  >
                    <ChessPiece
                      type={p.type}
                      color={p.color}
                      theme={themeToUse}
                    />
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        <BoardArrows list={shownArrows} isFlipped={isFlipped} />

        {/* Chess event effects: check, captures, promotions, outcomes (src/fx) */}
        <BoardFxLayer fen={fen} isFlipped={isFlipped} boardRef={boardRef} renderPiece={renderFxPiece} />

        {/* UKH University Seal Watermark Overlay */}
        {boardTheme === 'ukh' && <UkhBoardWatermark />}

        {/* Iron Wall battlements watermark */}
        {isAotBoard && <AotBoardWatermark />}
        {isPeshmergaBoard && <PeshmergaBoardWatermark />}

        {/* Night City skyline watermark */}
        {isBatmanBoard && <BatmanBoardWatermark />}

      </div>

      {/* Weather Overlay */}
      {showWeather && typeof evalScore === 'number' && (
        <div className="absolute inset-0 z-25 pointer-events-none overflow-hidden rounded-2xl mix-blend-screen opacity-70">
          {evalScore > 2 && (
            <div className="absolute inset-0 bg-gradient-to-b from-yellow-300/30 to-orange-400/10 animate-pulse pointer-events-none" />
          )}
          {evalScore < -2 && (
            <div className="absolute inset-0 bg-slate-900/40 pointer-events-none flex flex-col justify-between">
              <div className="w-full h-full absolute inset-0 animate-[flash_3s_ease-out_infinite] bg-white/20 opacity-0" />
              {/* Rain lines */}
              <div className="w-full h-full relative overflow-hidden">
                {STATIC_RAIN_DROPS.map((drop) => (
                  <div
                    key={drop.id}
                    className="absolute w-[1px] h-12 bg-white/40 animate-rain"
                    style={{
                      left: drop.left,
                      animationDuration: drop.duration,
                      animationDelay: drop.delay
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          {Math.abs(evalScore) <= 0.5 && (
            <div className="absolute inset-0 bg-slate-300/10 backdrop-blur-[1px] animate-[pulse_4s_ease-in-out_infinite] pointer-events-none" />
          )}
        </div>
      )}

      {/* Floating Dragged Piece with 120 FPS GPU Transform */}
      {draggingSquare && (
        <div
          ref={dragPieceRef}
          className="fixed pointer-events-none z-50 w-16 h-16 top-0 left-0 chess-drag-piece chess-board-piece will-change-transform"
          data-piece-color={boardPiecesMap.get(draggingSquare)?.color}
          style={{
            // The lift-up scale lives in the same transform, after the move, so it enlarges the piece
            // around its centre instead of multiplying its screen position.
            transform: `translate3d(${dragPosRef.current.x - 32}px, ${dragPosRef.current.y - 32}px, 0px) scale(1.1)`
          }}
        >
          {(() => {
            const p = boardPiecesMap.get(draggingSquare);
            if (!p) return null;
            return (
              <ChessPiece
                type={p.type}
                color={p.color as PieceColor}
                theme={p.color === 'w' ? (whitePieceTheme || pieceTheme) : (blackPieceTheme || pieceTheme)}
              />
            );
          })()}
        </div>
      )}
    </div>
  );
});

export const ChessBoard: React.FC<ChessBoardProps> = ({ allowSpatial = true, showViewToggle = true, ...props }) => {
  const { settings, updateSettings } = useSettings();
  if (!allowSpatial) {
    return (
      <ComponentErrorBoundary componentName="ChessBoard">
        <ChessBoardInner {...props} />
      </ComponentErrorBoundary>
    );
  }
  const spatial = settings.boardView === '3d';
  return (
    <div className="w-full flex flex-col gap-2">
      {showViewToggle && <BoardViewToggle showLabel={false} className="justify-end" />}
      <ComponentErrorBoundary componentName="ChessBoard">
        {spatial ? (
          <React.Suspense fallback={<div className="w-full aspect-[4/3] rounded-[14px] ds-skeleton" aria-busy="true" />}>
            <SpatialBoard
              game={props.game}
              isFlipped={props.isFlipped}
              boardTheme={props.boardTheme}
              lastMove={props.lastMove ?? null}
              onMove={(from, to) => { props.onMove(from, to); }}
              disabled={props.disabled}
              showLegalMoves={props.showLegalMoves}
              highlightLastMove={props.highlightLastMove}
              hintSquares={props.hintSquares}
              planFor={props.planFor}
              arrows={props.arrows}
              onUnsupported={() => {
                updateSettings({ boardView: '2d' });
                toast.error('3D view needs WebGL, which this browser does not provide.');
              }}
            />
          </React.Suspense>
        ) : (
          <ChessBoardInner {...props} />
        )}
      </ComponentErrorBoundary>
    </div>
  );
};

