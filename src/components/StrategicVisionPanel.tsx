import React from 'react';
import { Glasses, Map, CloudSun, BarChart2, ArrowUpRight, MessageCircleWarning } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AppSettings } from '../types/chess';

interface StrategicVisionPanelProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  /** In bot games the coach can be switched on here. */
  withCoach?: boolean;
}

/**
 * StrategicVisionPanel (The "Glasses Panel")
 * Provides tactical overlays and environmental effects for the battlefield.
 */
export const StrategicVisionPanel: React.FC<StrategicVisionPanelProps> = ({
  settings,
  onUpdateSettings,
  withCoach = false,
}) => {
  const { t } = useTranslation();
  return (
    <div className="glass-panel p-4 rounded-3xl border border-white/10 shadow-xl space-y-4 animate-in fade-in slide-in-from-right-5">
      <div className="flex items-center justify-between">
        <h4 className="text-[10px] font-black text-[#94A3B8] uppercase tracking-[0.2em] flex items-center gap-2">
          <Glasses className="w-4 h-4 text-sky-400" />
          {t('aids.title', 'Board Aids')}
        </h4>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {/* Territory Vision Toggle */}
        <button
          onClick={() => onUpdateSettings({ showTerritory: !settings.showTerritory })}
          type="button"
          role="switch"
          aria-checked={!!settings.showTerritory}
          className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
            settings.showTerritory
              ? 'bg-white/[0.07] border-white/20 text-white'
              : 'bg-white/5 border-white/5 text-white/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-xl ${settings.showTerritory ? 'bg-white/10' : 'bg-black/40'}`}>
              <Map className="w-4 h-4" />
            </div>
            <div className="text-start min-w-0">
              <div className="text-[11px] font-black uppercase tracking-wider">{t('aids.squareControl', 'Square Control')}</div>
              <div className="text-[10px] opacity-60">{t('aids.squareControlDesc', 'Shows which side controls each square')}</div>
            </div>
          </div>
          <div className={`switch-track w-8 h-4 shrink-0 ms-3 rounded-full relative transition-colors ${settings.showTerritory ? 'bg-[var(--ds-success,#38C98C)]' : 'bg-white/10'}`}>
            <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${settings.showTerritory ? 'right-0.5' : 'left-0.5'}`} />
          </div>
        </button>

        {/* Dynamic Weather Toggle */}
        <button
          onClick={() => onUpdateSettings({ showWeather: !settings.showWeather })}
          type="button"
          role="switch"
          aria-checked={!!settings.showWeather}
          className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
            settings.showWeather
              ? 'bg-white/[0.07] border-white/20 text-white'
              : 'bg-white/5 border-white/5 text-white/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-xl ${settings.showWeather ? 'bg-white/10' : 'bg-black/40'}`}>
              <CloudSun className="w-4 h-4" />
            </div>
            <div className="text-start min-w-0">
              <div className="text-[11px] font-black uppercase tracking-wider">{t('aids.weather', 'Weather Effects')}</div>
              <div className="text-[10px] opacity-60">{t('aids.weatherDesc', 'Animated weather on the board')}</div>
            </div>
          </div>
          <div className={`switch-track w-8 h-4 shrink-0 ms-3 rounded-full relative transition-colors ${settings.showWeather ? 'bg-[var(--ds-success,#38C98C)]' : 'bg-white/10'}`}>
            <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${settings.showWeather ? 'right-0.5' : 'left-0.5'}`} />
          </div>
        </button>

        {/* Eval Bar Toggle */}
        <button
          onClick={() => onUpdateSettings({ showEvalBar: !settings.showEvalBar })}
          type="button"
          role="switch"
          aria-checked={!!settings.showEvalBar}
          className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
            settings.showEvalBar
              ? 'bg-white/[0.07] border-white/20 text-white'
              : 'bg-white/5 border-white/5 text-white/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-xl ${settings.showEvalBar ? 'bg-white/10' : 'bg-black/40'}`}>
              <BarChart2 className="w-4 h-4" />
            </div>
            <div className="text-start min-w-0">
              <div className="text-[11px] font-black uppercase tracking-wider">{t('aids.evalBar', 'Eval Bar')}</div>
              <div className="text-[10px] opacity-60">{t('aids.evalBarDesc', 'Shows who is winning')}</div>
            </div>
          </div>
          <div className={`switch-track w-8 h-4 shrink-0 ms-3 rounded-full relative transition-colors ${settings.showEvalBar ? 'bg-[var(--ds-success,#38C98C)]' : 'bg-white/10'}`}>
            <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${settings.showEvalBar ? 'right-0.5' : 'left-0.5'}`} />
          </div>
        </button>

        {/* Move Arrows Toggle */}
        <button
          onClick={() => onUpdateSettings({ showMoveArrows: !settings.showMoveArrows })}
          type="button"
          role="switch"
          aria-checked={!!settings.showMoveArrows}
          className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
            settings.showMoveArrows
              ? 'bg-white/[0.07] border-white/20 text-white'
              : 'bg-white/5 border-white/5 text-white/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-xl ${settings.showMoveArrows ? 'bg-white/10' : 'bg-black/40'}`}>
              <ArrowUpRight className="w-4 h-4" />
            </div>
            <div className="text-start min-w-0">
              <div className="text-[11px] font-black uppercase tracking-wider">{t('aids.arrows', 'Move Arrows')}</div>
              <div className="text-[10px] opacity-60">{t('aids.arrowsDesc', 'The hint and the best move as an arrow')}</div>
            </div>
          </div>
          <div className={`switch-track w-8 h-4 shrink-0 ms-3 rounded-full relative transition-colors ${settings.showMoveArrows ? 'bg-[var(--ds-success,#38C98C)]' : 'bg-white/10'}`}>
            <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${settings.showMoveArrows ? 'right-0.5' : 'left-0.5'}`} />
          </div>
        </button>

        {/* Coach: stops a bot game after a costly move */}
        {withCoach && (
        <button
          onClick={() => onUpdateSettings({ coachWarnings: !settings.coachWarnings })}
          type="button"
          role="switch"
          aria-checked={!!settings.coachWarnings}
          className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
            settings.coachWarnings
              ? 'bg-white/[0.07] border-white/20 text-white'
              : 'bg-white/5 border-white/5 text-white/70 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-xl ${settings.coachWarnings ? 'bg-white/10' : 'bg-black/40'}`}>
              <MessageCircleWarning className="w-4 h-4" />
            </div>
            <div className="text-start min-w-0">
              <div className="text-[11px] font-black uppercase tracking-wider">{t('aids.coach', 'Coach Warnings')}</div>
              <div className="text-[10px] opacity-60">{t('aids.coachDesc', 'Stops you after a costly move against a bot')}</div>
            </div>
          </div>
          <div className={`switch-track w-8 h-4 shrink-0 ms-3 rounded-full relative transition-colors ${settings.coachWarnings ? 'bg-[var(--ds-success,#38C98C)]' : 'bg-white/10'}`}>
            <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${settings.coachWarnings ? 'right-0.5' : 'left-0.5'}`} />
          </div>
        </button>
        )}
      </div>
    </div>
  );
};
