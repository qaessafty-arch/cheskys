import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../context/SettingsContext';
import type { BackgroundMode, CustomBackgroundConfig } from '../../types/chess';
import { Choice, LookCard } from './LookCards';

const COLOURS: [string, string][] = [
  ['Obsidian', '#05070a'], ['Night', '#0d1117'], ['Navy', '#0a192f'], ['Slate', '#1e293b'],
  ['Emerald', '#064e3b'], ['Burgundy', '#450a0a'], ['Deep sea', '#082f49'], ['Graphite', '#18181b'],
];
const BLENDS: [string, string, string, number][] = [
  ['Obsidian to blue', '#05070a', '#1e3a8a', 135], ['Forest', '#022c22', '#064e3b', 120], ['Crimson', '#1c0508', '#4c0519', 145], ['Graphite', '#09090b', '#27272a', 180],
];
const photo = (id: string) => `https://images.unsplash.com/photo-${id}?q=80&w=1600&auto=format&fit=crop`;
const PICTURES: [string, string][] = [
  ['Night sky', photo('1506703719100-a0f3a48c0f86')], ['Dark marble', photo('1550684848-fac1c5b4e853')],
  ['Quiet room', photo('1513694203232-719a280e022f')], ['Dark waves', photo('1618005182384-a83a8bd57fbe')],
];

/** What stands behind the app: the theme's own background, a colour, a blend or a picture. */
export const BackgroundPicker: React.FC<{ onNotice: (text: string) => void }> = ({ onNotice }) => {
  const { t } = useTranslation();
  const { settings, updateSettings, customBackground: bg, setCustomBackground, resetCustomBackground } = useSettings();
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
    if (bg.mode !== 'image' || !bg.imageUrl) return;
    const img = new Image();
    img.onerror = () => setBroken(true);
    img.src = bg.imageUrl;
    return () => { img.onerror = null; };
  }, [bg.mode, bg.imageUrl]);
  const set = (patch: Partial<CustomBackgroundConfig>) => setCustomBackground({ ...bg, ...patch });
  const pick = (mode: BackgroundMode) => { if (mode === 'system') resetCustomBackground(); else set({ mode }); };

  return (
    <div className="look-stack">
      <Choice
        label={t('look.bgKind', 'Background')}
        value={bg.mode}
        options={[
          ['system', t('look.bgTheme', "The theme's own")], ['color', t('look.bgColour', 'One colour')], ['gradient', t('look.bgBlend', 'Two colours')],
          ['image', t('look.bgPicture', 'A picture')], ['dark', t('look.bgDark', 'Black')], ['high_contrast', t('look.bgContrast', 'High contrast')],
        ] as const}
        onChange={pick}
      />
      {bg.mode === 'high_contrast' && <p className="look-help">{t('look.bgContrastHelp', 'White text on near black with bright borders, the easiest to read.')}</p>}
      {bg.mode === 'color' && (
        <div className="look-grid">
          {COLOURS.map(([name, hex]) => <LookCard key={hex} id={hex} name={name} on={bg.color === hex} onPick={() => set({ color: hex })}><span className="look-fill" style={{ background: hex }} /></LookCard>)}
          <label className="look-own"><input type="color" value={bg.color || '#05070a'} onChange={e => set({ color: e.target.value })} />{t('look.ownColour', 'Your own colour')}</label>
        </div>
      )}
      {bg.mode === 'gradient' && (
        <>
          <div className="look-grid">
            {BLENDS.map(([name, a, b, angle]) => (
              <LookCard key={name} id={name} name={name} on={bg.gradientStart === a && bg.gradientEnd === b} onPick={() => set({ gradientStart: a, gradientEnd: b, gradientAngle: angle })}>
                <span className="look-fill" style={{ background: `linear-gradient(${angle}deg, ${a}, ${b})` }} />
              </LookCard>
            ))}
          </div>
          <div className="look-inline">
            <label className="look-own"><input type="color" value={bg.gradientStart || '#0f172a'} onChange={e => set({ gradientStart: e.target.value })} />{t('look.from', 'From')}</label>
            <label className="look-own"><input type="color" value={bg.gradientEnd || '#1e1b4b'} onChange={e => set({ gradientEnd: e.target.value })} />{t('look.to', 'To')}</label>
            <label className="look-range">{t('look.direction', 'Direction')}<input type="range" min="0" max="360" step="15" value={bg.gradientAngle ?? 135} onChange={e => set({ gradientAngle: Number(e.target.value) })} /></label>
          </div>
        </>
      )}
      {bg.mode === 'image' && (
        <>
          <div className="look-grid">
            {PICTURES.map(([name, url]) => (
              <LookCard key={url} id={name} name={name} on={bg.imageUrl === url} onPick={() => set({ imageUrl: url })}>
                <img className="look-fill" src={url.replace('w=1600', 'w=320')} alt="" loading="lazy" referrerPolicy="no-referrer" />
              </LookCard>
            ))}
          </div>
          <label className="look-field">{t('look.pictureLink', 'Link to your own picture')}
            <input type="url" value={bg.imageUrl || ''} placeholder="https://" onChange={e => set({ imageUrl: e.target.value.trim() })} />
          </label>
          {broken && <p role="alert" className="look-help">{t('look.pictureBroken', 'That picture could not be loaded. Check the link.')}</p>}
          <div className="look-inline">
            <label className="look-range">{t('look.strength', 'Strength')}<input type="range" min="0.1" max="1" step="0.05" value={bg.imageOpacity ?? 0.65} onChange={e => set({ imageOpacity: Number(e.target.value) })} /></label>
            <label className="look-range">{t('look.blur', 'Blur')}<input type="range" min="0" max="20" value={bg.blur ?? 0} onChange={e => set({ blur: Number(e.target.value) })} /></label>
          </div>
        </>
      )}
      <Choice
        label={t('look.decoration', 'Decoration')}
        value={settings.fxIntensity ?? 'subtle'}
        options={[['subtle', t('settingsModal.effects_subtle', 'Subtle')], ['balanced', t('settingsModal.effects_balanced', 'Balanced')], ['expressive', t('settingsModal.effects_expressive', 'Expressive')]] as const}
        onChange={level => { updateSettings({ fxIntensity: level }); onNotice(''); }}
      />
      <p className="look-help">{t('look.decorationHelp', 'How much texture and pattern the theme adds to the page and the board.')}</p>
    </div>
  );
};
