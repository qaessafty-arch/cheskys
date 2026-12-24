import React, { useState, useEffect } from 'react';
import { useDialogRef } from '../system/useDialogRef';
import { motion } from 'motion/react';
import { AppSettings, AuthoredPuzzle } from '../types/chess';
import { ChevronRight, Database, HelpCircle, History, Palette, PenTool, Shield, Sliders, X } from 'lucide-react';
import { FeedbackModal } from './FeedbackModal';
import { useStaffActor } from '../admin/useStaffActor';
import { appBase, homeHref } from '../system/routes';
import { DatabaseView } from './DatabaseView';
import { LoggingView } from './LoggingView';
import { AuthoringView } from './AuthoringView';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { AnimationSettings } from '../fx/AnimationSettings';

export type SettingsTab = 'gameplay' | 'database' | 'logs' | 'authoring' | 'developer' | 'feedback';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  /** Opens the Themes room, where the look is chosen. */
  onOpenThemes: () => void;
  initialTab?: SettingsTab;
  onSelectPuzzleToSolve?: (puzzle: AuthoredPuzzle) => void;
  onOpenAnalysisWithFen?: (fen: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onOpenThemes,
  initialTab = 'gameplay',
  onSelectPuzzleToSolve,
  onOpenAnalysisWithFen
}) => {
  const dialogRef = useDialogRef(onClose);
  const { isDeveloper, isOwner, isAdmin, devModeUnlocked } = useAuth();
  const { t } = useTranslation();
  const canUseDatabase = isDeveloper || isAdmin;
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab === 'database' && !canUseDatabase ? 'gameplay' : initialTab);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const { role: staffRole } = useStaffActor();

  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const settingsTabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'gameplay', label: t('settingsModal.tabGameplay'), icon: <Sliders className="w-3.5 h-3.5" /> },
    // The raw Firestore explorer is a staff tool; players never see it.
    ...(canUseDatabase ? [{ id: 'database' as SettingsTab, label: t('settingsModal.tabDatabase'), icon: <Database className="w-3.5 h-3.5" /> }] : []),
    { id: 'logs', label: t('settingsModal.tabBattleLogs'), icon: <History className="w-3.5 h-3.5" /> },
    { id: 'authoring', label: t('settingsModal.tabCreatorStudio'), icon: <PenTool className="w-3.5 h-3.5" /> },
  ];

  return (
    <>
      <div ref={dialogRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md p-2 sm:p-4">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
          className={`relative glass-premium p-4 sm:p-6 w-full shadow-[0_40px_80px_-20px_rgba(0,0,0,0.9)] flex flex-col max-h-[94vh] !rounded-[2rem] border-white/10 ${
            activeTab === 'database' || activeTab === 'logs' || activeTab === 'authoring' 
              ? 'max-w-5xl' 
              : 'max-w-2xl'
          }`}
        >
          <div className="flex items-center justify-between pb-4 shrink-0">
            <h2 id="settings-title" className="text-xl font-bold text-[var(--ds-text)]">{t('settingsModal.title')}</h2>
            <button
              onClick={onClose}
              className="w-11 h-11 rounded-[var(--ds-radius-sm,8px)] text-[var(--ds-text-2)] hover:text-[var(--ds-text)] hover:bg-[var(--ds-fill)] transition-colors flex items-center justify-center cursor-pointer"
              aria-label={t('settingsModal.close')}
            >
              <X className="w-5 h-5" aria-hidden />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar">

            <button
              type="button"
              id="settings-open-themes"
              onClick={onOpenThemes}
              className="w-full mb-4 min-h-[56px] px-4 flex items-center gap-3 text-start rounded-[var(--ds-radius-sm,8px)] border border-[var(--ds-border-strong)] text-[var(--ds-text)] hover:bg-[var(--ds-fill)] transition-colors cursor-pointer"
            >
              <Palette className="w-5 h-5 shrink-0" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t('look.menu', 'Themes and boards')}</span>
                <span className="block text-[13px] text-[var(--ds-text-2)]">{t('look.menuHelp', 'Colours, boards, pieces and 3D rooms have their own page.')}</span>
              </span>
              <ChevronRight className="w-4 h-4 ms-auto shrink-0 rtl:rotate-180" aria-hidden />
            </button>

            <div className="mb-4 flex gap-1 overflow-x-auto no-scrollbar border-b border-[var(--ds-border-strong)]">
              {settingsTabs.map(tab => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-pressed={isActive}
                    className={`shrink-0 min-h-[44px] flex items-center gap-2 px-3 text-sm transition-colors cursor-pointer border-b-2 ${
                      isActive
                        ? 'border-[var(--ds-accent)] text-[var(--ds-text)] font-semibold'
                        : 'border-transparent text-[var(--ds-text-2)] hover:text-[var(--ds-text)] font-medium'
                    }`}
                  >
                    <span className="shrink-0" aria-hidden>{tab.icon}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* GAMEPLAY */}
            {activeTab === 'gameplay' && (
              <div className="space-y-3 animate-in fade-in duration-150">
                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                  <div>
                    <div className="text-xs font-semibold text-white/90">Sound Effects</div>
                    <div className="text-[11px] text-[#DFD0B0]/60">Audio for moves, captures, checks, and game over</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ sound: !settings.sound })}
                    type="button"
                    role="switch"
                    aria-checked={!!settings.sound}
                    aria-label="Sound Effects"
                    className={`w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer ${
                      settings.sound ? 'bg-[#52673A]' : 'bg-white/10'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${
                        settings.sound ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                  <div>
                    <div className="text-xs font-semibold text-white/90">Legal Move Highlights</div>
                    <div className="text-[11px] text-[#DFD0B0]/60">Show dots where the selected piece can move</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ showLegalMoves: !settings.showLegalMoves })}
                    type="button"
                    role="switch"
                    aria-checked={!!settings.showLegalMoves}
                    aria-label="Legal Move Highlights"
                    className={`w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer ${
                      settings.showLegalMoves ? 'bg-[#52673A]' : 'bg-white/10'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${
                        settings.showLegalMoves ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                  <div>
                    <div className="text-xs font-semibold text-white/90">Always Play White at Bottom</div>
                    <div className="text-[11px] text-[#DFD0B0]/60">Keep your pieces on the bottom regardless of assigned color</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ whiteBottom: !settings.whiteBottom })}
                    type="button"
                    role="switch"
                    aria-checked={!!settings.whiteBottom}
                    aria-label="Always Play White at Bottom"
                    className={`w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer ${
                      settings.whiteBottom ? 'bg-[#52673A]' : 'bg-white/10'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${
                        settings.whiteBottom ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                  <div>
                    <div className="text-xs font-semibold text-white/90">Premove</div>
                    <div className="text-[11px] text-[#DFD0B0]/60">Queue your next move while the opponent is thinking</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ premoveEnabled: settings.premoveEnabled === false })}
                    type="button"
                    role="switch"
                    aria-checked={settings.premoveEnabled !== false}
                    aria-label="Premove"
                    className={`w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer ${
                      settings.premoveEnabled !== false ? 'bg-[#52673A]' : 'bg-white/10'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${
                        settings.premoveEnabled !== false ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                  <div>
                    <div className="text-xs font-semibold text-white/90">Eval Bar</div>
                    <div className="text-[11px] text-[#DFD0B0]/60">Shows who is winning</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ showEvalBar: !settings.showEvalBar })}
                    type="button"
                    role="switch"
                    aria-checked={!!settings.showEvalBar}
                    aria-label="Eval Bar"
                    className={`w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer ${
                      settings.showEvalBar ? 'bg-[#52673A]' : 'bg-white/10'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${
                        settings.showEvalBar ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                  <div>
                    <div className="text-xs font-semibold text-white/90">Board Coordinates</div>
                    <div className="text-[11px] text-[#DFD0B0]/60">Show 1-8 and a-h notation on board borders</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ showCoordinates: !settings.showCoordinates })}
                    type="button"
                    role="switch"
                    aria-checked={!!settings.showCoordinates}
                    aria-label="Board Coordinates"
                    className={`w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer ${
                      settings.showCoordinates ? 'bg-[#52673A]' : 'bg-white/10'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${
                        settings.showCoordinates ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md">
                  <div>
                    <div className="text-xs font-semibold text-white/90">Highlight Last Move</div>
                    <div className="text-[11px] text-[#DFD0B0]/60">Highlights the squares of the last move</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ highlightLastMove: !settings.highlightLastMove })}
                    type="button"
                    role="switch"
                    aria-checked={!!settings.highlightLastMove}
                    aria-label="Highlight Last Move"
                    className={`w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer ${
                      settings.highlightLastMove ? 'bg-[#52673A]' : 'bg-white/10'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${
                        settings.highlightLastMove ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <AnimationSettings settings={settings} onUpdateSettings={onUpdateSettings} />
              </div>
            )}

            {/* DATABASE EXPLORER */}
            {activeTab === 'database' && canUseDatabase && (
              <div className="animate-in fade-in duration-150">
                <DatabaseView />
              </div>
            )}

            {/* BATTLE LOGS */}
            {activeTab === 'logs' && (
              <div className="animate-in fade-in duration-150">
                <LoggingView 
                  settings={settings}
                  onOpenAnalysisWithFen={onOpenAnalysisWithFen}
                />
              </div>
            )}

            {/* CREATOR STUDIO */}
            {activeTab === 'authoring' && (
              <div className="animate-in fade-in duration-150">
                <AuthoringView
                  settings={settings}
                  onSelectPuzzleToSolve={onSelectPuzzleToSolve}
                  onOpenAnalysisWithFen={onOpenAnalysisWithFen}
                />
              </div>
            )}
          </div>

          {/* Divided Footer Actions (Feedback, Developer Controls & Save) */}
          <div className="mt-4 pt-4 border-t border-[var(--ds-border-strong)] flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setIsFeedbackOpen(true)}
                className="min-h-[44px] flex items-center gap-2 text-sm font-medium text-[var(--ds-text-2)] hover:text-[var(--ds-text)] transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                {t('settingsModal.feedback')}
              </button>
              {(isDeveloper || !!staffRole) && (
                <a
                  href={`${homeHref(appBase())}developer/command-center`}
                  className="min-h-[44px] flex items-center gap-2 text-sm font-medium text-[var(--ds-text-2)] hover:text-[var(--ds-text)] transition-colors"
                >
                  <Shield className="w-4 h-4" />
                  Command Center
                </a>
              )}
            </div>

            <button
              onClick={onClose}
              className="w-full sm:w-auto min-h-[44px] px-8 rounded-[var(--ds-radius-sm,8px)] bg-[var(--ds-accent)] text-[var(--ds-on-accent)] font-semibold text-sm transition-opacity hover:opacity-90 cursor-pointer"
            >
              {t('settingsModal.done')}
            </button>
          </div>
        </motion.div>
      </div>

      {/* User Feedback Submission Modal */}
      <FeedbackModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
      />

    </>
  );
};
