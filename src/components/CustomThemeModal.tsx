import React, { useState, useEffect } from 'react';
import { useDialogRef } from '../system/useDialogRef';
import { 
  X, 
  Sparkles, 
  Check, 
  Save, 
  RotateCcw, 
  Eye, 
  Download, 
  Upload,
  Palette,
  Layers,
  Wand2,
  ShieldCheck,
  AlertTriangle
} from 'lucide-react';
import { UITheme } from '../types/theme';
import { 
  generateThemePalette, 
  saveCustomTheme, 
  generateRandomHarmoniousPalette, 
  hexToRgba,
  isProtectedTheme,
  PRESET_THEMES
} from '../utils/themePresets';
import { previewTheme } from '../themes/resolver';
import { ChessPiece } from './ChessPiece';
import { ThemePreview } from './ThemePreview';
import { deriveTokens } from '../utils/themeTokens';
import { useTranslation } from 'react-i18next';
import { copyText } from '../utils/clipboard';

interface CustomThemeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onThemeCreated: (newTheme: UITheme) => void;
  initialTheme?: UITheme | null;
}

const QUICK_ACCENT_COLORS = [
  '#52673A', // Kurdish Tactical Olive
  '#F5C453', // Kurdish Sun Gold
  '#8C2425', // Jamadani Crimson Red
  '#DFD0B0', // Sandstone Khaki
  '#53ABFF', // Obsidian Blue (brand)
  '#3b82f6', // Electric Blue
  '#10b981', // Emerald
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#f97316', // Orange
];

const QUICK_BG_COLORS = [
  '#080D17', // Obsidian Night (brand)
  '#10140e', // Peshmerga Mountain Night
  '#161c12', // Zagros Olive Dark
  '#0a0a0c', // Obsidian Deep
  '#06140e', // Forest Dark
  '#110f0c', // Warm Charcoal
  '#07121b', // Glacial Navy
  '#09090b', // Pure Slate
];

const BOARD_PRESETS = [
  { name: 'Obsidian Steel', light: '#C8D2DF', dark: '#43617F', border: '#26354A' },
  { name: 'Peshmerga Tactical', light: '#DFD0B0', dark: '#435433', border: '#8C2425' },
  { name: 'Tournament Green', light: '#eeeed2', dark: '#769656', border: '#4a6333' },
  { name: 'Warm Wood', light: '#fef3c7', dark: '#b45309', border: '#78350f' },
  { name: 'Glacier Blue', light: '#e0f2fe', dark: '#0369a1', border: '#075985' },
  { name: 'Titanium', light: '#D9D6D0', dark: '#8F8B84', border: '#4b4e53' },
  { name: 'Crimson Wine', light: '#ffe4e6', dark: '#be123c', border: '#881337' },
];

// A new theme starts from the brand theme, which passes every readability check
const BRAND = PRESET_THEMES.find(t => t.id === 'obsidian-blue')!.colors;
const DEFAULTS = {
  // The brand blue, one step lighter: the editor builds its own card colours, and on
  // those #4EA8FF reads 4.45:1, just under AA; #53ABFF reads 4.6:1
  primary: '#53ABFF',
  secondary: '#53ABFF',
  appBg: BRAND.appBg,
  boardLight: BRAND.boardLight || '#C8D2DF',
  boardDark: BRAND.boardDark || '#43617F',
  boardBorder: BRAND.boardBorder || '#26354A',
};

/** Dark or light tick, whichever reads on the swatch */
const tickColor = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? '#0b0b0b' : '#ffffff';
};

const Swatches: React.FC<{ colors: string[]; value: string; onPick: (c: string) => void; label: string }> = ({ colors, value, onPick, label }) => (
  <div role="group" aria-label={label} data-compact className="flex items-center gap-2 flex-wrap pt-1.5">
    {colors.map(c => {
      const on = value.toLowerCase() === c.toLowerCase();
      return (
        <button
          key={c}
          type="button"
          onClick={() => onPick(c)}
          aria-pressed={on}
          aria-label={`${label}: ${c}`}
          title={c}
          className="w-8 h-8 rounded-full border border-white/25 flex items-center justify-center transition-shadow hover:brightness-110"
          style={{ backgroundColor: c, boxShadow: on ? '0 0 0 2px #0b1220, 0 0 0 4px #ffffff' : undefined }}
        >
          {on && <Check className="w-4 h-4" style={{ color: tickColor(c) }} aria-hidden />}
        </button>
      );
    })}
  </div>
);

export const CustomThemeModal: React.FC<CustomThemeModalProps> = ({
  isOpen,
  onClose,
  onThemeCreated,
  initialTheme
}) => {
  const dialogRef = useDialogRef(onClose);
  const { t } = useTranslation();
  const [themeName, setThemeName] = useState('My Custom Theme');
  const [primaryColor, setPrimaryColor] = useState(DEFAULTS.primary);
  const [secondaryColor, setSecondaryColor] = useState(DEFAULTS.secondary);
  const [bgColor, setBgColor] = useState(DEFAULTS.appBg);
  const [boardLight, setBoardLight] = useState(DEFAULTS.boardLight);
  const [boardDark, setBoardDark] = useState(DEFAULTS.boardDark);
  const [boardBorder, setBoardBorder] = useState(DEFAULTS.boardBorder);
  const [importError, setImportError] = useState('');
  const [importExportJson, setImportExportJson] = useState('');
  const [showJsonMode, setShowJsonMode] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  const isPresetCloned = initialTheme && isProtectedTheme(initialTheme.id);

  useEffect(() => {
    if (initialTheme) {
      if (isProtectedTheme(initialTheme.id)) {
        // When copying the default or preset theme, start with an editable copy name
        const cleanBaseName = initialTheme.name.replace(/^[^\w\s]*\s*/, '').replace(/\s*\([^)]*\)/g, '');
        setThemeName(`${cleanBaseName} (Custom Copy)`);
      } else {
        setThemeName(initialTheme.name || 'My Custom Theme');
      }
      setPrimaryColor(initialTheme.colors.primary || DEFAULTS.primary);
      setSecondaryColor(initialTheme.colors.secondary || DEFAULTS.secondary);
      setBgColor(initialTheme.colors.appBg || DEFAULTS.appBg);
      setBoardLight(initialTheme.colors.boardLight || DEFAULTS.boardLight);
      setBoardDark(initialTheme.colors.boardDark || DEFAULTS.boardDark);
      setBoardBorder(initialTheme.colors.boardBorder || DEFAULTS.boardBorder);
    } else {
      setThemeName('My Custom Theme');
      setPrimaryColor(DEFAULTS.primary);
      setSecondaryColor(DEFAULTS.secondary);
      setBgColor(DEFAULTS.appBg);
      setBoardLight(DEFAULTS.boardLight);
      setBoardDark(DEFAULTS.boardDark);
      setBoardBorder(DEFAULTS.boardBorder);
    }
    setShowJsonMode(false);
    setImportError('');
  }, [initialTheme, isOpen]);

  // The theme these colours make, and what the engine says about it (readability panel and preview)
  const draftTheme = React.useMemo(
    () => generateThemePalette(themeName || 'Custom Theme', primaryColor, secondaryColor, bgColor, boardLight, boardDark, boardBorder),
    [themeName, primaryColor, secondaryColor, bgColor, boardLight, boardDark, boardBorder]
  );
  const previewTokens = React.useMemo(() => deriveTokens(draftTheme), [draftTheme]);
  // Essential combinations block saving; the accent used as text is adjusted openly, never silently
  const ESSENTIAL = ['text-bg', 'text-surface', 'text2-surface', 'accent-label'];
  const shownChecks = previewTokens.rawChecks.filter(c => c.id !== 'accent-graphic' || !c.pass);
  const blocked = previewTokens.rawChecks.some(c => ESSENTIAL.includes(c.id) && !c.pass);
  const allPass = previewTokens.rawChecks.every(c => c.pass);
  // Only a moved accent is offered as a suggestion; the rest of the engine's checks are shown as they are
  const adjusted = previewTokens.adjustments.some(a => a.token === '--ds-accent' || a.token === '--ds-accent-2');
  const useSuggested = () => {
    if (previewTokens.vars['--ds-accent']) setPrimaryColor(previewTokens.vars['--ds-accent']);
    if (previewTokens.vars['--ds-accent-2']) setSecondaryColor(previewTokens.vars['--ds-accent-2']);
  };
  const restoreDefaults = () => {
    setPrimaryColor(DEFAULTS.primary);
    setSecondaryColor(DEFAULTS.secondary);
    setBgColor(DEFAULTS.appBg);
  };

  if (!isOpen) return null;

  const handleRandomize = () => {
    const pal = generateRandomHarmoniousPalette();
    setThemeName(pal.name);
    setPrimaryColor(pal.primary);
    setSecondaryColor(pal.secondary);
    setBgColor(pal.bg);
    setBoardLight(pal.boardLight);
    setBoardDark(pal.boardDark);
    setBoardBorder(pal.boardBorder);
  };

  const handleSaveAndApply = () => {
    if (blocked) return;
    const newTheme = generateThemePalette(
      themeName.trim() || 'Custom Theme',
      primaryColor,
      secondaryColor,
      bgColor,
      boardLight,
      boardDark,
      boardBorder
    );

    // Only reuse ID if it's already an existing custom theme (NOT a protected preset)
    if (initialTheme?.id && initialTheme.isCustom && !isProtectedTheme(initialTheme.id)) {
      newTheme.id = initialTheme.id;
    }

    saveCustomTheme(newTheme);
    previewTheme(newTheme); // the caller commits it through the theme resolver
    onThemeCreated(newTheme);
    onClose();
  };

  const handleExportJson = () => {
    const themeObj = generateThemePalette(
      themeName.trim() || 'Custom Theme',
      primaryColor,
      secondaryColor,
      bgColor,
      boardLight,
      boardDark,
      boardBorder
    );
    const json = JSON.stringify(themeObj, null, 2);
    setImportExportJson(json);
    setImportError('');
    setShowJsonMode(true);
    void copyText(json).then(ok => {
      if (!ok) return;
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    });
  };

  const handleImportJson = () => {
    const isHex = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim());
    try {
      const parsed = JSON.parse(importExportJson);
      if (parsed && parsed.colors && Object.values(parsed.colors).some(isHex)) {
        setImportError('');
        setThemeName(parsed.name || 'Imported Theme');
        if (parsed.colors.primary) setPrimaryColor(parsed.colors.primary);
        if (parsed.colors.secondary) setSecondaryColor(parsed.colors.secondary);
        if (parsed.colors.appBg) setBgColor(parsed.colors.appBg);
        if (parsed.colors.boardLight) setBoardLight(parsed.colors.boardLight);
        if (parsed.colors.boardDark) setBoardDark(parsed.colors.boardDark);
        if (parsed.colors.boardBorder) setBoardBorder(parsed.colors.boardBorder);
        setShowJsonMode(false);
      } else {
        setImportError('This code has no theme colours in it.');
      }
    } catch {
      setImportError('This is not a theme code. Paste the whole code you copied.');
    }
  };

  return (
    <div ref={dialogRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl animate-in fade-in duration-200 p-4">
      <div className="relative glass-panel rounded-3xl p-6 sm:p-7 max-w-2xl w-full shadow-2xl overflow-y-auto max-h-[92vh] border border-white/20">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close theme editor"
          title="Close"
          className="absolute top-5 right-5 text-white/50 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center justify-between mb-4 pr-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 rounded-xl bg-gradient-to-tr from-[#52673A]/40 to-[#F5C453]/30 border border-[#F5C453]/40 text-white">
                <Palette className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-white font-heading">
                {isPresetCloned
                  ? 'Copy and Edit Theme'
                  : initialTheme
                  ? 'Edit Custom Theme'
                  : 'Theme Editor'}
              </h2>
            </div>
            <p className="text-xs text-white/60">
              Change the app colors, buttons and board colors
            </p>
          </div>

          <button
            type="button"
            onClick={handleRandomize}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white/90 text-xs font-semibold border border-white/15 transition-all shadow-sm active:scale-95"
            title="Pick random colors that go well together"
          >
            <Wand2 className="w-3.5 h-3.5 text-yellow-400" />
            <span>Randomize</span>
          </button>
        </div>

        {/* Protected preset cloning badge */}
        {isPresetCloned && (
          <div className="mb-4 p-3 rounded-2xl bg-[#52673A]/20 border border-[#F5C453]/40 flex items-center gap-2.5 text-xs text-[#DFD0B0]">
            <span className="text-base">🔒</span>
            <div className="leading-tight">
              <strong className="text-[#F5C453] font-bold">Built-in Theme: </strong>
              The original theme will not change. Edit the colors below and save it as your own copy.
            </div>
          </div>
        )}

        {/* Live preview, rendered with the same tokens the app will use, and the readability check */}
        <div className="mb-6 space-y-3">
          <ThemePreview theme={draftTheme} />
          <div
            className="rounded-2xl p-3.5"
            role="status"
            aria-live="polite"
            style={{ background: 'var(--ds-surface)', border: `1px solid ${blocked ? 'var(--ds-danger)' : 'var(--ds-border-strong)'}`, color: 'var(--ds-text)' }}
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 mb-2.5">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold m-0 flex items-center gap-1.5">
                  {allPass ? <ShieldCheck className="w-4 h-4" style={{ color: 'var(--ds-success)' }} aria-hidden /> : <AlertTriangle className="w-4 h-4" style={{ color: blocked ? 'var(--ds-danger)' : 'var(--ds-warning)' }} aria-hidden />}
                  {t('settingsModal.contrastTitle', 'Readability')}
                </h3>
                <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--ds-text-2)' }}>
                  {allPass ? t('settingsModal.contrastOk', 'Every combination is readable (WCAG AA).') : t('settingsModal.contrastIssues', 'Some combinations are hard to read.')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 sm:justify-end">
                {adjusted && (
                  <button type="button" onClick={useSuggested} className="min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                    {t('settingsModal.contrastUseSuggested', 'Use suggested colours')}
                  </button>
                )}
                <button type="button" onClick={restoreDefaults} className="min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer" style={{ background: 'var(--ds-fill)', color: 'var(--ds-text)', border: '1px solid var(--ds-control-border)' }}>
                  {t('settingsModal.contrastRestore', 'Restore accessible defaults')}
                </button>
              </div>
            </div>
            <ul className="list-none p-0 m-0 space-y-1.5">
              {shownChecks.map(c => (
                <li key={c.id} className="flex items-center justify-between gap-3 text-xs">
                  <span className="flex items-center gap-2 min-w-0">
                    {c.pass ? <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-success)' }} aria-label="Pass" /> : <X className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-danger)' }} aria-label="Fail" />}
                    <span className="min-w-0 break-words" style={{ color: 'var(--ds-text)' }}>{t(`settingsModal.contrast_${c.id}`, c.label)}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span data-ds-keep className="px-1.5 rounded font-semibold" style={{ background: c.bg, color: c.fg, border: '1px solid var(--ds-control-border)' }} aria-hidden>Aa</span>
                    <span style={{ color: c.pass ? 'var(--ds-text-2)' : 'var(--ds-danger)', fontVariantNumeric: 'tabular-nums' }}>{c.ratio}:1 · {c.min}:1</span>
                  </span>
                </li>
              ))}
            </ul>
            {adjusted && !blocked && (
              <p className="text-xs m-0 mt-2" style={{ color: 'var(--ds-text-2)' }}>
                {t('settingsModal.contrastShownAs', { color: previewTokens.vars['--ds-accent'], defaultValue: 'Will be shown as {{color}}' })} ({t('settingsModal.contrast_accent-text', 'Accent-coloured text on cards')})
              </p>
            )}
            {blocked && <p className="text-xs m-0 mt-2 font-medium" style={{ color: 'var(--ds-danger)' }}>{t('settingsModal.contrastBlocked', 'Fix the marked combinations to save.')}</p>}
          </div>
        </div>

        {/* Theme Name Input */}
        <div className="mb-5">
          <label className="text-xs font-bold text-white/80 uppercase tracking-wider block mb-1.5">
            Theme Name
          </label>
          <input
            type="text"
            value={themeName}
            onChange={e => setThemeName(e.target.value)}
            placeholder="e.g., Cyberpunk Azure, Tokyo Night..."
            maxLength={30}
            className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-white text-sm focus:outline-none focus:border-blue-400 backdrop-blur-md transition-colors"
          />
        </div>

        {/* Color Customization Grid */}
        <div className="space-y-4 mb-6">
          {/* 1. Primary Accent Color */}
          <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-md">
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="text-xs font-bold text-white block">Main Color</span>
                <span className="text-[11px] leading-snug text-white/60 block">Used for main buttons and highlights</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={primaryColor}
                  onChange={e => setPrimaryColor(e.target.value)}
                  aria-label="Main color: pick"
                  className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                />
                <input
                  type="text"
                  value={primaryColor}
                  onChange={e => setPrimaryColor(e.target.value)}
                  aria-label="Main color: hex code"
                  spellCheck={false}
                  className="w-24 px-2 py-1 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white text-center"
                />
              </div>
            </div>
            <Swatches colors={QUICK_ACCENT_COLORS} value={primaryColor} onPick={setPrimaryColor} label="Main color" />
          </div>

          {/* 2. Secondary / Gradient Color */}
          <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-md">
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="text-xs font-bold text-white block">Second Color</span>
                <span className="text-[11px] leading-snug text-white/60 block">Used for color blends and smaller highlights</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={secondaryColor}
                  onChange={e => setSecondaryColor(e.target.value)}
                  aria-label="Second color: pick"
                  className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                />
                <input
                  type="text"
                  value={secondaryColor}
                  onChange={e => setSecondaryColor(e.target.value)}
                  aria-label="Second color: hex code"
                  spellCheck={false}
                  className="w-24 px-2 py-1 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white text-center"
                />
              </div>
            </div>
            <Swatches colors={QUICK_ACCENT_COLORS} value={secondaryColor} onPick={setSecondaryColor} label="Second color" />
          </div>

          {/* 3. Background Color */}
          <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-md">
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="text-xs font-bold text-white block">App Background</span>
                <span className="text-[11px] leading-snug text-white/60 block">The color behind everything</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={bgColor}
                  onChange={e => setBgColor(e.target.value)}
                  aria-label="App background: pick"
                  className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                />
                <input
                  type="text"
                  value={bgColor}
                  onChange={e => setBgColor(e.target.value)}
                  aria-label="App background: hex code"
                  spellCheck={false}
                  className="w-24 px-2 py-1 rounded-lg bg-black/40 border border-white/15 text-xs font-mono text-white text-center"
                />
              </div>
            </div>
            <Swatches colors={QUICK_BG_COLORS} value={bgColor} onPick={setBgColor} label="App background" />
          </div>

          {/* 4. Chessboard Customization */}
          <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-md">
            <div className="flex items-center justify-between mb-3">
              <div>
                <span className="text-xs font-bold text-white block">Board Colors</span>
                <span className="text-[11px] leading-snug text-white/60 block">Pick board colors that match your theme</span>
              </div>
            </div>

            {/* Quick Board Presets */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
              {BOARD_PRESETS.map(bp => {
                const on = [bp.light, bp.dark, bp.border].join() .toLowerCase() === [boardLight, boardDark, boardBorder].join().toLowerCase();
                return (
                <button
                  key={bp.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setBoardLight(bp.light);
                    setBoardDark(bp.dark);
                    setBoardBorder(bp.border);
                  }}
                  className={`flex items-center gap-2 p-2 rounded-xl text-left transition-all border ${on ? 'bg-white/[0.10] border-white/70' : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10'}`}
                >
                  <div 
                    className="w-5 h-5 rounded overflow-hidden grid grid-cols-2 grid-rows-2 border shrink-0"
                    style={{ borderColor: bp.border }}
                  >
                    <div style={{ backgroundColor: bp.light }} />
                    <div style={{ backgroundColor: bp.dark }} />
                    <div style={{ backgroundColor: bp.dark }} />
                    <div style={{ backgroundColor: bp.light }} />
                  </div>
                  <span className="text-[11px] font-medium text-white/85 leading-tight min-w-0 flex-1">
                    {bp.name}
                  </span>
                  {on && <Check className="w-3.5 h-3.5 shrink-0 text-white" aria-hidden />}
                </button>
                );
              })}
            </div>

            {/* Detailed Square Pickers */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10">
              <div className="flex items-center gap-2 sm:flex-col sm:items-stretch sm:gap-1">
                <span className="flex-1 sm:flex-none text-[11px] text-white/70 font-medium">Light Squares</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={boardLight}
                    onChange={e => setBoardLight(e.target.value)}
                    aria-label="Light squares: pick"
                    className="w-9 h-9 rounded cursor-pointer bg-transparent border-0 shrink-0"
                  />
                  <input
                    type="text"
                    value={boardLight}
                    onChange={e => setBoardLight(e.target.value)}
                    aria-label="Light squares: hex code"
                    spellCheck={false}
                    className="w-24 sm:w-full min-w-0 px-1.5 py-1 rounded bg-black/40 border border-white/15 text-xs font-mono text-white text-center"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 sm:flex-col sm:items-stretch sm:gap-1">
                <span className="flex-1 sm:flex-none text-[11px] text-white/70 font-medium">Dark Squares</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={boardDark}
                    onChange={e => setBoardDark(e.target.value)}
                    aria-label="Dark squares: pick"
                    className="w-9 h-9 rounded cursor-pointer bg-transparent border-0 shrink-0"
                  />
                  <input
                    type="text"
                    value={boardDark}
                    onChange={e => setBoardDark(e.target.value)}
                    aria-label="Dark squares: hex code"
                    spellCheck={false}
                    className="w-24 sm:w-full min-w-0 px-1.5 py-1 rounded bg-black/40 border border-white/15 text-xs font-mono text-white text-center"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 sm:flex-col sm:items-stretch sm:gap-1">
                <span className="flex-1 sm:flex-none text-[11px] text-white/70 font-medium">Board Border</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={boardBorder}
                    onChange={e => setBoardBorder(e.target.value)}
                    aria-label="Board border: pick"
                    className="w-9 h-9 rounded cursor-pointer bg-transparent border-0 shrink-0"
                  />
                  <input
                    type="text"
                    value={boardBorder}
                    onChange={e => setBoardBorder(e.target.value)}
                    aria-label="Board border: hex code"
                    spellCheck={false}
                    className="w-24 sm:w-full min-w-0 px-1.5 py-1 rounded bg-black/40 border border-white/15 text-xs font-mono text-white text-center"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* JSON Import/Export Drawer (optional) */}
        {showJsonMode && (
          <div className="mb-5 p-3.5 rounded-2xl bg-black/50 border border-white/15 animate-in fade-in">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-white/90">Theme code: copy it to share, or paste one here</span>
              {copySuccess && (
                <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> Copied to clipboard!
                </span>
              )}
            </div>
            <textarea
              value={importExportJson}
              onChange={e => { setImportExportJson(e.target.value); setImportError(''); }}
              aria-label="Theme code"
              aria-invalid={!!importError}
              placeholder="Paste a theme code here"
              rows={4}
              className="w-full p-2.5 rounded-xl bg-black/60 border border-white/10 font-mono text-[11px] text-white/90 focus:outline-none focus:border-blue-400 mb-2"
            />
            {importError && <p role="alert" className="text-xs text-red-300 m-0 mb-2">{importError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowJsonMode(false)}
                className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-xs font-semibold text-white/80"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleImportJson}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white"
              >
                Use this code
              </button>
            </div>
          </div>
        )}

        {/* Modal Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 pt-2">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => (showJsonMode ? setShowJsonMode(false) : handleExportJson())}
              aria-expanded={showJsonMode}
              className="w-full sm:w-auto justify-center py-2.5 px-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white/80 hover:text-white flex items-center gap-1.5 transition-all"
              title="Copy this theme as a code, or paste a code from a friend"
            >
              <Download className="w-3.5 h-3.5 text-blue-400" aria-hidden />
              <span>Share / paste code</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none py-2.5 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white/80 hover:text-white transition-all"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAndApply}
              disabled={blocked}
              aria-disabled={blocked}
              style={{
                opacity: blocked ? 0.5 : 1,
                cursor: blocked ? 'not-allowed' : 'pointer',
                // The main-button colour with the label colour the readability check passed
                background: primaryColor,
                color: previewTokens.vars['--ds-on-accent'] || '#fff',
                boxShadow: `0 4px 18px ${hexToRgba(primaryColor, 0.4)}`
              }}
              className="flex-1 sm:flex-none justify-center py-2.5 px-5 rounded-2xl font-bold text-xs flex items-center gap-1.5 hover:opacity-95 transition-all border border-white/20 active:scale-95"
            >
              <Save className="w-4 h-4" />
              <span>Save & Apply Theme</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
