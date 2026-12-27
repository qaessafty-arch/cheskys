import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useDialogRef } from '../../system/useDialogRef';
import { motion, AnimatePresence } from 'motion/react';
import { Flag, Handshake, RotateCcw, Gavel, Box, RotateCw, X, AlertTriangle, Command, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MatchBar } from '../match/MatchBar';

interface ModernFloatingControlsProps {
  onResign: () => void;
  /** The resign question. The screen owns it, so every Resign button there opens this one window. */
  resignOpen: boolean;
  onResignOpenChange: (open: boolean) => void;
  onOfferDraw: () => void;
  onRequestTakeback?: () => void;
  onClaimDraw?: () => void;
  canClaimDraw?: boolean;
  is3dPerspective: boolean;
  onToggle3dPerspective: () => void;
  onFlipBoard: () => void;
  disabled?: boolean;
}

export const ModernFloatingControls: React.FC<ModernFloatingControlsProps> = ({
  onResign,
  resignOpen,
  onResignOpenChange,
  onOfferDraw,
  onRequestTakeback,
  onClaimDraw,
  canClaimDraw = false,
  is3dPerspective,
  onToggle3dPerspective,
  onFlipBoard,
  disabled = false
}) => {
  const { t } = useTranslation();
  const resignDialogRef = useDialogRef(() => onResignOpenChange(false));
  const shortcutsDialogRef = useDialogRef(() => setShowShortcuts(false));
  const [drawOffered, setDrawOffered] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if typing in an input or textarea
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;

      if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey) {
        handleDrawClick();
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        if (!disabled) onResignOpenChange(true);
      } else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) {
        onFlipBoard();
      } else if (e.key === '3') {
        onToggle3dPerspective();
      } else if (e.key === '?') {
        setShowShortcuts(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onFlipBoard, onToggle3dPerspective, onResignOpenChange, disabled]);

  const handleDrawClick = () => {
    setDrawOffered(true);
    setTimeout(() => setDrawOffered(false), 2500);
    onOfferDraw();
  };

  return (
    <>
      <MatchBar
        main={[
          { id: 'btn-online-resign', label: t('game.resign', 'Resign'), icon: Flag, onClick: () => onResignOpenChange(true), disabled, tone: 'danger', title: 'Resign Match (Shortcut: R)' },
          canClaimDraw
            ? { id: 'btn-claim-draw', label: t('controls.claimDraw', 'Claim draw'), icon: Gavel, onClick: onClaimDraw, tone: 'success', title: 'Claim Draw (Threefold Repetition / 50-Move Rule)' }
            : { id: 'btn-offer-draw', label: drawOffered ? t('controls.drawOffered', 'Offered') : t('controls.draw', 'Draw'), icon: drawOffered ? Check : Handshake, onClick: handleDrawClick, disabled, title: 'Offer Draw (Shortcut: D)' },
          { id: 'btn-online-flip', label: t('controls.flip', 'Flip'), icon: RotateCw, onClick: onFlipBoard, title: 'Flip Board Orientation (Shortcut: F)' },
        ]}
        more={[
          ...(onRequestTakeback ? [{ id: 'btn-takeback', label: t('controls.undo', 'Undo'), icon: RotateCcw, onClick: onRequestTakeback, disabled }] : []),
          { id: 'btn-online-tilt', label: t('controls.tilt', 'Tilt board'), icon: Box, onClick: onToggle3dPerspective, pressed: is3dPerspective, title: 'Toggle 3D Board Tilt (Shortcut: 3)' },
          { id: 'btn-online-keys', label: t('controls.keys', 'Keys'), icon: Command, onClick: () => setShowShortcuts(true), title: 'Keyboard Shortcuts (?)', keyboardOnly: true },
        ]}
      />

      {/* Resign Warning Modal */}
      {createPortal(<AnimatePresence>
        {resignOpen && (
          <div ref={resignDialogRef} className="fixed inset-0 z-[300] bg-ui-overlay backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm rounded-3xl bg-ui-panel border border-ui-danger-line p-6 shadow-2xl text-center space-y-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-ui-danger-soft border border-ui-danger-line flex items-center justify-center text-ui-danger-text mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h3 className="text-lg font-black text-ui-text">Resign Match?</h3>
                <p className="text-xs text-ui-text-2">
                  Are you sure you want to forfeit? This will count as a loss and deduct rating points.
                </p>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={() => onResignOpenChange(false)}
                  className="flex-1 py-2.5 rounded-xl bg-ui-fill-2 hover:bg-ui-fill-3 text-ui-text text-xs font-bold transition-all"
                >
                  Continue Match
                </button>
                <button
                  onClick={() => {
                    onResignOpenChange(false);
                    onResign();
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-ui-danger hover:brightness-110 text-ui-text text-xs font-black transition-all"
                >
                  Yes, Resign
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}

      {/* Keyboard Shortcuts Dialog */}
      {createPortal(<AnimatePresence>
        {showShortcuts && (
          <div ref={shortcutsDialogRef} className="fixed inset-0 z-[300] bg-ui-overlay backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowShortcuts(false)}>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-xs rounded-3xl bg-ui-panel border border-ui-line p-5 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between border-b border-ui-line pb-2">
                <span className="text-xs font-black text-ui-text flex items-center gap-1.5">
                  <Command className="w-4 h-4 text-ui-warning-text" />
                  <span>Keyboard Shortcuts</span>
                </span>
                <button onClick={() => setShowShortcuts(false)} className="text-ui-text-2 hover:text-ui-text">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between py-1 border-b border-ui-line">
                  <span className="text-ui-text-2">Flip Board</span>
                  <kbd className="px-2 py-0.5 rounded bg-ui-fill-2 text-ui-text font-bold">F</kbd>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-ui-line">
                  <span className="text-ui-text-2">3D Board Tilt</span>
                  <kbd className="px-2 py-0.5 rounded bg-ui-fill-2 text-ui-text font-bold">3</kbd>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-ui-line">
                  <span className="text-ui-text-2">Offer Draw</span>
                  <kbd className="px-2 py-0.5 rounded bg-ui-fill-2 text-ui-text font-bold">D</kbd>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-ui-text-2">Resign Match</span>
                  <kbd className="px-2 py-0.5 rounded bg-ui-fill-2 text-ui-text font-bold">R</kbd>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}
    </>
  );
};
