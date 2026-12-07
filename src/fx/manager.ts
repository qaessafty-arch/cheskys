// ChessEventManager: the one place chess events go through.
// Listens to real engine events (moves chess.js accepted, results the game recorded), identifies
// the event, picks the theme's animation and sound, hands the plan to whichever board shows that
// position, and reports when a cinematic has finished so the result panel can follow.
// It never changes a game, never writes anything and never delays a move or a server update:
// everything here runs after the game state has already changed.
import type { Chess } from 'chess.js';
import { detectMoveEvents, outcomeFromResult, type RecordedResult } from './detect';
import {
  AbandonAnimation, CaptureAnimation, CheckAnimation, CheckmateAnimation, ConnectionAnimation,
  DrawAnimation, PromotionAnimation, ResignationAnimation, TimeoutAnimation, type FxContext,
} from './animations';
import type { FxPlan } from './plan';
import { chessSound, type ChessSoundManager, type FxSoundId } from './sound';
import { fxThemeFor } from './theme';
import type { ChessEvent, CheckmateStyle, CheckmateVariant, ConnectionEvent, MoveEvent, OutcomeEvent, PieceKind, Side } from './types';
import { isConnection, isOutcome } from './types';

export interface FxSettings {
  animations: boolean;
  cinematic: boolean;
  captures: boolean;
  victory: boolean;
  themeEffects: boolean;
  checkmateStyle: CheckmateStyle;
  intensity: 'subtle' | 'balanced' | 'expressive';
  boardTheme?: string;
  eventVolumes?: Partial<Record<FxSoundId, number>>;
}

export const DEFAULT_FX: FxSettings = {
  animations: true,
  cinematic: true,
  captures: true,
  victory: true,
  themeEffects: true,
  checkmateStyle: 'random',
  intensity: 'balanced',
};

const INTENSITY = { subtle: 0.6, balanced: 1, expressive: 1.35 } as const;

export interface FxDelivery {
  event: ChessEvent;
  /** Null when animations are off: the event still happened (and still made its sound). */
  plan: FxPlan | null;
}

type Listener = (d: FxDelivery) => void;

export interface GameContext {
  /** The viewer's side, or null at a shared screen. */
  pov?: Side | null;
  names?: Partial<Record<Side, string>>;
  ratingChange?: { delta: number; after?: number } | null;
}

const CAPTURE_SOUND: Record<Exclude<PieceKind, 'k'>, FxSoundId> = {
  p: 'capture_pawn', n: 'capture_knight', b: 'capture_bishop', r: 'capture_rook', q: 'capture_queen',
};

const readReduced = () => typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

export class ChessEventManager {
  private listeners = new Set<Listener>();
  private busyListeners = new Set<(busy: boolean) => void>();
  private seen = new Map<string, number>();
  private feeds = new Map<string, string[]>();
  private busyTimer: ReturnType<typeof setTimeout> | null = null;
  private busyUntil = 0;
  settings: FxSettings = { ...DEFAULT_FX };
  game: GameContext = {};
  /** Overridable for tests. */
  reducedMotion: () => boolean = readReduced;
  random: () => number = Math.random;
  /** Every delivered event, newest last (diagnostics and tests). */
  readonly history: { type: string; fen: string; plan: string | null; at: number }[] = [];

  constructor(private sound: ChessSoundManager = chessSound) {}

  configure(next: Partial<FxSettings>) {
    this.settings = { ...this.settings, ...next };
    this.sound.setPack(fxThemeFor(this.settings.boardTheme, this.settings.themeEffects).sound);
    this.sound.setEventVolumes(this.settings.eventVolumes);
  }

  setGameContext(ctx: GameContext) {
    this.game = { ...this.game, ...ctx };
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /** Whether a cinematic (an outcome) is playing; the result panel waits for it. */
  get busy() { return Date.now() < this.busyUntil; }

  subscribeBusy(fn: (busy: boolean) => void) {
    this.busyListeners.add(fn);
    return () => { this.busyListeners.delete(fn); };
  }

  /** Ends the current cinematic now (the player tapped Skip). The final position stays as it is. */
  skip() {
    this.busyUntil = 0;
    if (this.busyTimer) clearTimeout(this.busyTimer);
    this.busyTimer = null;
    this.busyListeners.forEach(fn => fn(false));
  }

  private context(): FxContext {
    const intensity = INTENSITY[this.settings.intensity] ?? 1;
    const theme = fxThemeFor(this.settings.boardTheme, this.settings.themeEffects);
    return {
      theme,
      intensity: intensity * theme.motion,
      reduced: this.reducedMotion(),
      pov: this.game.pov ?? null,
      cinematic: this.settings.cinematic,
      captures: this.settings.captures,
      victory: this.settings.victory,
      names: this.game.names,
      ratingChange: this.game.ratingChange,
    };
  }

  /** The variant shown for a checkmate nobody chose Execute or Spare for. */
  styleVariant(): CheckmateVariant {
    const s = this.settings.checkmateStyle;
    if (s === 'random') return this.random() < 0.5 ? 'execution' : 'mercy';
    return s;
  }

  planFor(event: ChessEvent): FxPlan | null {
    const ctx = this.context();
    if (isConnection(event)) return ConnectionAnimation.plan(event, ctx);
    if (isOutcome(event)) {
      switch (event.type) {
        case 'checkmate': return CheckmateAnimation.plan(event, ctx);
        case 'resignation': return ResignationAnimation.plan(event, ctx);
        case 'timeout': return TimeoutAnimation.plan(event, ctx);
        case 'abandoned': return AbandonAnimation.plan(event, ctx);
        default: return DrawAnimation.plan(event, ctx);
      }
    }
    const e = event as MoveEvent;
    switch (e.type) {
      case 'check': return CheckAnimation.plan(e, ctx);
      case 'promotion': return PromotionAnimation.plan(e, ctx);
      case 'capture':
      case 'en_passant':
      case 'castling': return CaptureAnimation.plan(e, ctx);
      default: return null;
    }
  }

  private key(e: ChessEvent) {
    if (isConnection(e)) return `${e.type}|${e.side}|${e.fen}|${e.ply}`;
    return `${e.type}|${e.fen}|${e.ply}`;
  }

  private remember(key: string): boolean {
    const now = Date.now();
    if (this.seen.has(key)) return false;
    this.seen.set(key, now);
    if (this.seen.size > 400) {
      for (const [k, at] of this.seen) if (now - at > 10 * 60_000 || this.seen.size > 300) this.seen.delete(k);
    }
    return true;
  }

  /** Forgets what was played: a new game starts (the same opening position can play again). */
  reset() {
    this.seen.clear();
    // Feeds are kept: a new game's first position differs in length from the last one seen, so it
    // is recorded silently, and the first move then plays. (Clearing them made that first move
    // silent whenever the new game began from the position already on screen.)
    this.sound.stopAll();
    this.skip();
  }

  private deliver(event: ChessEvent, plan: FxPlan | null) {
    this.history.push({ type: event.type, fen: event.fen, plan: plan?.event ?? null, at: Date.now() });
    if (this.history.length > 300) this.history.splice(0, this.history.length - 300);
    if (plan?.cinematic && plan.duration > 0) {
      this.busyUntil = Date.now() + plan.duration;
      if (this.busyTimer) clearTimeout(this.busyTimer);
      this.busyListeners.forEach(fn => fn(true));
      this.busyTimer = setTimeout(() => { this.busyTimer = null; this.busyUntil = 0; this.busyListeners.forEach(fn => fn(false)); }, plan.duration);
    }
    const delivery = { event, plan };
    this.listeners.forEach(fn => { try { fn(delivery); } catch { /* a board failing must not stop the others */ } });
  }

  private animationsOn() { return this.settings.animations; }

  /** Plays the events of one move: one sound (the most important), one animation per event. */
  emitMove(events: MoveEvent[]) {
    const fresh = events.filter(e => this.remember(this.key(e)));
    if (!fresh.length) return;
    const top = fresh[fresh.length - 1];
    const m = top.move;
    const types = new Set(fresh.map(e => e.type));
    let sound: FxSoundId = 'move';
    // A checkmating move gets no check sound: the checkmate sound follows with the result.
    if (types.has('check') && !m.san.includes('#')) sound = 'check';
    else if (types.has('promotion')) sound = 'promotion';
    else if (types.has('castling')) sound = 'castling';
    else if (types.has('en_passant')) sound = 'en_passant';
    else if (types.has('capture') && m.captured && m.captured !== 'k') sound = CAPTURE_SOUND[m.captured];
    this.sound.play(sound, { piece: m.piece, color: m.color });
    for (const e of fresh) {
      const plan = this.animationsOn() ? this.planFor(e) : null;
      if (plan || e.type !== 'move') this.deliver(e, plan);
    }
  }

  /** Plays a result. Returns the event, or null when it was already played or cannot be shown. */
  emitOutcome(event: OutcomeEvent): OutcomeEvent | null {
    if (!this.remember(this.key(event))) return null;
    const pov = this.game.pov ?? null;
    const sound: FxSoundId = event.type === 'checkmate'
      ? (event.variant === 'execution' && this.settings.cinematic ? 'execution' : event.variant === 'mercy' && this.settings.cinematic ? 'mercy' : 'checkmate')
      : event.type === 'resignation' ? 'resignation'
      : event.type === 'timeout' ? 'timeout'
      : event.type === 'stalemate' ? 'stalemate'
      : event.type === 'abandoned' ? (pov && event.winner === pov ? 'victory' : 'defeat')
      : 'draw';
    this.sound.stopAll();
    this.sound.play(sound);
    if (event.winner !== 'draw' && sound !== 'victory' && sound !== 'defeat') {
      const lost = pov !== null && event.winner !== pov;
      this.sound.playAfterCurrent(lost ? 'defeat' : 'victory', 400);
    }
    this.deliver(event, this.animationsOn() ? this.planFor(event) : null);
    return event;
  }

  emitConnection(side: Side, online: boolean, fen: string, ply: number) {
    const e: ConnectionEvent = { type: online ? 'reconnect' : 'disconnect', side, fen, ply };
    // A reconnect is only news after a disconnect for the same side.
    const offKey = `disconnect|${side}|${fen}|${ply}`;
    if (online && !this.seen.has(offKey)) return;
    if (!online && this.seen.has(offKey)) return;
    if (online) this.seen.delete(offKey); else this.seen.set(offKey, Date.now());
    this.sound.play(online ? 'reconnect' : 'disconnect');
    this.deliver(e, this.animationsOn() ? this.planFor(e) : null);
  }

  /**
   * Feeds a game's current position. Only a position exactly one legal move after the last one
   * seen on this feed plays move events; undo, redo, loading a game or jumping through history
   * is silent. `feed` separates games shown at the same time.
   */
  ingestGame(feed: string, game: Chess) {
    const sans = game.history();
    const prev = this.feeds.get(feed);
    this.feeds.set(feed, sans);
    if (!prev) return;
    if (sans.length !== prev.length + 1) return;
    for (let i = 0; i < prev.length; i++) if (prev[i] !== sans[i]) return;
    this.emitMove(detectMoveEvents(game));
  }

  /** Records a feed's position without playing anything (undo, redo, loading a game). */
  silence(feed: string, game: Chess) {
    this.feeds.set(feed, game.history());
  }

  /** Feeds a recorded result. Checkmate without a player's choice uses the checkmate style setting. */
  ingestResult(result: RecordedResult | null | undefined, game: Chess): OutcomeEvent | null {
    if (!result || !result.reason && !result.status) return null;
    const event = outcomeFromResult(result, game, this.styleVariant());
    return event ? this.emitOutcome(event) : null;
  }
}

export const chessEvents = new ChessEventManager();

// Development builds only: lets end-to-end tests read what was played. Not in production bundles.
if (import.meta.env?.DEV && typeof window !== 'undefined') {
  (window as unknown as { __fx?: unknown }).__fx = { events: chessEvents, sound: chessSound };
}
