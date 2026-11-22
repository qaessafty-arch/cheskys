import React from 'react';
import { MessageSquare } from 'lucide-react';

interface ModernSpectatorWidgetProps {
  playerName: string;
  /** Number of people watching; shown only when it is really known. */
  spectatorCount?: number;
  onOpenSpectatorChat?: () => void;
}

/**
 * Live-game strip above the board: a live indicator, the spectator count when
 * the match reports one, and a shortcut to the game chat.
 */
export const ModernSpectatorWidget: React.FC<ModernSpectatorWidgetProps> = ({
  spectatorCount,
  onOpenSpectatorChat
}) => (
  <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/10 flex-wrap gap-2.5">
    <div className="flex items-center gap-2">
      <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
      <span className="text-[12px] font-semibold text-white/80">Live game</span>
      {typeof spectatorCount === 'number' && spectatorCount > 0 && (
        <span className="text-[12px] text-white/50 tabular-nums">· {spectatorCount} watching</span>
      )}
    </div>

    {onOpenSpectatorChat && (
      <button
        type="button"
        onClick={onOpenSpectatorChat}
        className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white border border-white/10 text-[12px] font-medium flex items-center gap-1.5 transition-colors"
      >
        <MessageSquare className="w-3.5 h-3.5" />
        <span>Chat</span>
      </button>
    )}
  </div>
);
