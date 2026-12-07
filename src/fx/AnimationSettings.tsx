// Settings > Gameplay > Animations & sound: every switch of the cinematic event system.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Play } from 'lucide-react';
import type { AppSettings } from '../types/chess';
import { chessSound, DEFAULT_LEVEL, FX_SOUND_IDS, type FxSoundId } from './sound';

interface Props {
  settings: AppSettings;
  onUpdateSettings: (s: Partial<AppSettings>) => void;
}

const row = 'flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md';

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return (
    <button
      onClick={onChange}
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={`shrink-0 w-11 h-6 rounded-full transition-colors relative border border-white/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${on ? 'bg-[#52673A]' : 'bg-white/10'}`}
    >
      <span className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-sm ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

function Segmented<T extends string>({ value, options, label, disabled, onChange }: {
  value: T; options: { id: T; label: string }[]; label: string; disabled?: boolean; onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`inline-flex flex-wrap p-0.5 rounded-xl bg-white/[0.06] ${disabled ? 'opacity-40' : ''}`}>
      {options.map(o => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(o.id)}
            className={`min-h-[36px] px-3 rounded-[10px] text-[11px] font-semibold cursor-pointer disabled:cursor-not-allowed ${on ? 'bg-[#52673A] text-white' : 'text-[#DFD0B0]/70 hover:text-white'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function AnimationSettings({ settings, onUpdateSettings }: Props) {
  const { t } = useTranslation();
  const [showLevels, setShowLevels] = useState(false);
  const animOn = settings.fxAnimations !== false;
  const volumes = settings.fxEventVolumes ?? {};
  const levelOf = (id: FxSoundId) => volumes[id] ?? DEFAULT_LEVEL[id];

  const toggles: { key: 'fxCinematic' | 'fxCaptures' | 'fxVictory' | 'fxThemeEffects'; title: string; desc: string }[] = [
    { key: 'fxCinematic', title: t('fxSettings.cinematic', 'Cinematic endings'), desc: t('fxSettings.cinematicDesc', 'The board darkens and the king reacts at checkmate, resignation and time-out. Off shows the title only.') },
    { key: 'fxCaptures', title: t('fxSettings.captures', 'Capture effects'), desc: t('fxSettings.capturesDesc', 'Each captured piece leaves the board its own way.') },
    { key: 'fxVictory', title: t('fxSettings.victory', 'Victory and defeat'), desc: t('fxSettings.victoryDesc', "The winner's pieces light up; the other side dims, respectfully.") },
    { key: 'fxThemeEffects', title: t('fxSettings.themeEffects', 'Theme effects'), desc: t('fxSettings.themeEffectsDesc', "Each board theme's own colours, motion and sounds. Off uses the standard set.") },
  ];

  return (
    <div className="space-y-3" data-testid="animation-settings">
      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#F5C453]/80 pt-2 px-1">{t('fxSettings.heading', 'Animations & sound')}</div>

      <div className={row}>
        <div>
          <div className="text-xs font-semibold text-white/90">{t('fxSettings.all', 'Board animations')}</div>
          <div className="text-[11px] text-[#DFD0B0]/60">{t('fxSettings.allDesc', 'Check, captures, castling, promotion and every ending. Sounds still play when off.')}</div>
        </div>
        <Switch on={animOn} label={t('fxSettings.all', 'Board animations')} onChange={() => onUpdateSettings({ fxAnimations: !animOn })} />
      </div>

      {toggles.map(tg => {
        const on = settings[tg.key] !== false;
        return (
          <div key={tg.key} className={`${row} ${animOn ? '' : 'opacity-60'}`}>
            <div>
              <div className="text-xs font-semibold text-white/90">{tg.title}</div>
              <div className="text-[11px] text-[#DFD0B0]/60">{tg.desc}</div>
            </div>
            <Switch on={on} label={tg.title} disabled={!animOn} onChange={() => onUpdateSettings({ [tg.key]: !on } as Partial<AppSettings>)} />
          </div>
        );
      })}

      <div className={`${row} flex-col !items-start sm:flex-row sm:!items-center ${animOn ? '' : 'opacity-60'}`}>
        <div>
          <div className="text-xs font-semibold text-white/90">{t('fxSettings.checkmateStyle', 'Checkmate style')}</div>
          <div className="text-[11px] text-[#DFD0B0]/60">{t('fxSettings.checkmateStyleDesc', 'Used when nobody chose Execute or Spare. The result is the same either way.')}</div>
        </div>
        <Segmented
          label={t('fxSettings.checkmateStyle', 'Checkmate style')}
          disabled={!animOn}
          value={settings.checkmateStyle ?? 'random'}
          onChange={v => onUpdateSettings({ checkmateStyle: v })}
          options={[
            { id: 'execution', label: t('fxSettings.styleExecution', 'Execution') },
            { id: 'mercy', label: t('fxSettings.styleMercy', 'Mercy') },
            { id: 'random', label: t('fxSettings.styleRandom', 'Random') },
            { id: 'classic', label: t('fxSettings.styleClassic', 'Classic') },
          ]}
        />
      </div>

      <div className={`${row} flex-col !items-start sm:flex-row sm:!items-center ${animOn ? '' : 'opacity-60'}`}>
        <div>
          <div className="text-xs font-semibold text-white/90">{t('fxSettings.intensity', 'Animation intensity')}</div>
          <div className="text-[11px] text-[#DFD0B0]/60">{t('fxSettings.intensityDesc', 'How far pieces move and how much light and particles appear. Reduced-motion settings are always respected.')}</div>
        </div>
        <Segmented
          label={t('fxSettings.intensity', 'Animation intensity')}
          disabled={!animOn}
          value={settings.fxAnimIntensity ?? 'balanced'}
          onChange={v => onUpdateSettings({ fxAnimIntensity: v })}
          options={[
            { id: 'subtle', label: t('settingsModal.effects_subtle', 'Subtle') },
            { id: 'balanced', label: t('settingsModal.effects_balanced', 'Balanced') },
            { id: 'expressive', label: t('settingsModal.effects_expressive', 'Expressive') },
          ]}
        />
      </div>

      <div className={row}>
        <div>
          <div className="text-xs font-semibold text-white/90">{t('fxSettings.confetti', 'Confetti on a win')}</div>
          <div className="text-[11px] text-[#DFD0B0]/60">{t('fxSettings.confettiDesc', 'Adds confetti to the result screen. Off by default.')}</div>
        </div>
        <Switch on={settings.celebrationConfetti === true} label={t('fxSettings.confetti', 'Confetti on a win')} onChange={() => onUpdateSettings({ celebrationConfetti: !settings.celebrationConfetti })} />
      </div>

      <div className={`${row} flex-col !items-stretch ${settings.sound ? '' : 'opacity-60'}`}>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="fx-master-volume" className="text-xs font-semibold text-white/90">{t('fxSettings.volume', 'Master volume')}</label>
          <span className="text-[11px] tabular-nums text-[#DFD0B0]/70">{Math.round((settings.volume ?? 0.7) * 100)}%</span>
        </div>
        <input
          id="fx-master-volume"
          type="range" min={0} max={100} step={5}
          disabled={!settings.sound}
          value={Math.round((settings.volume ?? 0.7) * 100)}
          onChange={e => onUpdateSettings({ volume: Number(e.target.value) / 100 })}
          className="w-full accent-[#F5C453] cursor-pointer disabled:cursor-not-allowed"
        />
        <button
          type="button"
          onClick={() => setShowLevels(v => !v)}
          aria-expanded={showLevels}
          className="self-start inline-flex items-center gap-1 text-[11px] font-semibold text-[#F5C453]/90 hover:text-[#F5C453] cursor-pointer min-h-[32px]"
        >
          {t('fxSettings.eventLevels', 'Levels for each sound')}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showLevels ? 'rotate-180' : ''}`} />
        </button>
        {showLevels && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2" data-testid="fx-event-volumes">
            {FX_SOUND_IDS.map(id => {
              const pct = Math.round(levelOf(id) * 100);
              const name = t(`fxSettings.sound_${id}`, id.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()));
              return (
                <div key={id} className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    aria-label={t('fxSettings.preview', 'Play {{name}}', { name })}
                    disabled={!settings.sound}
                    onClick={() => { chessSound.stopAll(); chessSound.play(id, { piece: 'p', color: 'w' }); }}
                    className="shrink-0 w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] grid place-items-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Play className="w-3 h-3 text-[#F5C453]" />
                  </button>
                  <label htmlFor={`fx-vol-${id}`} className="w-24 shrink-0 truncate text-[11px] text-white/80">{name}</label>
                  <input
                    id={`fx-vol-${id}`}
                    type="range" min={0} max={100} step={5}
                    disabled={!settings.sound}
                    value={pct}
                    onChange={e => onUpdateSettings({ fxEventVolumes: { ...volumes, [id]: Number(e.target.value) / 100 } })}
                    className="flex-1 min-w-0 accent-[#F5C453] cursor-pointer disabled:cursor-not-allowed"
                  />
                  <span className="w-8 text-right text-[10px] tabular-nums text-[#DFD0B0]/60">{pct}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
