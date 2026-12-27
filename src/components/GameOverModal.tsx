import React, { Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogRef } from '../system/useDialogRef';
import { BrandLogo } from '../brand/Brand';
import { motion } from 'motion/react';
import { GameResult } from '../types/chess';
import { Crown, RefreshCw, Compass, Award, X, GraduationCap, Flag, Handshake, ChevronDown, Swords, Share2, Clapperboard } from 'lucide-react';
import { shareGameCard } from '../utils/shareCard';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import { AiMangaRecap } from './AiMangaRecap';
import { useTranslation } from 'react-i18next';
import { translateReason } from '../utils/resultReasons';
import { useOptionalSettings } from '../context/SettingsContext';
import { FilmPlayer, MIN_FILM_PLIES } from '../film';

interface GameOverModalProps {
  result: GameResult;
  onRematch: () => void;
  onNewGame: () => void;
  onAnalyze: () => void;
  onPracticePuzzles?: () => void;
  onReviewWithCoach?: () => void;
  onClose: () => void;
  pgn?: string;
  rematchState?: 'none' | 'offered_by_me' | 'offered_by_opponent';
  onAcceptRematch?: () => void;
  /** Set only when a rating change was really recorded; `after` when the new rating is known. */
  ratingChange?: { delta: number; after?: number; practice?: boolean } | null;
  /** The colour the viewer played; the result is then told as Victory / Defeat / Draw. */
  playerColor?: 'w' | 'b' | null;
  /** Half-moves played. */
  plies?: number;
  /** Wall-clock length of the game in seconds. */
  durationSeconds?: number | null;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const formatDuration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

/** Counts from 0 to `value` once, unless the viewer prefers reduced motion. */
const useCountUp = (value: number, durationMs = 700) => {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs]);
  return shown;
};

export const GameOverModal: React.FC<GameOverModalProps> = ({
  result,
  ratingChange,
  onRematch,
  onNewGame,
  onAnalyze,
  onPracticePuzzles,
  onReviewWithCoach,
  onClose,
  pgn,
  rematchState = 'none',
  onAcceptRematch,
  playerColor = null,
  plies,
  durationSeconds
}) => {
  const dialogRef = useDialogRef(onClose);
  const { t } = useTranslation();
  const isDraw = result.winner === 'draw';
  const hasPov = playerColor === 'w' || playerColor === 'b';
  const won = hasPov && result.winner === playerColor;
  const lost = hasPov && !isDraw && !!result.winner && result.winner !== playerColor;
  const [showRecap, setShowRecap] = useState(false);
  const [showFilm, setShowFilm] = useState(false);
  const delta = useCountUp(ratingChange?.delta ?? 0);
  // Confetti is opt-in (Settings > Animations): the board's own victory animation is the default.
  const confettiOn = useOptionalSettings()?.celebrationConfetti === true;

  useEffect(() => {
    // Celebrate a win, quietly; never a loss, never for reduced-motion users
    const celebrate = hasPov ? won : !!result.winner && !isDraw;
    if (!confettiOn || !celebrate || prefersReducedMotion()) return;
    try {
      confetti({ particleCount: 60, spread: 60, startVelocity: 32, origin: { y: 0.55 }, colors: ['#0A84FF', '#30D158', '#FFD60A', '#F5F5F7'], disableForReducedMotion: true });
    } catch {
      // confetti is decoration only
    }
  }, [result.winner, hasPov, won, isDraw, confettiOn]);

  const title = hasPov
    ? (won ? t('result.victory', 'Victory') : lost ? t('result.defeat', 'Defeat') : t('result.draw', 'Draw'))
    : (isDraw ? t('result.draw', 'Draw') : result.winner === 'w' ? t('result.whiteWins', 'White wins') : t('result.blackWins', 'Black wins'));
  const encouragement = hasPov && lost ? t('result.wellFought', 'Well fought.') : null;
  const score = result.winner === 'w' ? '1–0' : result.winner === 'b' ? '0–1' : '½–½';
  const Icon = isDraw ? Handshake : lost ? Flag : Crown;
  const tone = won
    ? 'text-[var(--ds-warning,#f59e0b)] bg-[color-mix(in_srgb,var(--ds-warning,#f59e0b)_14%,transparent)]'
    : 'text-[var(--ds-text-2,#94a3b8)] bg-[var(--ds-fill,rgba(255,255,255,0.06))]';

  const stats: { key: string; label: string; value: React.ReactNode }[] = [];
  if (ratingChange) {
    stats.push({
      key: 'rating',
      label: ratingChange.practice ? t('result.practiceRating', 'Practice rating') : t('result.rating', 'Rating'),
      value: (
        <span className={ratingChange.delta > 0 ? 'text-[var(--ds-success,#22c55e)]' : ratingChange.delta < 0 ? 'text-[var(--ds-danger,#ef4444)]' : ''}>
          {ratingChange.delta > 0 ? '+' : ratingChange.delta < 0 ? '−' : '±'}{Math.abs(delta)}
          {ratingChange.after !== undefined && <span className="ml-1.5 text-[var(--ds-text-3,#6b7280)] text-[13px]">→ {ratingChange.after}</span>}
        </span>
      )
    });
  }
  if (plies !== undefined && plies > 0) stats.push({ key: 'moves', label: t('result.moves', 'Moves'), value: Math.ceil(plies / 2) });
  if (durationSeconds) stats.push({ key: 'duration', label: t('result.duration', 'Duration'), value: formatDuration(durationSeconds) });

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4" role="presentation" onClick={onClose}>
      <motion.div
        ref={dialogRef} role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
        onClick={e => e.stopPropagation()}
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
        className="relative obsidian-panel w-full sm:max-w-[400px] max-h-[92svh] overflow-y-auto rounded-t-[22px] sm:rounded-[22px] p-6 pb-[calc(24px+env(safe-area-inset-bottom))] sm:pb-6 text-center"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('result.close', 'Close')}
          className="absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center text-[var(--ds-text-2,#94a3b8)] bg-[var(--ds-fill,rgba(255,255,255,0.06))] hover:bg-[var(--ds-fill-hover,rgba(255,255,255,0.1))] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.05 }}
          className={won ? 'cks-energy mx-auto mt-2 mb-4 w-20 h-20' : `w-16 h-16 mx-auto mt-2 mb-4 rounded-full flex items-center justify-center ${tone}`}
        >
          {won
            ? <BrandLogo size={80} className="drop-shadow-[0_10px_24px_rgba(8,124,255,0.45)]" />
            : <Icon className="w-8 h-8" strokeWidth={1.8} />}
        </motion.div>

        <h2 id="game-over-title" className="text-[28px] leading-tight font-semibold text-[var(--ds-text,#fff)]">{title}</h2>
        <p className="mt-1 text-[15px] text-[var(--ds-text-2,#94a3b8)]">
          {/* bdi keeps the score and the (English) reason in order inside right-to-left text */}
          <bdi dir="ltr" className="tabular-nums text-[var(--ds-text,#fff)]">{score}</bdi>{' '}
          <bdi>{translateReason(result.reason, t)}{encouragement ? '.' : ''}</bdi>
          {encouragement && <> {encouragement}</>}
        </p>

        {stats.length > 0 && (
          <dl className={`mt-5 grid gap-px overflow-hidden rounded-[14px] bg-[var(--ds-border,rgba(255,255,255,0.08))] ${stats.length === 3 ? 'grid-cols-3' : stats.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {stats.map(s => (
              <div key={s.key} className="bg-[var(--ds-surface-2,rgba(255,255,255,0.04))] px-2 py-3">
                <dt className="text-[12px] text-[var(--ds-text-3,#6b7280)]">{s.label}</dt>
                <dd className="mt-0.5 text-[18px] font-semibold tabular-nums text-[var(--ds-text,#fff)]" data-testid={s.key === 'rating' ? 'rating-change' : undefined}>{s.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-6 space-y-2">
          {rematchState === 'offered_by_opponent' ? (
            <button type="button" onClick={onAcceptRematch || onRematch} className="w-full h-12 rounded-[12px] flex items-center justify-center gap-2 bg-[var(--ds-success,#22c55e)] text-[var(--ds-on-accent,#fff)] text-[15px] font-semibold">
              <RefreshCw className="w-4 h-4" /> {t('result.acceptRematch', 'Accept rematch')}
            </button>
          ) : rematchState === 'offered_by_me' ? (
            <button type="button" disabled className="w-full h-12 rounded-[12px] flex items-center justify-center gap-2 bg-[var(--ds-fill,rgba(255,255,255,0.06))] text-[var(--ds-text-2,#94a3b8)] text-[15px] font-medium">
              <RefreshCw className="w-4 h-4 animate-spin" /> {t('result.waiting', 'Waiting for opponent…')}
            </button>
          ) : (
            <button type="button" onClick={onRematch} className="w-full h-12 rounded-[12px] flex items-center justify-center gap-2 bg-[var(--ds-accent,#3b82f6)] hover:bg-[var(--ds-accent-hover,#2563eb)] text-[var(--ds-on-accent,#fff)] text-[15px] font-semibold">
              <RefreshCw className="w-4 h-4" /> {t('result.rematch', 'Rematch')}
            </button>
          )}

          {pgn && (plies ?? MIN_FILM_PLIES) >= MIN_FILM_PLIES && (
            <button type="button" onClick={() => setShowFilm(true)} data-testid="watch-film" className="w-full h-12 rounded-[12px] flex items-center justify-center gap-2 border border-[var(--ds-accent,#3b82f6)] text-[var(--ds-text,#fff)] hover:bg-[var(--ds-fill-hover,rgba(255,255,255,0.1))] text-[15px] font-semibold">
              <Clapperboard className="w-4 h-4" /> {t('film.watch', 'Watch your game film')}
            </button>
          )}

          <div className={`grid gap-2 ${onReviewWithCoach ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {onReviewWithCoach && (
              <button type="button" onClick={onReviewWithCoach} className="h-11 rounded-[12px] flex items-center justify-center gap-2 bg-[var(--ds-fill,rgba(255,255,255,0.06))] hover:bg-[var(--ds-fill-hover,rgba(255,255,255,0.1))] text-[var(--ds-text,#fff)] text-[14px] font-medium">
                <GraduationCap className="w-4 h-4" /> {lost ? t('result.reviewMistakes', 'Review mistakes') : t('result.review', 'Review')}
              </button>
            )}
            <button type="button" onClick={onAnalyze} className="h-11 rounded-[12px] flex items-center justify-center gap-2 bg-[var(--ds-fill,rgba(255,255,255,0.06))] hover:bg-[var(--ds-fill-hover,rgba(255,255,255,0.1))] text-[var(--ds-text,#fff)] text-[14px] font-medium">
              <Compass className="w-4 h-4" /> {t('result.analyze', 'Analyze')}
            </button>
            {pgn && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const outcome = await shareGameCard(pgn, result.winner, playerColor ?? null);
                    if (outcome === 'downloaded') toast.success(t('result.cardSaved', 'Game card saved'));
                  } catch {
                    toast.error(t('result.cardFailed', 'Could not make the game card. Please try again.'));
                  }
                }}
                className="sm:col-span-2 h-11 rounded-[12px] flex items-center justify-center gap-2 bg-[var(--ds-fill,rgba(255,255,255,0.06))] hover:bg-[var(--ds-fill-hover,rgba(255,255,255,0.1))] text-[var(--ds-text,#fff)] text-[14px] font-medium"
              >
                <Share2 className="w-4 h-4" /> {t('result.shareCard', 'Share this game')}
              </button>
            )}
          </div>

          <div className="flex items-center justify-center gap-5 pt-2 text-[14px]">
            <button type="button" onClick={onNewGame} className="flex items-center gap-1.5 text-[var(--ds-accent-ink,var(--ds-accent,#60a5fa))] hover:underline underline-offset-4">
              <Swords className="w-4 h-4" /> {t('result.newOpponent', 'New opponent')}
            </button>
            {onPracticePuzzles && (
              <button type="button" onClick={onPracticePuzzles} className="flex items-center gap-1.5 text-[var(--ds-accent-ink,var(--ds-accent,#60a5fa))] hover:underline underline-offset-4">
                <Award className="w-4 h-4" /> {t('result.practicePuzzles', 'Practice puzzles')}
              </button>
            )}
          </div>
        </div>

        {pgn && (
          <div className="mt-5 pt-4 border-t border-[var(--ds-border,rgba(255,255,255,0.08))] text-left">
            <button
              type="button"
              onClick={() => setShowRecap(v => !v)}
              aria-expanded={showRecap}
              className="w-full flex items-center justify-between text-[14px] text-[var(--ds-text-2,#94a3b8)] hover:text-[var(--ds-text,#fff)]"
            >
              {t('result.aiRecap', 'AI game recap')}
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${showRecap ? 'rotate-180' : ''}`} />
            </button>
            {showRecap && <div className="mt-3"><AiMangaRecap pgn={pgn} /></div>}
          </div>
        )}
      </motion.div>
      {/* React passes clicks up through portals: without this, a click in the film would close the result. */}
      {showFilm && pgn && (
        <div onClick={e => e.stopPropagation()}>
          <Suspense fallback={null}>
            <FilmPlayer pgn={pgn} winner={result.winner} reason={result.reason} playerColor={playerColor} onClose={() => setShowFilm(false)} />
          </Suspense>
        </div>
      )}
    </div>
  , document.body);
};
