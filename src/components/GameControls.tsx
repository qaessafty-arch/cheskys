import React from 'react';
import { RotateCw, Undo2, Redo2, Flag, Volume2, VolumeX, Lightbulb, PlusCircle, Keyboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MatchBar, type MatchAction } from './match/MatchBar';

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

  const main: MatchAction[] = [
    { id: 'btn-resign-game', label: t('game.resign', 'Resign'), icon: Flag, onClick: onResign, tone: 'danger', ariaLabel: 'Resign current match', title: 'Resign Match (Hotkey: Shift + R)' },
    { id: 'btn-undo-move', label: t('controls.undo', 'Undo'), icon: Undo2, onClick: onUndo, disabled: !canUndo, ariaLabel: 'Take back last move', title: 'Undo Move (Hotkey: U or Ctrl+Z)' },
    { id: 'btn-get-hint', label: t('controls.hint', 'Hint'), icon: Lightbulb, onClick: onHint, ariaLabel: 'Get a hint', title: 'Hint (Hotkey: H)' },
    { id: 'btn-new-game', label: t('controls.new', 'New'), icon: PlusCircle, onClick: onNewGame, ariaLabel: 'Start a new chess match', title: 'New Game (Hotkey: N)' },
  ];
  const more: MatchAction[] = [
    { id: 'btn-flip-board', label: t('controls.flip', 'Flip'), icon: RotateCw, onClick: onFlipBoard, title: 'Flip Board Orientation (Hotkey: F)' },
    { id: 'btn-redo-move', label: t('controls.redo', 'Redo'), icon: Redo2, onClick: onRedo, disabled: !canRedo, title: 'Redo Move (Hotkey: Y or Ctrl+Y)' },
    { id: 'btn-toggle-sound', label: soundEnabled ? t('controls.soundOn', 'Sound') : t('controls.soundOff', 'Muted'), icon: soundEnabled ? Volume2 : VolumeX, onClick: onToggleSound, title: 'Toggle Sound (Hotkey: S or M)' },
    ...(onOpenShortcuts ? [{ id: 'btn-shortcuts-dialog', label: t('controls.keys', 'Keys'), icon: Keyboard, onClick: onOpenShortcuts, title: 'Keyboard Shortcuts (Hotkey: ?)', keyboardOnly: true }] : []),
  ];

  return <MatchBar main={main} more={more} />;
};
