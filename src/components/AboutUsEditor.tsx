import React, { useState } from 'react';
import { AboutUsConfig } from '../types/chess';
import { ABOUT_US_LIMITS, SOCIAL_KEYS, saveAboutUs } from '../admin/aboutUs';

interface Props {
  initial: AboutUsConfig;
  uid: string;
  onSaved: (saved: AboutUsConfig) => void;
  onCancel: () => void;
}

const SOCIAL_LABELS: Record<(typeof SOCIAL_KEYS)[number], string> = {
  discord: 'Discord', github: 'GitHub', twitter: 'X / Twitter', telegram: 'Telegram', youtube: 'YouTube',
};

const fieldClass = 'w-full px-3 py-2 rounded-lg bg-[#0B0F19] border border-[#1F293D] text-slate-100 text-sm focus:border-sky-500/60 outline-none';

/** Edits the About Us page in place. Staff only; the rules decide who may save. */
export const AboutUsEditor: React.FC<Props> = ({ initial, uid, onSaved, onCancel }) => {
  const [draft, setDraft] = useState<AboutUsConfig>({ ...initial, socialLinks: { ...(initial.socialLinks || {}) } });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof AboutUsConfig, v: string) => setDraft(d => ({ ...d, [k]: v }));

  const text = (k: keyof typeof ABOUT_US_LIMITS & keyof AboutUsConfig, label: string, rows = 0) => {
    const value = String(draft[k] ?? '');
    const max = ABOUT_US_LIMITS[k];
    return (
      <label className="block space-y-1">
        <span className="flex justify-between text-xs font-semibold text-slate-300">
          <span>{label}</span><span className="text-slate-500 font-normal">{value.length}/{max}</span>
        </span>
        {rows ? (
          <textarea rows={rows} maxLength={max} value={value} onChange={e => set(k, e.target.value)} className={fieldClass} />
        ) : (
          <input type="text" maxLength={max} value={value} onChange={e => set(k, e.target.value)} className={fieldClass} />
        )}
      </label>
    );
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      onSaved(await saveAboutUs(draft, uid));
    } catch (e: any) {
      setError(e?.message || 'Could not save the page.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(); }} aria-label="Edit the About Us page">
      {text('appName', 'Name')}
      {text('tagline', 'Tagline')}
      {text('announcementBanner', 'Announcement (leave empty for none)')}
      {text('founderNote', "Founder's note", 3)}
      {text('visionParagraphs', 'Our vision (one paragraph per line)', 5)}
      {text('credits', 'Credits', 2)}
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-slate-300 mb-1">Links (leave empty to hide)</legend>
        {SOCIAL_KEYS.map(k => (
          <label key={k} className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-xs text-slate-400">{SOCIAL_LABELS[k]}</span>
            <input type="url" placeholder="https://" maxLength={ABOUT_US_LIMITS.link} value={draft.socialLinks?.[k] || ''}
              onChange={e => setDraft(d => ({ ...d, socialLinks: { ...d.socialLinks, [k]: e.target.value } }))} className={fieldClass} />
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="px-3 py-2 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} disabled={saving} className="px-4 py-2 rounded-lg border border-[#1F293D] text-slate-200 text-sm font-semibold hover:bg-white/5">Cancel</button>
        <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 disabled:opacity-60">
          {saving ? 'Saving…' : 'Save page'}
        </button>
      </div>
    </form>
  );
};
