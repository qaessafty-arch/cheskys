import React, { useEffect, useRef, useState } from 'react';
import { EmojiText } from './EmojiText';
import { useTranslation } from 'react-i18next';
import { useStickerUrls } from '../hooks/useStickerUrls';
import { reactionAllowed, stickerStatus } from '../utils/reactions';

/** The stickers staff added in the Command Center (Content), with the same limits as reactions. */
export const StickerTray: React.FC<{ urls: string[]; onSelect: (url: string) => void }> = ({ urls, onSelect }) => {
  const { t } = useTranslation();
  const sentAt = useRef<number[]>([]);
  const [resting, setResting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const send = (url: string) => {
    const now = Date.now();
    if (!reactionAllowed(sentAt.current, now).ok) return;
    sentAt.current = [...sentAt.current.filter(at => now - at < 60_000), now];
    onSelect(url);
    setResting(true);
    timer.current = setTimeout(() => setResting(false), reactionAllowed(sentAt.current, now + 1).waitMs);
  };

  return (
    <div role="group" aria-label={t('stickers.group', 'Stickers')} className="grid grid-cols-4 gap-2 max-h-40 overflow-y-auto custom-scrollbar">
      {urls.map((url, i) => (
        <button
          key={url}
          type="button"
          onClick={() => send(url)}
          disabled={resting}
          aria-label={t('stickers.send', { number: i + 1, defaultValue: 'Send sticker {{number}}' })}
          className="h-16 p-1.5 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-[var(--secondary-accent)]/20 transition-all active:scale-90 disabled:opacity-35"
        >
          <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-w-full max-h-full object-contain" />
        </button>
      ))}
    </div>
  );
};

const Sticker: React.FC<{ url: string; className: string }> = ({ url, className }) => {
  const { t } = useTranslation();
  const { urls } = useStickerUrls();
  const [broken, setBroken] = useState(false);
  const label = t('stickers.label', 'Sticker');
  // Removed by staff, never on the list, or the picture is gone: say so instead of showing an address.
  if (broken || stickerStatus(url, urls) !== 'approved') return <span className="italic opacity-80">{label}</span>;
  return <img src={url} alt={label} referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`${className} object-contain`} />;
};

/** An emote as it should be read: a sticker picture, or the emoji itself. */
export const EmoteContent: React.FC<{ text: string; stickerClass: string; artClass?: string }> = ({ text, stickerClass, artClass }) =>
  stickerStatus(text, []) === null ? <span className={artClass}><EmojiText text={text} /></span> : <Sticker url={text} className={stickerClass} />;
