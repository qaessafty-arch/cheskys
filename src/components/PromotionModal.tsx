import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogRef } from '../system/useDialogRef';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { PieceType, PieceColor, PieceThemeId } from '../types/chess';
import { ChessPiece } from './ChessPiece';
import { fxThemeFor } from '../fx/theme';
import { useOptionalSettings } from '../context/SettingsContext';

interface PromotionModalProps {
  color: PieceColor;
  pieceTheme: PieceThemeId;
  onSelect: (piece: PieceType) => void;
  /** Board theme for the accent colour; defaults to the player's board theme setting. */
  boardTheme?: string;
}

const PIECES: { type: PieceType; name: string; role: string; key: string }[] = [
  { type: 'q', name: 'Queen', role: 'Any line, any distance', key: 'Q' },
  { type: 'r', name: 'Rook', role: 'Ranks and files', key: 'R' },
  { type: 'b', name: 'Bishop', role: 'Diagonals', key: 'B' },
  { type: 'n', name: 'Knight', role: 'Jumps in an L', key: 'N' },
];

/**
 * Pawn promotion. Keyboard: Q, R, B or N choose at once; arrow keys move between pieces and
 * Enter or Space choose. The board plays the matching materialize effect after the choice.
 */
export const PromotionModal: React.FC<PromotionModalProps> = ({ color, pieceTheme, onSelect, boardTheme }) => {
  const dialogRef = useDialogRef(null);
  const { t } = useTranslation();
  const settings = useOptionalSettings();
  const theme = fxThemeFor(boardTheme ?? settings?.boardTheme, settings?.fxThemeEffects !== false);
  const reduced = useReducedMotion();
  const [focus, setFocus] = useState(0);
  const [chosen, setChosen] = useState<PieceType | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (type: PieceType) => {
    if (chosen) return;
    setChosen(type);
    onSelect(type);
    // Normally the modal closes now; if it stays (the move was refused), allow another choice.
    setTimeout(() => setChosen(null), 900);
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  useEffect(() => { buttons.current[0]?.focus(); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const byKey = PIECES.find(p => p.type === k);
      // Handled keys stop here so the game's own shortcuts do not also act on them.
      if (byKey) { e.preventDefault(); e.stopPropagation(); chooseRef.current(byKey.type); return; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFocus(f => { const n = (f + 1) % PIECES.length; buttons.current[n]?.focus(); return n; });
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocus(f => { const n = (f + PIECES.length - 1) % PIECES.length; buttons.current[n]?.focus(); return n; });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md px-4" data-testid="promotion-modal">
      <motion.div
        ref={dialogRef} role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-title"
        aria-describedby="promotion-hint"
        initial={reduced ? { opacity: 0 } : { scale: 0.92, opacity: 0, y: 12 }}
        animate={reduced ? { opacity: 1 } : { scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 340, damping: 26 }}
        className="relative obsidian-panel rounded-3xl p-6 shadow-2xl max-w-md w-full text-center overflow-hidden"
        style={{ borderColor: `${theme.accent}55`, boxShadow: `0 30px 80px -20px ${theme.accent}40, 0 0 0 1px ${theme.accent}26` }}
      >
        {/* A soft light from the top, in the theme's colour: the promotion's change of light. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 h-48 rounded-full blur-3xl opacity-40" style={{ background: `radial-gradient(closest-side, ${theme.accent}, transparent)` }} />

        <h3 id="promotion-title" className="relative text-xl font-black text-white uppercase tracking-tight mb-1">
          {t('promotion.title', 'Pawn Promotion')}
        </h3>
        <p id="promotion-hint" className="relative text-[11px] font-bold text-[#94A3B8] uppercase tracking-[0.18em] mb-6">
          {t('promotion.hint', 'Choose a piece · press Q, R, B or N')}
        </p>

        <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-3" role="group" aria-label={t('promotion.choices', 'Promotion choices')}>
          {PIECES.map((p, i) => {
            const isChosen = chosen === p.type;
            const name = t(`promotion.${p.type}`, p.name);
            return (
              <motion.button
                key={p.type}
                ref={el => { buttons.current[i] = el; }}
                type="button"
                data-piece={p.type}
                aria-label={t('promotion.choose', 'Promote to {{name}} ({{key}})', { name, key: p.key })}
                aria-keyshortcuts={p.key}
                tabIndex={focus === i ? 0 : -1}
                onFocus={() => setFocus(i)}
                onClick={() => choose(p.type)}
                disabled={!!chosen && !isChosen}
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={reduced ? undefined : { opacity: chosen && !isChosen ? 0.35 : 1, y: 0, scale: isChosen ? 1.06 : 1 }}
                transition={{ delay: reduced ? 0 : 0.05 * i, type: 'spring', stiffness: 380, damping: 24 }}
                className="group relative flex flex-col items-center justify-center p-4 min-h-[132px] rounded-2xl bg-[#0B0F19] border transition-colors cursor-pointer outline-none focus-visible:ring-2 disabled:cursor-default"
                style={{
                  borderColor: isChosen ? theme.accent : '#1F293D',
                  boxShadow: isChosen ? `0 0 24px -4px ${theme.accent}` : undefined,
                  ['--tw-ring-color' as string]: theme.accent,
                }}
              >
                <span aria-hidden className="absolute top-2 right-2.5 text-[10px] font-black text-white/35 group-hover:text-white/70">{p.key}</span>
                <span aria-hidden className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" style={{ background: `radial-gradient(circle at 50% 35%, ${theme.accent}22, transparent 70%)` }} />
                <div className="relative w-14 h-14 mb-2 transition-transform group-hover:scale-110 group-focus-visible:scale-110">
                  <ChessPiece type={p.type} color={color} theme={pieceTheme} />
                </div>
                <span className="relative text-[11px] font-black text-white/85 uppercase tracking-tight">{name}</span>
                <span className="relative mt-0.5 text-[9px] leading-tight text-[#94A3B8]">{t(`promotion.${p.type}Role`, p.role)}</span>
              </motion.button>
            );
          })}
        </div>
      </motion.div>
    </div>
  , document.body);
};
