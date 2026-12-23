import React from 'react';
import { Eye, Swords } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { OnlineMatchSession, PieceThemeId } from '../../types/chess';
import { MiniBoard } from '../MiniBoard';

interface LiveGamesListProps {
  matches: OnlineMatchSession[];
  pieceTheme: PieceThemeId;
  timeLabel: (tc: OnlineMatchSession['timeControl']) => string;
  onWatch: (matchId: string) => void;
  onPlay: () => void;
}

/** The games being played now, each with its current position and a way in as a spectator. */
export const LiveGamesList: React.FC<LiveGamesListProps> = ({ matches, pieceTheme, timeLabel, onWatch, onPlay }) => {
  const { t } = useTranslation();

  if (matches.length === 0) {
    return (
      <div className="glass-panel p-8 rounded-3xl border border-white/10 text-center space-y-3">
        <Eye className="w-10 h-10 text-[#F5C453]/40 mx-auto" aria-hidden />
        <h3 className="text-sm font-bold text-white">{t('lobby.noLiveTitle', 'No live games right now')}</h3>
        <p className="text-xs text-[#DFD0B0]/60 max-w-sm mx-auto">
          {t('lobby.noLiveText', 'Games appear here as soon as two players start one.')}
        </p>
        <button
          type="button"
          onClick={onPlay}
          className="px-4 py-2 rounded-xl bg-[#52673A] hover:bg-[#52673A]/90 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-md"
        >
          <Swords className="w-3.5 h-3.5 text-[#F5C453]" aria-hidden />
          <span>{t('lobby.quickMatch', 'Quick Match')}</span>
        </button>
      </div>
    );
  }

  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3" aria-label={t('lobby.watchLive', 'Watch Live')}>
      {matches.map(m => {
        const white = m.whitePlayer?.displayName || t('players.white', 'White');
        const black = m.blackPlayer?.displayName || t('players.black', 'Black');
        return (
          <li key={m.id} className="glass-panel p-4 rounded-2xl border border-white/10 flex items-center gap-3">
            <span className="w-24 shrink-0" dir="ltr">
              <MiniBoard fen={m.fen} theme={pieceTheme} flipped={false} />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              {/* As on a scoreboard: White first. */}
              {[{ name: white, elo: m.whitePlayer?.elo, dot: 'bg-white' }, { name: black, elo: m.blackPlayer?.elo, dot: 'bg-black' }].map((p, i) => (
                <div key={i} className="flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full border border-white/40 shrink-0 ${p.dot}`} aria-hidden />
                  <span className="text-xs font-bold text-white truncate">{p.name}</span>
                  <span className="text-xs font-mono text-[#DFD0B0]/70 shrink-0">{p.elo ?? 800}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#DFD0B0]/70 truncate">{m.timeControl ? timeLabel(m.timeControl) : ''}</span>
                <button
                  type="button"
                  onClick={() => onWatch(m.id)}
                  aria-label={t('lobby.watchGame', { white, black, defaultValue: 'Watch {{white}} against {{black}}' })}
                  className="px-3 py-1.5 rounded-xl bg-[#52673A] hover:bg-[#52673A]/90 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer border border-[#F5C453]/40 shadow-md shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden />
                  <span>{t('lobby.watch', 'Watch')}</span>
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
