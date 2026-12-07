// The animation modules. Each turns one engine event into a plan (timed cues) for the theme,
// intensity and motion preference in force. They only read the event: squares come from the
// real final position, so a king is never shown captured and a checkmate is the legal mate.
import type { ConnectionEvent, MoveEvent, OutcomeEvent, PieceKind, Side } from './types';
import type { Cue, FxPlan, PieceEffect, CaptureStyle } from './plan';
import { planEnd } from './plan';
import type { FxThemeProfile } from './theme';

export interface FxContext {
  theme: FxThemeProfile;
  /** 0.6 subtle, 1 balanced, 1.35 expressive (already multiplied by the theme's motion scale). */
  intensity: number;
  /** prefers-reduced-motion: no movement, only light and fades. */
  reduced: boolean;
  /** The viewer's side, or null when both sides are at the same screen (pass and play). */
  pov: Side | null;
  cinematic: boolean;
  captures: boolean;
  victory: boolean;
  names?: Partial<Record<Side, string>>;
  /** The viewer's rating change, when known. */
  ratingChange?: { delta: number; after?: number } | null;
}

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
const colorName = (s: Side) => (s === 'w' ? 'White' : 'Black');
const nameOf = (ctx: FxContext, s: Side) => ctx.names?.[s] || colorName(s);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function plan(event: string, cues: Cue[], cinematic: boolean, ctx: FxContext): FxPlan {
  const out = ctx.reduced ? reduceMotion(cues) : cues;
  return { event, cues: out, duration: planEnd(out), cinematic };
}

const MOTION_EFFECTS: PieceEffect[] = ['shake', 'shatter', 'fall', 'topple', 'approach', 'pause', 'castle', 'materialize-q', 'materialize-r', 'materialize-b', 'materialize-n'];

/**
 * Reduced motion keeps the meaning (which square, which side, which result) with light and fades
 * only: movement becomes a highlight, ripples and waves are left out, captures simply fade.
 */
export function reduceMotion(cues: Cue[]): Cue[] {
  const out: Cue[] = [];
  for (const c of cues) {
    if (c.kind === 'piece' && MOTION_EFFECTS.includes(c.effect)) out.push({ kind: 'glow', squares: [c.square], color: '#ffffff', start: c.start, dur: c.dur, hold: c.hold });
    else if (c.kind === 'piece' && (c.effect === 'bow' || c.effect === 'lower')) out.push({ kind: 'glow', squares: [c.square], color: '#9aa4b2', start: c.start, dur: c.dur, hold: c.hold });
    else if (c.kind === 'wave' || c.kind === 'ripple' || c.kind === 'trail' || c.kind === 'shield') continue;
    else if (c.kind === 'impact') out.push({ kind: 'glow', squares: [c.square], color: c.color, start: c.start, dur: c.dur });
    else if (c.kind === 'ghost') out.push({ ...c, style: 'pop' });
    else if (c.kind === 'side' && c.effect === 'shimmer') out.push({ ...c, effect: 'glow' });
    else if (c.kind === 'pulse') out.push({ kind: 'glow', squares: [c.square], color: c.color, start: c.start, dur: c.dur });
    else out.push(c);
  }
  return out;
}

// --- move events ---------------------------------------------------------------------------

export class CheckAnimation {
  static plan(e: MoveEvent, ctx: FxContext): FxPlan {
    const king = e.kingSquare;
    if (!king) return plan('check', [], false, ctx);
    const { danger, accent } = ctx.theme;
    const cues: Cue[] = [
      { kind: 'pulse', square: king, color: danger, start: 0, dur: 900, rings: ctx.intensity > 1.1 ? 3 : 2 },
      { kind: 'glow', squares: e.checkers ?? [], color: accent, start: 0, dur: 760 },
      ...(e.checkers ?? []).map((sq, i): Cue => ({ kind: 'wave', from: sq, to: king, color: danger, start: 70 + i * 90, dur: 520 })),
    ];
    return plan('check', cues, false, ctx);
  }
}

const CAPTURE_STYLE: Record<Exclude<PieceKind, 'k'>, { style: CaptureStyle; dur: number }> = {
  p: { style: 'pop', dur: 380 },
  n: { style: 'jolt', dur: 520 },
  b: { style: 'fragment', dur: 620 },
  r: { style: 'crumble', dur: 740 },
  q: { style: 'dissolve', dur: 960 },
};

export class CaptureAnimation {
  static plan(e: MoveEvent, ctx: FxContext): FxPlan {
    const m = e.move;
    const cues: Cue[] = [];
    if (e.type === 'castling' && m.rookTo) {
      const kingTo = m.to;
      cues.push(
        { kind: 'glow', squares: [kingTo, m.rookTo], color: ctx.theme.accent, start: 0, dur: 720 },
        { kind: 'piece', square: kingTo, effect: 'castle', start: 120, dur: 420 },
        { kind: 'piece', square: m.rookTo, effect: 'castle', start: 120, dur: 420 },
        { kind: 'shield', square: kingTo, color: ctx.theme.accent2, start: 220, dur: 760 },
      );
      return plan('castling', cues, false, ctx);
    }
    if (!m.captured || m.captured === 'k' || !m.capturedSquare || !ctx.captures) return plan(e.type, [], false, ctx);
    const style = CAPTURE_STYLE[m.captured];
    const victim = { type: m.captured, color: other(m.color) };
    if (e.type === 'en_passant') {
      cues.push(
        { kind: 'trail', from: m.from, to: m.to, color: ctx.theme.accent2, start: 0, dur: 480 },
        { kind: 'ghost', square: m.capturedSquare, piece: victim, style: 'pop', color: ctx.theme.accent, start: 160, dur: 460 },
        { kind: 'glow', squares: [m.capturedSquare], color: ctx.theme.accent, start: 160, dur: 460 },
      );
      return plan('en_passant', cues, false, ctx);
    }
    cues.push({ kind: 'ghost', square: m.capturedSquare, piece: victim, style: style.style, color: ctx.theme.accent2, start: 0, dur: style.dur });
    if (m.captured === 'r') cues.push({ kind: 'impact', square: m.capturedSquare, color: ctx.theme.accent, start: 40, dur: 300 });
    if (m.captured === 'q') cues.push({ kind: 'ripple', origin: m.capturedSquare, color: ctx.theme.accent2, start: 80, dur: 700, strength: 0.5 * ctx.intensity });
    return plan('capture', cues, false, ctx);
  }
}

export class PromotionAnimation {
  static plan(e: MoveEvent, ctx: FxContext): FxPlan {
    const to = e.move.to;
    const piece = (e.move.promotion ?? 'q') as 'q' | 'r' | 'b' | 'n';
    const cues: Cue[] = [
      { kind: 'light', origin: to, color: ctx.theme.accent2, start: 0, dur: 900 },
      { kind: 'ripple', origin: to, color: ctx.theme.accent, start: 120, dur: 600, strength: 0.6 * ctx.intensity },
      { kind: 'piece', square: to, effect: `materialize-${piece}` as PieceEffect, start: 150, dur: 760 },
    ];
    return plan('promotion', cues, false, ctx);
  }
}

// --- outcomes ------------------------------------------------------------------------------

function titleCue(key: string, title: string, subtitle: string | undefined, tone: Extract<Cue, { kind: 'title' }>['tone'], start: number, dur: number, ctx: FxContext, winner?: Side | 'draw'): Cue {
  let detail: string | undefined;
  const rc = ctx.ratingChange;
  if (rc && Number.isFinite(rc.delta) && winner) detail = `${rc.delta > 0 ? '+' : ''}${rc.delta} Elo${rc.after ? ` · ${rc.after}` : ''}`;
  return { kind: 'title', key, title, subtitle, detail, tone, start, dur };
}

const winnerLine = (ctx: FxContext, w: Side) => `${nameOf(ctx, w)} wins`;

export class VictoryAnimation {
  /** The winner's pieces light up in turn, then hold a soft glow. */
  static cues(winner: Side, start: number, ctx: FxContext): Cue[] {
    if (!ctx.victory) return [];
    return [
      { kind: 'side', side: winner, effect: 'shimmer', color: ctx.theme.victory, start, dur: 1100 },
      { kind: 'side', side: winner, effect: 'glow', color: ctx.theme.victory, start: start + 900, dur: 600, hold: true },
    ];
  }
}

export class DefeatAnimation {
  /** Respectful: the losing side dims and the board quietens. The king is not shown falling here. */
  static cues(loser: Side, kingSquare: string | undefined, start: number, ctx: FxContext, kingDone = false): Cue[] {
    if (!ctx.victory) return [];
    const cues: Cue[] = [{ kind: 'side', side: loser, effect: 'dim', start, dur: 800, hold: true }];
    if (kingSquare && !kingDone) cues.push({ kind: 'piece', square: kingSquare, effect: 'lower', start: start + 100, dur: 700, hold: true });
    return cues;
  }
}

export class CheckmateAnimation {
  static plan(e: OutcomeEvent, ctx: FxContext): FxPlan {
    const loser = e.loser!;
    const winner = other(loser);
    const king = e.kingSquares?.[loser];
    const attacker = e.checkers?.[0];
    const variant = ctx.cinematic ? e.variant ?? 'classic' : 'classic';
    const t = ctx.theme;
    const k = ctx.intensity;
    const cues: Cue[] = [];
    if (!king) return plan('checkmate', [titleCue('checkmate', 'CHECKMATE', winnerLine(ctx, winner), 'victory', 0, 2600, ctx, winner)], true, ctx);

    if (variant === 'execution') {
      cues.push(
        { kind: 'shade', level: clamp(0.5 * k, 0.25, 0.72), color: t.shade, start: 0, dur: 500, hold: true },
        { kind: 'glow', squares: e.checkers ?? [], color: t.danger, start: 0, dur: 1500 },
        { kind: 'piece', square: king, effect: 'shake', start: 300, dur: 500 },
        ...(attacker ? [{ kind: 'wave', from: attacker, to: king, color: t.danger, start: 300, dur: 500 } as Cue] : []),
        { kind: 'impact', square: king, color: t.danger, start: 820, dur: 300 },
        { kind: 'ripple', origin: king, color: t.danger, start: 820, dur: 800, strength: 0.8 * k },
        { kind: 'piece', square: king, effect: t.executionKing, start: 900, dur: 900, hold: true },
        ...VictoryAnimation.cues(winner, 1700, ctx),
        titleCue('checkmate', 'CHECKMATE', `${winnerLine(ctx, winner)} · Executed`, 'execution', 1900, 2400, ctx, winner),
      );
      if (ctx.pov === loser) cues.push(...DefeatAnimation.cues(loser, king, 1800, ctx, true));
      return plan('checkmate:execution', cues, true, ctx);
    }

    if (variant === 'mercy') {
      cues.push(
        { kind: 'shade', level: clamp(0.3 * k, 0.15, 0.5), color: t.shade, start: 0, dur: 600, hold: true },
        ...(attacker ? [{ kind: 'piece', square: attacker, effect: 'approach', toward: king, start: 0, dur: 900 } as Cue] : []),
        { kind: 'piece', square: king, effect: 'bow', start: 700, dur: 800, hold: true },
        ...(attacker ? [{ kind: 'piece', square: attacker, effect: 'pause', start: 1500, dur: 600 } as Cue] : []),
        { kind: 'light', origin: attacker ?? king, color: t.mercy, start: 2000, dur: 1200, hold: true },
        ...VictoryAnimation.cues(winner, 2300, ctx).map(c => (c.kind === 'side' ? { ...c, color: t.mercy } : c)),
        titleCue('mercy', 'MERCY', `Checkmate · ${winnerLine(ctx, winner)} · Spared`, 'mercy', 2400, 2400, ctx, winner),
      );
      return plan('checkmate:mercy', cues, true, ctx);
    }

    // Classic: no cinematic, the mated king marked and the result.
    cues.push(
      { kind: 'glow', squares: [king], color: t.danger, start: 0, dur: 900, hold: true },
      titleCue('checkmate', 'CHECKMATE', winnerLine(ctx, winner), 'victory', 150, 2400, ctx, winner),
    );
    return plan('checkmate:classic', cues, true, ctx);
  }
}

export class DrawAnimation {
  static plan(e: OutcomeEvent, ctx: FxContext): FxPlan {
    const t = ctx.theme;
    const kings = e.kingSquares ?? {};
    const cues: Cue[] = [];
    const quiet = !ctx.cinematic;
    switch (e.type) {
      case 'stalemate': {
        const k = e.loser ? kings[e.loser] : undefined;
        if (!quiet) {
          cues.push({ kind: 'shade', level: 0.16, color: t.shade, start: 0, dur: 700, hold: true });
          if (k) cues.push({ kind: 'ripple', origin: k, color: t.neutral, start: 200, dur: 1200, strength: 0.4 });
        }
        cues.push(titleCue('stalemate', 'STALEMATE', 'Draw', 'draw', quiet ? 0 : 700, 2400, ctx));
        break;
      }
      case 'threefold':
        if (!quiet && e.echoes?.length) cues.push({ kind: 'echo', pieces: e.echoes, color: t.accent2, start: 0, dur: 1800 });
        cues.push(titleCue('threefold', 'THREEFOLD REPETITION', 'Draw', 'draw', quiet ? 0 : 1100, 2400, ctx));
        break;
      case 'insufficient':
        if (!quiet) {
          cues.push(
            { kind: 'side', side: 'w', effect: 'fade', start: 0, dur: 1000, hold: true },
            { kind: 'side', side: 'b', effect: 'fade', start: 0, dur: 1000, hold: true },
            { kind: 'ripple', origin: 'center', color: t.neutral, start: 200, dur: 1300, strength: 0.4 },
          );
        }
        cues.push(titleCue('insufficient', 'DRAW', 'Insufficient material', 'draw', quiet ? 0 : 900, 2400, ctx));
        break;
      case 'fifty_move':
        if (!quiet) {
          cues.push(
            { kind: 'counter', from: Math.max(0, Math.floor((e.halfmoves ?? 100) / 2) - 12), to: Math.floor((e.halfmoves ?? 100) / 2), label: 'moves without a capture or pawn move', start: 0, dur: 1400 },
            { kind: 'shade', level: 0.18, color: t.shade, start: 600, dur: 800, hold: true },
          );
        }
        cues.push(titleCue('fifty', 'DRAW', 'Fifty-move rule', 'draw', quiet ? 0 : 1300, 2400, ctx));
        break;
      case 'draw_agreed': {
        const both = [kings.w, kings.b].filter(Boolean) as string[];
        if (!quiet) {
          both.forEach(sq => cues.push({ kind: 'pulse', square: sq, color: t.neutral, start: 0, dur: 1300, rings: 2 }));
          cues.push({ kind: 'light', origin: 'center', color: t.neutral, start: 300, dur: 1200, hold: true });
        }
        cues.push(titleCue('agreed', 'DRAW AGREED', undefined, 'draw', quiet ? 0 : 900, 2400, ctx));
        break;
      }
      default:
        if (!quiet) cues.push({ kind: 'light', origin: 'center', color: t.neutral, start: 0, dur: 1000, hold: true });
        cues.push(titleCue('draw', 'DRAW', undefined, 'draw', quiet ? 0 : 500, 2400, ctx));
    }
    return plan(e.type, cues, true, ctx);
  }
}

export class ResignationAnimation {
  /** Not a checkmate: no darkness, no impact. The king bows and the side's pieces lose their glow. */
  static plan(e: OutcomeEvent, ctx: FxContext): FxPlan {
    const loser = e.loser!;
    const winner = other(loser);
    const king = e.kingSquares?.[loser];
    const cues: Cue[] = [];
    if (ctx.cinematic) {
      if (king) cues.push({ kind: 'piece', square: king, effect: 'bow', start: 0, dur: 900, hold: true });
      cues.push({ kind: 'side', side: loser, effect: 'dim', start: 200, dur: 900, hold: true });
      if (ctx.victory) cues.push({ kind: 'side', side: winner, effect: 'glow', color: ctx.theme.victory, start: 600, dur: 900, hold: true });
    }
    cues.push(titleCue('resignation', 'RESIGNATION', `${nameOf(ctx, loser)} resigns · ${winnerLine(ctx, winner)}`, ctx.pov === loser ? 'defeat' : 'neutral', ctx.cinematic ? 900 : 0, 2400, ctx, winner));
    return plan('resignation', cues, true, ctx);
  }
}

export class TimeoutAnimation {
  static plan(e: OutcomeEvent, ctx: FxContext): FxPlan {
    const loser = e.loser!;
    const king = e.kingSquares?.[loser];
    const decisive = e.winner !== 'draw';
    const cues: Cue[] = [];
    if (ctx.cinematic) {
      // From the flagged player's clock (their edge of the board) to their king.
      if (king) {
        cues.push(
          { kind: 'wave', from: { edge: loser === 'w' ? 'bottom' : 'top', file: 7.5 }, to: king, color: ctx.theme.danger, start: 0, dur: 700 },
          { kind: 'pulse', square: king, color: ctx.theme.danger, start: 500, dur: 800, rings: 2 },
        );
      }
      cues.push({ kind: 'side', side: loser, effect: 'dim', start: 700, dur: 800, hold: true });
      if (decisive) cues.push(...VictoryAnimation.cues(other(loser), 1000, ctx));
    }
    const sub = decisive ? `${winnerLine(ctx, e.winner as Side)} on time` : 'Draw · no mating material';
    cues.push(titleCue('timeout', 'TIME OUT', sub, decisive ? (ctx.pov === loser ? 'defeat' : 'victory') : 'draw', ctx.cinematic ? 1100 : 0, 2400, ctx, e.winner));
    return plan('timeout', cues, true, ctx);
  }
}

export class AbandonAnimation {
  static plan(e: OutcomeEvent, ctx: FxContext): FxPlan {
    const loser = e.loser!;
    const winner = other(loser);
    const cues: Cue[] = [];
    if (ctx.cinematic) {
      cues.push({ kind: 'side', side: loser, effect: 'offline', start: 0, dur: 700, hold: true });
      cues.push(...VictoryAnimation.cues(winner, 500, ctx));
    }
    cues.push(titleCue('abandoned', 'GAME ABANDONED', winnerLine(ctx, winner), ctx.pov === winner ? 'victory' : 'neutral', ctx.cinematic ? 600 : 0, 2400, ctx, winner));
    return plan('abandoned', cues, true, ctx);
  }
}

export class ConnectionAnimation {
  static plan(e: ConnectionEvent, ctx: FxContext): FxPlan {
    const mine = ctx.pov === e.side;
    if (e.type === 'disconnect') {
      const text = mine ? 'Connection lost · reconnecting…' : 'Opponent disconnected · waiting for them to reconnect';
      return plan('disconnect', [
        { kind: 'side', side: e.side, effect: 'offline', start: 0, dur: 600, hold: true },
        { kind: 'banner', text, tone: 'warning', start: 0, dur: 600, hold: true },
      ], false, ctx);
    }
    return plan('reconnect', [
      { kind: 'side', side: e.side, effect: 'glow', color: ctx.theme.accent, start: 0, dur: 700 },
      { kind: 'banner', text: mine ? 'Reconnected' : 'Opponent reconnected', tone: 'neutral', start: 0, dur: 1800 },
    ], false, ctx);
  }
}
