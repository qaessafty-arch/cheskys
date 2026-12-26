import React from 'react';
import { motion } from 'motion/react';
import { RotateCw, Undo2, Redo2, Flag, Volume2, VolumeX, Sparkles, PlusCircle, Compass, Keyboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { GlassButton } from './GlassButton';

interface GameControlsProps {
  onNewGame: () => void;
  onFlipBoard: () => void;
  onUndo: () => void;
  onRedo?: () => void;
  onResign: () => void;
  onHint: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  canUndo: boolean;
  canRedo?: boolean;
  isAiMode: boolean;
  onOpenAnalysis?: () => void;
  onOpenShortcuts?: () => void;
}

export const GameControls: React.FC<GameControlsProps> = ({
  onNewGame,
  onFlipBoard,
  onUndo,
  onRedo,
  onResign,
  onHint,
  soundEnabled,
  onToggleSound,
  canUndo,
  canRedo = false,
  isAiMode,
  onOpenAnalysis,
  onOpenShortcuts
}) => {
  const { t } = useTranslation();

  const containerVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        staggerChildren: 0.05,
        delayChildren: 0.2
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, scale: 0.8, y: 10 },
    visible: { opacity: 1, scale: 1, y: 0 }
  };

  return (
    <motion.div 
      initial="hidden"
      animate="visible"
      variants={containerVariants}
      className="game-controls grid grid-cols-4 short-land:grid-cols-2 gap-1.5 sm:gap-2 p-2 sm:p-3 bg-[var(--glass-panel)] backdrop-blur-xl rounded-[2rem] border border-[var(--glass-border)] shadow-sm"
    >
      <motion.div variants={itemVariants} className="h-full">
        <GlassButton
          id="btn-new-game"
          onClick={onNewGame}
          variant="primary"
          className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
          ariaLabel="Start a new chess match"
          title="New Game (Hotkey: N)"
        >
          <PlusCircle className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-tighter truncate">{t('controls.new', 'New')}</span>
        </GlassButton>
      </motion.div>

      <motion.div variants={itemVariants} className="h-full">
        <GlassButton
          id="btn-flip-board"
          onClick={onFlipBoard}
          variant="default"
          className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
          ariaLabel="Flip board orientation"
          title="Flip Board Orientation (Hotkey: F)"
        >
          <RotateCw className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-tighter truncate">{t('controls.flip', 'Flip')}</span>
        </GlassButton>
      </motion.div>

      <motion.div variants={itemVariants} className="h-full">
        <GlassButton
          id="btn-undo-move"
          onClick={onUndo}
          disabled={!canUndo}
          variant="default"
          className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
          ariaLabel="Take back last move"
          title="Undo Move (Hotkey: U or Ctrl+Z)"
        >
          <Undo2 className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-tighter truncate">{t('controls.undo', 'Undo')}</span>
        </GlassButton>
      </motion.div>

      <motion.div variants={itemVariants} className="h-full">
        <GlassButton
          id="btn-redo-move"
          onClick={onRedo}
          disabled={!canRedo}
          variant="default"
          className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
          ariaLabel="Redo move"
          title="Redo Move (Hotkey: Y or Ctrl+Y)"
        >
          <Redo2 className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-tighter truncate">{t('controls.redo', 'Redo')}</span>
        </GlassButton>
      </motion.div>

      <motion.div variants={itemVariants} className="h-full">
        <GlassButton
          id="btn-get-hint"
          onClick={onHint}
          variant="secondary"
          className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
          ariaLabel="Get a hint"
          title="Hint (Hotkey: H)"
        >
          <Sparkles className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-tighter truncate">{t('controls.hint', 'Hint')}</span>
        </GlassButton>
      </motion.div>

      <motion.div variants={itemVariants} className="h-full">
        <GlassButton
          id="btn-toggle-sound"
          onClick={onToggleSound}
          variant={soundEnabled ? "secondary" : "default"}
          className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
          ariaLabel={soundEnabled ? 'Mute audio' : 'Enable audio'}
          title="Toggle Sound (Hotkey: S or M)"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 opacity-40" />}
          <span className="text-[10px] font-black uppercase tracking-tighter truncate">{soundEnabled ? t('controls.soundOn', 'Sound') : t('controls.soundOff', 'Muted')}</span>
        </GlassButton>
      </motion.div>

      <motion.div variants={itemVariants} className="h-full">
        <GlassButton
          id="btn-resign-game"
          onClick={onResign}
          variant="red"
          className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
          ariaLabel="Resign current match"
          title="Resign Match (Hotkey: Shift + R)"
        >
          <Flag className="w-4 h-4" />
          <span className="text-[10px] font-black uppercase tracking-tighter truncate">{t('game.resign', 'Resign')}</span>
        </GlassButton>
      </motion.div>

      {/* No use without a keyboard, so touch screens leave it out */}
      {onOpenShortcuts && (
        <motion.div variants={itemVariants} className="h-full [@media(hover:none)_and_(pointer:coarse)]:hidden">
          <GlassButton
            id="btn-shortcuts-dialog"
            onClick={onOpenShortcuts}
            variant="default"
            className="flex-col w-full h-full !rounded-2xl !px-1 !py-2.5"
            ariaLabel="View keyboard shortcuts guide"
            title="Keyboard Shortcuts (Hotkey: ?)"
          >
            <Keyboard className="w-4 h-4" />
            <span className="text-[10px] font-black uppercase tracking-tighter truncate">{t('controls.keys', 'Keys')}</span>
          </GlassButton>
        </motion.div>
      )}
    </motion.div>
  );
};
