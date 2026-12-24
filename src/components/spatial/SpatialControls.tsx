import React, { useEffect, useState } from 'react';
import { ChevronDown, Maximize2, Minimize2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../context/SettingsContext';
import { CAMERA_VIEWS, type CameraView } from './cameraPresets';
import { QUALITY_LEVELS, type QualityLevel, type QualitySetting } from './quality';

const VIEW_LABELS: Record<CameraView, [string, string]> = {
  player: ['board.viewPlayer', 'Your side'],
  opponent: ['board.viewOpponent', 'Opponent'],
  top: ['board.viewTop', 'Top'],
  side: ['board.viewSide', 'Side'],
  close: ['board.viewClose', 'Close'],
};

/** What stands under every 3D board: the view, full screen, quality and effects. The room, board and light are chosen in the Themes room. */
export function SpatialControls({ view, onView, rootRef, level, onFullscreen }: {
  /** The view last chosen; none once the player has turned the board by hand. */
  view: CameraView | null;
  onView: (v: CameraView) => void;
  /** What fills the screen. */
  rootRef: React.RefObject<HTMLElement | null>;
  /** The quality being drawn now. */
  level: QualityLevel;
  onFullscreen: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const qualitySetting: QualitySetting = settings.spatialQuality ?? 'auto';
  const effectsOn = settings.spatialEffects !== false;
  // The 3D settings start folded away; the choice is remembered on this device.
  const [controlsOpen, setControlsOpenState] = useState(readControlsOpen);
  const setControlsOpen = (next: (open: boolean) => boolean) => setControlsOpenState(open => {
    const v = next(open);
    try { localStorage.setItem(CONTROLS_OPEN_KEY, v ? '1' : '0'); } catch { /* storage unavailable */ }
    return v;
  });
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const onFs = () => { const on = !!rootRef.current && document.fullscreenElement === rootRef.current; setIsFs(on); onFullscreen(on); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, [rootRef, onFullscreen]);
  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void rootRef.current?.requestFullscreen?.().catch(() => {});
  };

  return (
    <>
      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={() => onView('player')} className={TOOL_BTN}>
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          {t('board.resetView', 'Reset view')}
        </button>
        <button type="button" onClick={toggleFs} aria-pressed={isFs} className={TOOL_BTN}>
          {isFs ? <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" /> : <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />}
          {isFs ? t('board.exitFullscreen', 'Exit full screen') : t('board.fullscreen', 'Full screen')}
        </button>
        <button
          type="button"
          onClick={() => setControlsOpen(o => !o)}
          aria-expanded={controlsOpen}
          aria-controls="spatial-settings"
          className={`${TOOL_BTN} ${controlsOpen ? '!text-[var(--ds-text,#fff)] !bg-[var(--ds-elevated,rgba(255,255,255,0.14))]' : ''}`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          {t('board.settings3d', '3D settings')}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${controlsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {controlsOpen && (
        <div id="spatial-settings" className="mt-2.5 mx-auto max-w-[560px] rounded-[12px] border border-[var(--ds-border,rgba(255,255,255,0.1))] bg-[var(--ds-fill,rgba(255,255,255,0.04))] p-3 space-y-2.5">
          <SettingRow label={t('board.cameraRow', 'Camera')}>
            <Segmented
              label={t('board.cameraRow', 'Camera')}
              value={view}
              options={CAMERA_VIEWS.map(v => [v, t(VIEW_LABELS[v][0], VIEW_LABELS[v][1])] as const)}
              onChange={onView}
            />
          </SettingRow>
          <SettingRow label={t('board.quality', 'Quality')}>
            <Segmented
              label={t('board.quality', 'Quality')}
              value={qualitySetting}
              options={[['auto', `${t('board.qualityAuto', 'Auto')} · ${t(`board.quality_${level}`, level)}`], ...QUALITY_LEVELS.map(l => [l, t(`board.quality_${l}`, l[0].toUpperCase() + l.slice(1))] as const)] as readonly (readonly [QualitySetting, string])[]}
              onChange={q => updateSettings({ spatialQuality: q })}
            />
          </SettingRow>
          <SettingRow label={t('board.effects', 'Effects')}>
            <button
              type="button"
              role="switch"
              aria-checked={effectsOn}
              aria-label={t('board.effects', 'Effects')}
              onClick={() => updateSettings({ spatialEffects: !effectsOn })}
              className="flex items-center gap-2 min-h-[32px] text-[12px] font-medium text-[var(--ds-text-2,rgba(255,255,255,0.7))] hover:text-[var(--ds-text,#fff)]"
            >
              <span className={`switch-track relative w-9 h-5 shrink-0 rounded-full transition-colors ${effectsOn ? 'bg-[var(--ds-success,#38C98C)]' : 'bg-[var(--ds-border,rgba(255,255,255,0.2))]'}`}>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${effectsOn ? 'left-[18px]' : 'left-0.5'}`} />
              </span>
              {effectsOn ? t('board.effectsOnHint', 'Sparks and moving light') : t('board.off', 'Off')}
            </button>
          </SettingRow>
        </div>
      )}
    </>
  );
}

const TOOL_BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[9px] text-[12px] font-medium bg-[var(--ds-fill,rgba(255,255,255,0.06))] text-[var(--ds-text-2,rgba(255,255,255,0.7))] hover:text-[var(--ds-text,#fff)] transition-colors';
const CONTROLS_OPEN_KEY = 'cheskys_3d_settings_open';
function readControlsOpen(): boolean {
  try { return localStorage.getItem(CONTROLS_OPEN_KEY) === '1'; } catch { return false; }
}

/** One labelled line in the 3D settings panel: the name on the left (above on a phone), the control beside it. */
function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
      <span className="sm:w-16 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[var(--ds-text-3,rgba(255,255,255,0.5))]">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A small segmented control for the camera and quality. */
function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-[9px] bg-[var(--ds-fill,rgba(255,255,255,0.06))]">
      {options.map(([v, text]) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={`px-2.5 py-1 rounded-[7px] text-[12px] font-medium transition-colors ${on ? 'bg-[var(--ds-elevated,rgba(255,255,255,0.14))] text-[var(--ds-text,#fff)] shadow-[0_1px_3px_rgba(0,0,0,0.2)]' : 'text-[var(--ds-text-2,rgba(255,255,255,0.6))] hover:text-[var(--ds-text,#fff)]'}`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
