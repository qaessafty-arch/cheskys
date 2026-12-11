import React, { useEffect, useState } from 'react';
import { AtSign, Check, Loader2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { checkUsername, UsernameCheck } from '../../services/usernames';
import { normalizeUsername, usernameProblem, USERNAME_MAX } from '../../utils/username';

interface Props {
  /** Called with the name once it is saved. */
  onDone?: (name: string) => void;
  /** Shows a "Later" button. */
  onSkip?: () => void;
  saveLabel?: string;
  autoFocus?: boolean;
}

/** Choose a unique @username, checked against the server as you type. */
export const UsernamePicker: React.FC<Props> = ({ onDone, onSkip, saveLabel = 'Save username', autoFocus }) => {
  const { profile, setUsername, isDeveloper } = useAuth();
  const [input, setInput] = useState(() => suggestionFrom(profile?.username || profile?.displayName || ''));
  const [state, setState] = useState<UsernameCheck | 'idle' | 'checking'>('idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = normalizeUsername(input);
  const problem = name ? usernameProblem(name, { privileged: isDeveloper }) : null;

  useEffect(() => {
    setError(null);
    if (!name || problem) { setState('idle'); return; }
    setState('checking');
    let cancelled = false;
    const t = setTimeout(async () => {
      const result = await checkUsername(name, profile?.uid, isDeveloper);
      if (!cancelled) setState(result);
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [name, problem, profile?.uid, isDeveloper]);

  const canSave = !!name && !problem && (state === 'free' || state === 'yours' || state === 'error') && !saving;

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSave) return;
    setSaving(true); setError(null);
    try {
      const taken = await setUsername(name);
      onDone?.(taken);
    } catch (err: any) {
      setError(err?.message || 'Could not save the username.');
      if (err?.code === 'taken') setState('taken');
    } finally {
      setSaving(false);
    }
  };

  let hint: React.ReactNode = 'Friends find you by this name. Letters, numbers, _ and dots.';
  let tone = 'pick-wait';
  if (problem) { hint = problem; tone = 'text-amber-300'; }
  else if (state === 'checking') { hint = <span className="inline-flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Checking…</span>; }
  else if (state === 'free') { hint = <span className="inline-flex items-center gap-1"><Check className="w-3 h-3" /> @{name} is free</span>; tone = 'pick-ok'; }
  else if (state === 'yours') { hint = <span className="inline-flex items-center gap-1"><Check className="w-3 h-3" /> @{name} is already yours</span>; tone = 'pick-ok'; }
  else if (state === 'taken') { hint = <span className="inline-flex items-center gap-1"><X className="w-3 h-3" /> @{name} is taken. Try another.</span>; tone = 'pick-bad'; }
  else if (state === 'invalid') { hint = 'That name is not allowed.'; tone = 'text-amber-300'; }
  else if (state === 'off') { hint = 'Usernames are not switched on yet. Please try again later.'; tone = 'text-amber-300'; }

  return (
    <form onSubmit={save} className="space-y-2" noValidate>
      <label htmlFor="username-picker" className="text-xs font-bold" style={{ color: 'var(--ds-text-2, #cbd5e1)' }}>Username</label>
      <div className="relative">
        <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--ds-text-3, #64748b)' }} aria-hidden="true" />
        <input
          id="username-picker"
          value={input}
          onChange={e => setInput(e.target.value.replace(/\s/g, ''))}
          maxLength={USERNAME_MAX + 1}
          autoFocus={autoFocus}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby="username-picker-hint"
          className="w-full pl-9 pr-3 py-3 rounded-xl border text-sm font-mono focus:outline-none focus-visible:ring-2"
          style={{ background: 'var(--ds-fill, rgba(15,23,42,0.6))', borderColor: 'var(--ds-control-border, rgba(255,255,255,0.1))', color: 'var(--ds-text, #fff)', ['--tw-ring-color' as string]: 'var(--ds-focus, #a78bfa)' }}
          placeholder="yourname"
        />
      </div>
      <p id="username-picker-hint" role="status" className="text-[11px] font-medium" style={{ color: tone === 'pick-ok' ? 'var(--ds-success-text, #34d399)' : tone === 'pick-bad' ? 'var(--ds-danger-text, #fb7185)' : 'var(--ds-text-3, #64748b)' }}>{hint}</p>
      {error && <p role="alert" className="text-[11px] font-bold" style={{ color: 'var(--ds-danger-text, #fb7185)' }}>{error}</p>}
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={!canSave}
          className="flex-1 py-3 rounded-xl hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-black transition-[filter]"
          style={{ background: 'var(--ds-accent, #8b5cf6)', color: 'var(--ds-on-accent, #fff)' }}>
          {saving ? 'Saving…' : saveLabel}
        </button>
        {onSkip && (
          <button type="button" onClick={onSkip} className="px-4 py-3 rounded-xl border text-sm font-bold hover:bg-[var(--ds-fill-hover)]" style={{ borderColor: 'var(--ds-border, rgba(255,255,255,0.1))', color: 'var(--ds-text-2, #cbd5e1)' }}>
            Later
          </button>
        )}
      </div>
    </form>
  );
};

/** A starting suggestion from the player's name: "Qays Safty" -> "qays_safty". */
export function suggestionFrom(source: string): string {
  const s = normalizeUsername(source)
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[\s-]+/g, '_').replace(/[^a-z0-9_.]/g, '').replace(/_{2,}/g, '_')
    .replace(/\.{2,}/g, '.').replace(/^[._]+|[._]+$/g, '')
    .slice(0, USERNAME_MAX);
  return s.length >= 3 ? s : '';
}
