import React, { useEffect, useRef, useState } from 'react';
import { EmojiText } from './EmojiText';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { EmoteContent } from './StickerPicker';
import { REACTIONS, reactionAllowed, reactionFor } from '../utils/reactions';

interface ReactionBarProps {
  onSend: (emoji: string) => void;
  disabled?: boolean;
}

/**
 * Six quick reactions. After sending, the bar rests for a moment (cooldown) and
 * a steady stream is capped, so reactions stay friendly and never flood a game.
 */
export const ReactionBar: React.FC<ReactionBarProps> = ({ onSend, disabled = false }) => {
  const { t } = useTranslation();
  const sentAt = useRef<number[]>([]);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (waitUntil <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(250, waitUntil - now));
    return () => clearTimeout(timer);
  }, [waitUntil, now]);

  const resting = waitUntil > now;

  const send = (emoji: string) => {
    const at = Date.now();
    const check = reactionAllowed(sentAt.current, at);
    if (!check.ok) {
      setWaitUntil(at + check.waitMs);
      setNow(at);
      return;
    }
    sentAt.current = [...sentAt.current.filter(time => at - time < 60_000), at];
    onSend(emoji);
    const next = reactionAllowed(sentAt.current, at + 1);
    setWaitUntil(at + Math.max(next.waitMs, 0));
    setNow(at);
  };

  return (
    <div role="group" aria-label={t('reactions.group', 'Reactions')} className="reaction-bar flex items-center justify-between gap-1 p-1 rounded-[12px] bg-[var(--ds-fill,rgba(255,255,255,0.05))]" data-ds-keep>
      {REACTIONS.map(r => {
        const label = t(`reactions.${r.key}`, r.label);
        return (
        <button
          key={r.emoji}
          type="button"
          onClick={() => send(r.emoji)}
          disabled={disabled || resting}
          title={label}
          aria-label={t('reactions.send', { label, defaultValue: 'Send reaction: {{label}}' })}
          className="flex-1 h-9 rounded-[9px] text-[20px] leading-none flex items-center justify-center transition-[background-color,transform,opacity] duration-150 hover:bg-[var(--ds-fill-hover,rgba(255,255,255,0.1))] active:scale-90 disabled:opacity-35 disabled:active:scale-100"
        >
          <EmojiText text={r.emoji} />
        </button>
        );
      })}
    </div>
  );
};

export interface ShownReaction {
  id: string;
  emoji: string;
}

/**
 * Reactions as small chips inside a player row. They appear next to the name,
 * rise a few pixels and fade, so they never cover the board.
 */
export const ReactionChips: React.FC<{ reactions: ShownReaction[]; align?: 'left' | 'right' }> = ({ reactions, align = 'right' }) => {
  const { t } = useTranslation();
  return (
  <div className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${align === 'right' ? 'right-28' : 'left-14'} z-20 flex flex-col items-end gap-1`} aria-live="polite">
    <AnimatePresence initial={false}>
      {reactions.slice(-3).map(r => {
        const reaction = reactionFor(r.emoji);
        const label = reaction ? t(`reactions.${reaction.key}`, reaction.label) : '';
        return (
        <motion.div
          key={r.id}
          initial={{ opacity: 0, y: 6, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[13px] font-medium whitespace-nowrap bg-[var(--ds-elevated,rgba(30,30,35,0.95))] text-[var(--ds-text,#fff)] shadow-[0_4px_14px_rgba(0,0,0,0.25)] border border-[var(--ds-border,rgba(255,255,255,0.08))]"
        >
          <span className="text-[16px] leading-none"><EmoteContent text={r.emoji} stickerClass="w-10 h-10" /></span>
          {label && <span>{label}</span>}
        </motion.div>
        );
      })}
    </AnimatePresence>
  </div>
  );
};
