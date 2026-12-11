import React, { useState, useEffect } from 'react';
import { useDialogRef } from '../system/useDialogRef';
import { motion } from 'motion/react';
import { AppSettings, BoardThemeId, PieceThemeId, AuthoredPuzzle } from '../types/chess';
import { ThemeCard } from './ThemeCard';
import { useThemeEntitlements } from '../themes/useThemeEntitlements';
import { themeIdAccess, canApply } from '../themes/entitlements';
import { themeItemFor, CURRENCY } from '../academy/economy';
import { UITheme } from '../types/theme';
import { 
  Volume2, 
  VolumeX, 
  Check, 
  X, 
  Palette, 
  Plus, 
  Trash2, 
  Edit3, 
  Sparkles, 
  Layers, 
  Sliders,
  Copy,
  ChevronRight,
  Crown,
  MessageSquare,
  Shield,
  Zap,
  Lock,
  Unlock,
  Database,
  History,
  PenTool,
  ExternalLink,
  HelpCircle,
  Eye,
  RotateCcw,
  Image as ImageIcon
} from 'lucide-react';
import { 
  PRESET_THEMES, 
  getSavedCustomThemes, 
  deleteCustomTheme, 
  getActiveThemeId, 
  saveCustomTheme,
  hexToRgba
} from '../utils/themePresets';
import { commitTheme } from '../themes/resolver';
import { CustomThemeModal } from './CustomThemeModal';
import { ThemeStudio } from './ThemeStudio';
import { FeedbackModal } from './FeedbackModal';
import { DeveloperSettingsModal } from './DeveloperSettingsModal';
import { appBase, homeHref } from '../system/routes';
import { DatabaseView } from './DatabaseView';
import { LoggingView } from './LoggingView';
import { AuthoringView } from './AuthoringView';
import { BackgroundSettings } from './Settings/BackgroundSettings';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { AnimationSettings } from '../fx/AnimationSettings';

export type SettingsTab = 'themes' | 'background' | 'board' | 'gameplay' | 'database' | 'logs' | 'authoring' | 'developer' | 'feedback';

/** Shown first. Every other preset stays available under "More styles". */
const RECOMMENDED_THEME_IDS: string[] = ['midnight-industrial', 'night-summit', 'obsidian-blue', 'midnight', 'daylight', 'high-contrast-dark'];

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  onThemeChange?: (theme: UITheme) => void;
  initialTab?: SettingsTab;
  onSelectPuzzleToSolve?: (puzzle: AuthoredPuzzle) => void;
  onOpenAnalysisWithFen?: (fen: string) => void;
}

const BOARD_THEMES: { id: BoardThemeId; name: string; lightBg: string; darkBg: string; desc: string }[] = [
  { id: 'obsidian-blue', name: 'Obsidian Blue', lightBg: '#C8D2DF', darkBg: '#43617F', desc: 'The Cheskys board: muted silver and deep steel' },
  { id: 'ivory', name: 'Classic Ivory', lightBg: '#F0E9DA', darkBg: '#B7977A', desc: 'Ivory and warm walnut' },
  { id: 'apple-midnight', name: 'Midnight', lightBg: '#8E97A8', darkBg: '#4E5768', desc: 'Blue-grey night tones' },
  { id: 'titanium', name: 'Titanium', lightBg: '#D9D6D0', darkBg: '#8F8B84', desc: 'Brushed natural titanium' },
  { id: 'natural-wood', name: 'Natural Wood', lightBg: '#EBD3AE', darkBg: '#B5835A', desc: 'Maple and oak' },
  { id: 'silver', name: 'Minimal Silver', lightBg: '#F2F3F5', darkBg: '#B9BFC9', desc: 'Quiet, cool and bright' },
  { id: 'aot', name: '⚔️ Iron Wall', lightBg: '#5d6f54', darkBg: '#1f232b', desc: 'Weathered dark stone & rampart green' },
  { id: 'kurdish', name: '☀️ Kurdish Inlay', lightBg: '#E2C595', darkBg: '#6B4129', desc: 'Maple and walnut with Kurdish knotwork and a gold border' },
  { id: 'peshmerga', name: '☀️ Peshmerga Tactical', lightBg: '#DFD0B0', darkBg: '#435433', desc: 'Sandstone Khaki & Military Olive' },
  { id: 'ukh', name: '🎓 UKH Chancellor', lightBg: '#E8EEF5', darkBg: '#1A3B5C', desc: 'Parchment White & Chancellor Navy' },
  { id: 'emerald', name: 'Emerald Tournament', lightBg: '#eeeed2', darkBg: '#769656', desc: 'Classic FIDE Green' },
  { id: 'wood', name: 'Warm Walnut', lightBg: '#e2c499', darkBg: '#9c6a38', desc: 'Handcrafted Hardwood' },
  { id: 'ocean', name: 'Ocean Breeze', lightBg: '#dee3e6', darkBg: '#678292', desc: 'Maritime Slate' },
  { id: 'midnight', name: 'Midnight Slate', lightBg: '#334155', darkBg: '#0f172a', desc: 'Deep Obsidian' },
  { id: 'marble', name: 'Royal Marble', lightBg: '#e8ebf0', darkBg: '#8ca2b0', desc: 'Polished Alabaster' },
  { id: 'brutalist', name: '🧱 Brutalist Block', lightBg: '#FFF1C1', darkBg: '#5B8CFF', desc: 'Flat cream and electric blue with black ink' },
  { id: 'custom', name: 'Theme Matched', lightBg: 'var(--board-light)', darkBg: 'var(--board-dark)', desc: 'Matches your app colors' }
];

const PIECE_THEMES: { id: PieceThemeId; name: string; tag: string; desc: string; icon: string }[] = [
  {
    id: 'kurdish',
    name: '☀️ Kurdish Figures',
    tag: 'KURDISTAN',
    desc: 'Carved figures: a turbaned king with sceptre, a queen in a coin headdress, a scholar, a horse rider, a stone tower and a spearman',
    icon: '☀️'
  },
  {
    id: 'pixel',
    name: '▦ Pixel Art',
    tag: 'RETRO',
    desc: 'Twelve-pixel pieces with hard edges: cream with an ink outline against navy with a gold one',
    icon: '▦'
  },
  {
    id: 'obsidian',
    name: '♞ Obsidian Blue',
    tag: 'CHESKYS',
    desc: 'The Cheskys set: chrome silver against polished obsidian, edged in ice blue',
    icon: '♞'
  },
  { 
    id: 'aot', 
    name: '⚔️ Iron Wall (Guards vs Giants)', 
    tag: 'DARK FANTASY',
    desc: 'White wall guards with blades, banners and scarves vs black stone giants',
    icon: '⚔️'
  },
  { 
    id: 'peshmerga', 
    name: '☀️ Peshmerga Royal (Kurdish)', 
    tag: 'SIGNATURE',
    desc: 'Custom vector silhouettes with Kurdish 21-ray sun, Khanjar crests, and gold/crimson trim',
    icon: '☀️'
  },
  { 
    id: 'ukh', 
    name: '🎓 UKH Chancellor Set', 
    tag: 'ACADEMIC',
    desc: 'University of Kurdistan Hewlêr chancellor regalia, academic gold torches & navy silhouettes',
    icon: '🎓'
  },
  { 
    id: 'crystal_neon', 
    name: '💎 Crystal Glass & Neon', 
    tag: 'GLOW',
    desc: 'See-through glowing neon pieces',
    icon: '💎'
  },
  { 
    id: 'fide_3d', 
    name: '👑 Classic FIDE Staunton 3D', 
    tag: 'OFFICIAL',
    desc: 'Official tournament 3D shaded piece set modeled after World Chess Championship pieces',
    icon: '👑'
  },
  { 
    id: 'classic', 
    name: 'Classic Staunton (Flat)', 
    tag: 'STANDARD',
    desc: 'Simple, clean tournament pieces',
    icon: '♟️'
  },
  { 
    id: 'vintage', 
    name: 'Vintage Carved Wood', 
    tag: 'WARM',
    desc: 'Antiqued amber and sepia tournament wooden finish',
    icon: '🪵'
  },
  { 
    id: 'neo', 
    name: 'Neo Azure Modern', 
    tag: 'CLEAN',
    desc: 'High-contrast modern pieces',
    icon: '⚡'
  }
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onThemeChange,
  initialTab = 'themes',
  onSelectPuzzleToSolve,
  onOpenAnalysisWithFen
}) => {
  const dialogRef = useDialogRef(onClose);
  const { isDeveloper, isOwner, isAdmin, devModeUnlocked } = useAuth();
  const themeEnt = useThemeEntitlements();
  const [themeLockNote, setThemeLockNote] = useState('');
  const { t } = useTranslation();
  const canUseDatabase = isDeveloper || isAdmin;
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab === 'database' && !canUseDatabase ? 'themes' : initialTab);
  const [showMoreThemes, setShowMoreThemes] = useState(false);
  const [customThemes, setCustomThemes] = useState<UITheme[]>([]);
  const [activeThemeId, setActiveTheme] = useState<string>('peshmerga');
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [editingTheme, setEditingTheme] = useState<UITheme | null>(null);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isDevSettingsOpen, setIsDevSettingsOpen] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCustomThemes(getSavedCustomThemes());
      setActiveTheme(getActiveThemeId());
      if (initialTab) {
        setActiveTab(initialTab);
      }
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleSelectTheme = (theme: UITheme) => {
    // A Pro theme you have not unlocked is not applied (your current theme stays as it is).
    if (!theme.isCustom && theme.id !== activeThemeId && !canApply(themeIdAccess(theme.id, id => !!themeItemFor(id), themeEnt))) {
      const item = themeItemFor(theme.id);
      setThemeLockNote(themeEnt.status === 'signed-out'
        ? `${theme.name} is a Pro theme. Sign in to buy it with ${CURRENCY}.`
        : `${theme.name} is a Pro theme: unlock it for ${item?.price} ${CURRENCY} in the Academy shop.`);
      return;
    }
    setThemeLockNote('');
    setActiveTheme(theme.id);
    onUpdateSettings(commitTheme(theme));
    if (onThemeChange) {
      onThemeChange(theme);
    }
  };

  const handleThemeCreated = (newTheme: UITheme) => {
    setCustomThemes(getSavedCustomThemes());
    handleSelectTheme(newTheme);
  };

  const handleDeleteCustom = (e: React.MouseEvent, themeId: string) => {
    e.stopPropagation();
    if (confirm('Delete this custom theme?')) {
      const updated = deleteCustomTheme(themeId);
      setCustomThemes(updated);
      if (activeThemeId === themeId) {
        handleSelectTheme(PRESET_THEMES[0]);
      }
    }
  };

  const handleDuplicateCustom = (e: React.MouseEvent, theme: UITheme) => {
    e.stopPropagation();
    const cloned: UITheme = {
      ...theme,
      id: `custom-${Date.now()}`,
      name: `${theme.name} (Copy)`,
      isCustom: true
    };
    const updated = saveCustomTheme(cloned);
    setCustomThemes(updated);
    handleSelectTheme(cloned);
  };

  const settingsTabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'themes', label: t('settingsModal.tabThemes'), icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'background', label: t('settingsModal.tabBackground'), icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { id: 'board', label: t('settingsModal.tabPieceBoard'), icon: <Layers className="w-3.5 h-3.5" /> },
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
          initial={{ scale: 0.94, opacity: 0, y: 15 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26, mass: 0.8 }}
          className={`relative glass-premium p-4 sm:p-6 w-full shadow-[0_40px_80px_-20px_rgba(0,0,0,0.9)] transition-all flex flex-col max-h-[94vh] !rounded-[2rem] border-white/10 ${
            activeTab === 'database' || activeTab === 'logs' || activeTab === 'authoring' 
              ? 'max-w-5xl' 
              : 'max-w-2xl'
          }`}
        >
          {/* Ambient Glow */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-[#FFD700]/5 rounded-full blur-3xl pointer-events-none" />

          {/* Header Ribbon */}
          <div className="flex items-center justify-between pb-6 border-b border-white/10 shrink-0 mb-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 glass-interactive !rounded-2xl text-[#FFD700] shadow-2xl flex items-center justify-center">
                <Sliders className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-black text-white tracking-tight uppercase">
                  {t('settingsModal.title')}
                </h2>
                <p className="text-[10px] font-black text-[#FFD700] uppercase tracking-[0.2em] opacity-60">
                  {t('settingsModal.subtitle')}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-10 h-10 glass-interactive !rounded-xl text-white/60 hover:text-white transition-all active:scale-95 flex items-center justify-center cursor-pointer shadow-xl"
              aria-label={t('settingsModal.close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar">

            {/* Tab Navigation: one consistent style for every tab, wraps instead of overflowing */}
            <div className="mb-5 p-1.5 rounded-2xl bg-white/[0.03] border border-white/5 flex overflow-x-auto no-scrollbar sm:grid sm:grid-cols-4 gap-1.5">
              {settingsTabs.map(tab => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-pressed={isActive}
                    className={`shrink-0 min-h-[44px] flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-[11px] uppercase tracking-wider font-black transition-all cursor-pointer text-center leading-tight ${
                      isActive
                        ? 'bg-[#FFD700] text-black shadow-lg shadow-[#FFD700]/20'
                        : 'text-white/60 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <span className="shrink-0">{tab.icon}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: UI THEMES */}
            {activeTab === 'themes' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <ThemeStudio onApply={patch => { if (patch.uiThemeId) setActiveTheme(patch.uiThemeId); onUpdateSettings(patch); }} />
                {/* Header with Custom Theme Creator trigger */}
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      {t('settingsModal.curatedThemes')}
                    </h3>
                    <p className="text-[11px] text-[#DFD0B0]/70">
                      {t('settingsModal.curatedThemesDesc')}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingTheme(null);
                      setIsCustomModalOpen(true);
                    }}
                    className="shrink-0 whitespace-nowrap flex items-center gap-1.5 py-1.5 px-3 rounded-xl bg-[#52673A] text-white text-xs font-bold shadow-md shadow-[#52673A]/30 border border-[#F5C453]/40 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#F5C453]" />
                    <span>{t('settingsModal.createCustom')}</span>
                  </button>
                </div>

                {/* Visual effects: how much decoration the interface adds */}
                <div className="rounded-2xl p-3" style={{ background: 'var(--ds-surface)', border: '1px solid var(--ds-border-strong)' }}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold m-0" style={{ color: 'var(--ds-text)' }}>{t('settingsModal.effects', 'Visual effects')}</h3>
                      <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--ds-text-2)' }}>
                        {t('settingsModal.effectsDesc', 'Background wash, blur, board watermarks and textures. Subtle keeps everything clear.')}
                      </p>
                    </div>
                    <div role="radiogroup" aria-label={t('settingsModal.effects', 'Visual effects')} className="inline-flex p-0.5 rounded-xl self-start sm:self-auto" style={{ background: 'var(--ds-fill)' }}>
                      {(['subtle', 'balanced', 'expressive'] as const).map(level => {
                        const on = (settings.fxIntensity ?? 'subtle') === level;
                        return (
                          <button
                            key={level}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => onUpdateSettings({ fxIntensity: level })}
                            className="min-h-[40px] px-3 rounded-[10px] text-xs font-medium cursor-pointer"
                            style={on ? { background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' } : { color: 'var(--ds-text-2)' }}
                          >
                            {t(`settingsModal.effects_${level}`, level.charAt(0).toUpperCase() + level.slice(1))}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Pre-made themes: recommended first; every other preset is one tap away */}
                {(() => {
                  const renderCard = (theme: (typeof PRESET_THEMES)[number]) => (
                    <ThemeCard
                      key={theme.id}
                      theme={theme}
                      selected={activeThemeId === theme.id}
                      onSelect={() => handleSelectTheme(theme)}
                      onCopy={() => { setEditingTheme(theme); setIsCustomModalOpen(true); }}
                      protectedLabel={theme.id === 'peshmerga' ? t('settingsModal.protectedOriginal') : undefined}
                      presetLabel={t('settingsModal.preset')}
                      copyLabel={t('settingsModal.copyCustomize')}
                      copyHint={t('settingsModal.copyCustomizeHint')}
                      selectedLabel={t('settingsModal.selected', 'Selected')}
                      lockedPrice={!canApply(themeIdAccess(theme.id, id => !!themeItemFor(id), themeEnt)) ? themeItemFor(theme.id)?.price : undefined}
                      currency={CURRENCY}
                    />
                  );
                  const recommended = PRESET_THEMES.filter(theme => RECOMMENDED_THEME_IDS.includes(theme.id));
                  const more = PRESET_THEMES.filter(theme => !RECOMMENDED_THEME_IDS.includes(theme.id));
                  const moreOpen = showMoreThemes || more.some(theme => theme.id === activeThemeId);
                  return (
                    <>
                      <div role="radiogroup" aria-label={t('settingsModal.curatedThemes')} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {recommended.map(renderCard)}
                      </div>
                      {themeLockNote && (
                        <p role="status" className="mt-3 text-sm rounded-xl px-3 py-2" style={{ background: 'var(--ds-fill)', color: 'var(--ds-text)' }} data-testid="theme-lock-note">
                          {themeLockNote} <a href="/academy" className="underline font-semibold">Open the shop</a>
                        </p>
                      )}
                      <div className="mt-3 space-y-3">
                        <button
                          type="button"
                          onClick={() => setShowMoreThemes(v => !v)}
                          aria-expanded={moreOpen}
                          className="w-full min-h-[44px] flex items-center justify-between px-4 rounded-xl border border-white/10 text-sm font-semibold text-white/80 hover:bg-white/5 transition-colors"
                        >
                          <span>{t('settingsModal.moreThemes', 'More styles')} ({more.length})</span>
                          <span aria-hidden>{moreOpen ? '−' : '+'}</span>
                        </button>
                        {moreOpen && (
                          <div role="radiogroup" aria-label={t('settingsModal.moreThemes', 'More styles')} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {more.map(renderCard)}
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}

                {/* User Custom Themes Section */}
                <div className="pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      My Custom Themes ({customThemes.length})
                    </h3>
                  </div>

                  {customThemes.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-white/[0.02] border border-dashed border-white/15 text-center">
                      <p className="text-xs text-[#DFD0B0]/60 mb-3">
                        Make your own theme with your own app and board colors.
                      </p>
                      <button
                        onClick={() => {
                          setEditingTheme(null);
                          setIsCustomModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white font-bold text-xs transition-all cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#F5C453]" />
                        <span>Create Theme</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {customThemes.map(theme => {
                        const isSelected = activeThemeId === theme.id;
                        const c = theme.colors;
                        return (
                          <div
                            key={theme.id}
                            onClick={() => handleSelectTheme(theme)}
                            className={`group relative p-3.5 rounded-2xl border transition-all cursor-pointer backdrop-blur-md overflow-hidden ${
                              isSelected
                                ? 'bg-[#52673A]/30 border-[#F5C453] shadow-lg shadow-[#F5C453]/20 ring-1 ring-[#F5C453]'
                                : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08] hover:border-white/20'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div className="flex items-center gap-2">
                                <div className="flex items-center -space-x-1.5">
                                  <span 
                                    className="w-4 h-4 rounded-full border border-black/40 shadow-sm"
                                    style={{ backgroundColor: c.primary }}
                                  />
                                  <span 
                                    className="w-4 h-4 rounded-full border border-black/40 shadow-sm"
                                    style={{ backgroundColor: c.secondary }}
                                  />
                                  <span 
                                    className="w-4 h-4 rounded-full border border-white/30 shadow-sm"
                                    style={{ backgroundColor: c.appBg }}
                                  />
                                </div>
                                <span className="text-xs font-bold text-white">
                                  {theme.name}
                                </span>
                              </div>

                              {isSelected && (
                                <div className="w-5 h-5 rounded-full bg-[#F5C453] flex items-center justify-center text-[#10140e] shadow-sm shrink-0">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-white/10">
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingTheme(theme);
                                    setIsCustomModalOpen(true);
                                  }}
                                  className="p-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.15] text-white/70 hover:text-white transition-colors cursor-pointer"
                                  title="Edit theme colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={(e) => handleDuplicateCustom(e, theme)}
                                  className="p-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.15] text-white/70 hover:text-white transition-colors cursor-pointer"
                                  title="Duplicate theme"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <button
                                onClick={(e) => handleDeleteCustom(e, theme.id)}
                                className="p-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 transition-colors cursor-pointer"
                                title="Delete custom theme"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: BACKGROUND & CONTRAST */}
            {activeTab === 'background' && (
              <div className="animate-in fade-in duration-150">
                <BackgroundSettings />
              </div>
            )}

            {/* TAB 2: BOARD & PIECES */}
            {activeTab === 'board' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                {/* Piece Theme Selection */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-white/90 uppercase tracking-wider block font-ui">
                      Piece Styles
                    </label>
                    <span className="text-[11px] text-[#F5C453] font-semibold">
                      Changes right away
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {PIECE_THEMES.map(theme => {
                      const isSelected = settings.pieceTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          onClick={() => onUpdateSettings({ pieceTheme: theme.id })}
                          className={`p-3.5 rounded-2xl border transition-all text-left backdrop-blur-md relative overflow-hidden cursor-pointer ${
                            isSelected
                              ? 'bg-[#52673A]/40 border-[#F5C453] text-white shadow-lg shadow-[#F5C453]/20 ring-1 ring-[#F5C453]'
                              : 'bg-white/[0.04] border-white/10 text-white/70 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <div className="flex items-center gap-2">
                              <span className="text-xl select-none">{theme.icon}</span>
                              <span className="text-xs font-black text-white">{theme.name}</span>
                            </div>
                            <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                              isSelected ? 'bg-[#F5C453] text-black' : 'bg-white/10 text-white/70'
                            }`}>
                              {theme.tag}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#DFD0B0]/70 leading-relaxed">
                            {theme.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Board Theme Selection */}
                <div>
                  <label className="text-xs font-bold text-white/90 uppercase tracking-wider block mb-2 font-ui">
                    Board Colors
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {BOARD_THEMES.map(theme => {
                      const isSelected = settings.boardTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          onClick={() => onUpdateSettings({ boardTheme: theme.id })}
                          className={`flex items-center gap-3 p-3 rounded-2xl border transition-all text-left backdrop-blur-md cursor-pointer ${
                            isSelected
                              ? 'bg-[#52673A]/40 border-[#F5C453] text-white shadow-sm'
                              : 'bg-white/[0.04] border-white/10 text-white/70 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-xl overflow-hidden border border-white/20 grid grid-cols-2 grid-rows-2 shrink-0">
                            <div style={{ backgroundColor: theme.lightBg }} />
                            <div style={{ backgroundColor: theme.darkBg }} />
                            <div style={{ backgroundColor: theme.darkBg }} />
                            <div style={{ backgroundColor: theme.lightBg }} />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-white">{theme.name}</div>
                            <div className="text-[11px] text-[#DFD0B0]/60">
                              {theme.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: GAMEPLAY HELPERS */}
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
                    onClick={() => onUpdateSettings({ premoveEnabled: !settings.premoveEnabled })}
                    type="button"
                    role="switch"
                    aria-checked={!!settings.premoveEnabled}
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

            {/* TAB 4: DATABASE EXPLORER */}
            {activeTab === 'database' && canUseDatabase && (
              <div className="animate-in fade-in duration-150">
                <DatabaseView />
              </div>
            )}

            {/* TAB 5: BATTLE LOGS */}
            {activeTab === 'logs' && (
              <div className="animate-in fade-in duration-150">
                <LoggingView 
                  settings={settings}
                  onOpenAnalysisWithFen={onOpenAnalysisWithFen}
                />
              </div>
            )}

            {/* TAB 6: CREATOR STUDIO */}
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
          <div className="mt-8 pt-6 border-t border-[#1F293D] flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setIsFeedbackOpen(true)}
                className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-[#94A3B8] hover:text-[#F59E0B] transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                {t('settingsModal.feedback')}
              </button>
              {(isDeveloper || isAdmin) && (
                <a
                  href={`${homeHref(appBase())}developer/command-center`}
                  className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-[#9cc0ff] hover:text-white transition-colors"
                >
                  <Shield className="w-4 h-4" />
                  Command Center
                </a>
              )}
            </div>

            <button
              onClick={onClose}
              className="w-full sm:w-auto px-8 py-3 rounded-2xl bg-[#FFD700] hover:brightness-110 text-black font-black text-[10px] uppercase tracking-widest transition-all shadow-[0_0_20px_rgba(255,215,0,0.3)] border border-[#FFD700] active:scale-95 cursor-pointer"
            >
              {t('settingsModal.done')}
            </button>
          </div>
        </motion.div>
      </div>

      {/* Custom Theme Builder Sub-Modal */}
      <CustomThemeModal
        isOpen={isCustomModalOpen}
        onClose={() => {
          setIsCustomModalOpen(false);
          setEditingTheme(null);
        }}
        onThemeCreated={handleThemeCreated}
        initialTheme={editingTheme}
      />

      {/* User Feedback Submission Modal */}
      <FeedbackModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
      />

      {/* Developer Command Center Modal [Dev Set] */}
      <DeveloperSettingsModal
        isOpen={isDevSettingsOpen}
        onClose={() => setIsDevSettingsOpen(false)}
      />
    </>
  );
};
