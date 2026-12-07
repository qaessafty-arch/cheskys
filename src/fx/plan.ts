// A plan is what a board plays for one event: timed cues, independent of how they are drawn.
// The 2D board draws cues with CSS transforms; the 3D board with three.js objects. Times are ms.
import type { PieceKind, PlacedPiece, Side } from './types';

export type PieceEffect =
  | 'shake'        // reacts (check, execution build-up)
  | 'shatter'      // execution: breaks apart (electric themes)
  | 'fall'         // execution: falls over (battlefield themes)
  | 'topple'       // execution: tips over gently (minimal themes)
  | 'bow'          // lowers its head (resignation, mercy)
  | 'lower'        // sinks slightly (defeat, stalemate)
  | 'approach'     // leans toward a target (mercy attacker)
  | 'pause'        // holds still, slightly raised
  | 'materialize-q'
  | 'materialize-r'
  | 'materialize-b'
  | 'materialize-n'
  | 'castle';      // a short defensive settle

export type SideEffect = 'dim' | 'glow' | 'offline' | 'fade' | 'shimmer';

export type CaptureStyle = 'pop' | 'jolt' | 'fragment' | 'crumble' | 'dissolve';

export type TitleTone = 'victory' | 'defeat' | 'draw' | 'neutral' | 'execution' | 'mercy' | 'warning';

export type Cue =
  | { kind: 'pulse'; square: string; color: string; start: number; dur: number; rings?: number }
  | { kind: 'glow'; squares: string[]; color: string; start: number; dur: number; hold?: boolean }
  | { kind: 'wave'; from: string | EdgePoint; to: string; color: string; start: number; dur: number }
  | { kind: 'ripple'; origin: string | 'center'; color: string; start: number; dur: number; strength?: number }
  | { kind: 'shade'; level: number; color: string; start: number; dur: number; hold?: boolean }
  | { kind: 'light'; origin: string | 'center'; color: string; start: number; dur: number; hold?: boolean }
  | { kind: 'piece'; square: string; effect: PieceEffect; start: number; dur: number; toward?: string; hold?: boolean }
  | { kind: 'side'; side: Side; effect: SideEffect; color?: string; start: number; dur: number; hold?: boolean }
  | { kind: 'ghost'; square: string; piece: { type: PieceKind; color: Side }; style: CaptureStyle; color: string; start: number; dur: number }
  | { kind: 'trail'; from: string; to: string; color: string; start: number; dur: number }
  | { kind: 'echo'; pieces: PlacedPiece[]; color: string; start: number; dur: number }
  | { kind: 'counter'; from: number; to: number; label: string; start: number; dur: number }
  | { kind: 'impact'; square: string; color: string; start: number; dur: number }
  | { kind: 'shield'; square: string; color: string; start: number; dur: number }
  | { kind: 'banner'; text: string; tone: TitleTone; start: number; dur: number; hold?: boolean }
  | { kind: 'title'; key: string; title: string; subtitle?: string; detail?: string; tone: TitleTone; start: number; dur: number };

/** A point on the board's edge, for effects that start off the board (the clock). */
export interface EdgePoint { edge: 'top' | 'bottom'; file: number }

export interface FxPlan {
  /** Event this plan is for (for tests and debugging). */
  event: string;
  cues: Cue[];
  /** When the board may hand control back (the result panel waits for this). */
  duration: number;
  /** Outcome plans are cinematic: they hold the result panel until they end. */
  cinematic: boolean;
}

export const planEnd = (cues: Cue[]) => cues.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
