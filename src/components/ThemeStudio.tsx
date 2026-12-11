import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, Lock, RotateCcw, WifiOff, Loader2 } from 'lucide-react';
import { IDENTITIES } from '../themes/registry';
import { builtinCatalog, loadCatalog, type CatalogResult } from '../themes/catalog';
import { canApply, fetchEntitlements, NO_ENTITLEMENTS, themeAccess, type Entitlements } from '../themes/entitlements';
import type { CatalogEntry, ThemeIdentity } from '../themes/types';
import { DEFAULT_THEME_ID, PRESET_THEMES, getActiveThemeId } from '../utils/themePresets';
import { commitTheme, previewTheme, restoreTheme } from '../themes/resolver';
import { useAuth } from '../context/AuthContext';
import type { AppSettings } from '../types/chess';

interface Props {
  /** Commits a theme: the parent writes settings (and so syncs the account). */
  onApply: (patch: Partial<AppSettings>) => void;
}

/** A small, truthful picture of the identity: its page, a card, and a board with each marker. */
const Preview: React.FC<{ identity: ThemeIdentity }> = ({ identity }) => {
  const { ui, chess } = identity;
  const sq = (i: number) => (i % 2 === (Math.floor(i / 4) % 2) ? ui.colors.boardLight : ui.colors.boardDark);
  const mark: Record<number, string> = { 1: chess.markers.last, 2: chess.markers.last, 5: chess.markers.selected };
  return (
    <div aria-hidden="true" className="flex gap-2 p-2 rounded-lg" style={{ background: identity.swatches[0] }}>
      <div className="grid grid-cols-4 w-16 h-16 shrink-0 overflow-hidden" style={{ border: `2px solid ${ui.colors.boardBorder}`, borderRadius: Math.min(identity.shape.sm, 8) }}>
        {Array.from({ length: 16 }, (_, i) => (
          <div key={i} className="relative" style={{ background: sq(i) }}>
            {mark[i] && <div className="absolute inset-0" style={{ background: mark[i] }} />}
            {i === 10 && <div className="absolute rounded-full inset-[32%]" style={{ background: chess.markers.legal }} />}
            {i === 15 && <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 0 3px ${chess.markers.check}` }} />}
          </div>
        ))}
      </div>
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5 p-2" style={{ background: identity.swatches[1], borderRadius: Math.min(identity.shape.card, 10), border: `1px solid ${identity.swatches[5]}` }}>
        <div className="h-2 w-3/4 rounded-sm" style={{ background: identity.swatches[2] }} />
        <div className="h-1.5 w-1/2 rounded-sm" style={{ background: identity.swatches[3], opacity: 0.55 }} />
        <div className="h-3 w-10 rounded-sm" style={{ background: identity.swatches[4] }} />
      </div>
    </div>
  );
};

const SIGNATURE = [DEFAULT_THEME_ID, 'night-summit', 'brutal-bw', 'brutal-grey', 'brutal-orange', 'obsidian-blue'] as const;

export const ThemeStudio: React.FC<Props> = ({ onApply }) => {
  const { user } = useAuth();
  const [activeId, setActiveId] = useState<string>(() => getActiveThemeId());
  // Identities are one tap away; open by default only when one of them is in use
  const [showIdentities, setShowIdentities] = useState<boolean>(() => IDENTITIES.some(identity => identity.id === getActiveThemeId()));
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogResult | null>(null);
  const [ent, setEnt] = useState<Entitlements>(NO_ENTITLEMENTS);
  const [notice, setNotice] = useState('');
  const committed = useRef(false);

  // The server catalog loads in the background; the built-in one shows immediately
  useEffect(() => {
    let alive = true;
    loadCatalog().then(r => { if (alive) setCatalog(r); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    fetchEntitlements({ getToken: async () => (user ? (user as any).getIdToken?.() ?? null : null) })
      .then(e => { if (alive) setEnt(e); });
    return () => { alive = false; };
  }, [user?.uid]);

  const entries: CatalogEntry[] = catalog?.entries ?? builtinCatalog();
  const entryOf = useCallback((id: string) => entries.find(e => e.id === id), [entries]);
  const previewing = previewId ? IDENTITIES.find(i => i.id === previewId) ?? null : null;

  const restore = useCallback(() => { restoreTheme(); }, []);

  // Leaving the Studio with an uncommitted preview puts the real theme back
  useEffect(() => () => { if (!committed.current) restore(); }, [restore]);

  const preview = (identity: ThemeIdentity) => {
    setPreviewId(identity.id);
    previewTheme(identity.ui);
    setNotice(`Previewing ${identity.name}. Nothing is saved until you apply it.`);
  };
  const cancel = () => {
    setPreviewId(null);
    restore();
    setNotice('Preview cancelled.');
  };
  const commit = (identity: ThemeIdentity) => {
    committed.current = true;
    const patch = commitTheme(identity.id);
    setActiveId(identity.id);
    setPreviewId(null);
    onApply(patch);
    setNotice(`${identity.name} applied.`);
    setTimeout(() => { committed.current = false; }, 0);
  };
  /** A colour preset (not an identity): UI colours only, the board stays as it is. */
  const commitPreset = (id: string) => {
    committed.current = true;
    setPreviewId(null);
    const patch = commitTheme(id, { withBoard: false });
    setActiveId(id);
    onApply(patch);
    setNotice(`${PRESET_THEMES.find(t => t.id === id)?.name ?? 'Theme'} applied.`);
    setTimeout(() => { committed.current = false; }, 0);
  };
  const reset = () => {
    commitPreset(DEFAULT_THEME_ID);
    setNotice(`Reset to ${PRESET_THEMES.find(t => t.id === DEFAULT_THEME_ID)?.name ?? 'the default'}.`);
  };

  const onKey = (e: React.KeyboardEvent, idx: number) => {
    const n = IDENTITIES.length;
    const move = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!move) return;
    e.preventDefault();
    const next = (idx + move + n) % n;
    (document.getElementById(`ts-card-${IDENTITIES[next].id}`) as HTMLElement | null)?.focus();
  };

  const offline = catalog && catalog.source !== 'remote' && catalog.error;
  const cards = useMemo(() => IDENTITIES, []);

  return (
    <section aria-labelledby="ts-title" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="ts-title" className="text-xs font-bold uppercase tracking-wider text-white">Theme Studio</h3>
          <p className="text-[11px] text-[#DFD0B0]/70">{IDENTITIES.length} identities. Preview one, then apply it. Your game is never interrupted.</p>
        </div>
        <button type="button" onClick={reset} className="shrink-0 inline-flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-xs font-bold border border-white/20 text-white hover:bg-white/10 min-h-[36px]">
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Reset
        </button>
      </div>

      <div role="status" aria-live="polite" className="text-[11px] min-h-[16px] text-[#DFD0B0]/80 flex items-center gap-1.5">
        {!catalog && <><Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Checking for theme updates…</>}
        {offline && <><WifiOff className="w-3 h-3" aria-hidden="true" /> Theme server unreachable: showing {catalog!.source === 'cache' ? 'the last saved catalog' : 'the built-in themes'}. Everything still works.</>}
        {notice && !offline && catalog && notice}
        {notice && !catalog && <span className="sr-only">{notice}</span>}
      </div>

      {/* The signature family, one tap each: the default, Night Summit, the three dry-brutalist palettes and Obsidian Blue. */}
      <div role="group" aria-label="Signature themes" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2" data-testid="ts-signature">
        {SIGNATURE.map(id => {
          const identity = IDENTITIES.find(i => i.id === id);
          const isActive = activeId === id;
          const preset = PRESET_THEMES.find(t => t.id === id);
          const label = identity?.name ?? preset?.name ?? id;
          const base = preset?.colors;
          const sw = identity?.swatches ?? [base?.appBg ?? '', '', '', '', base?.primary ?? '', ''];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isActive}
              data-theme-pick={id}
              onClick={() => (identity ? commit(identity) : commitPreset(id))}
              className={`min-h-[44px] flex items-center gap-2 px-2.5 rounded-xl border text-left text-xs font-bold text-white ${isActive ? 'border-emerald-400/70' : 'border-white/15 hover:bg-white/5'}`}
            >
              <span aria-hidden="true" className="w-6 h-6 shrink-0 border border-white/30" style={{ background: `linear-gradient(135deg, ${sw[0]} 50%, ${sw[4] === sw[0] ? sw[2] : sw[4]} 50%)` }} />
              <span className="truncate">{label}</span>
              {isActive && <Check className="w-3.5 h-3.5 ms-auto text-emerald-300 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setShowIdentities(v => !v)}
        aria-expanded={showIdentities}
        aria-controls="ts-identities"
        className="w-full min-h-[44px] flex items-center justify-between px-4 rounded-xl border border-white/10 text-sm font-semibold text-white/80 hover:bg-white/5 transition-colors"
      >
        <span>Identity styles ({IDENTITIES.length})</span>
        <span aria-hidden="true">{showIdentities ? '−' : '+'}</span>
      </button>
      <div id="ts-identities" role="radiogroup" aria-label="Theme identity" className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${showIdentities ? '' : 'hidden'}`}>
        {cards.map((identity, idx) => {
          const entry = entryOf(identity.id) ?? builtinCatalog().find(e => e.id === identity.id)!;
          const access = themeAccess(entry, ent);
          const isActive = activeId === identity.id;
          const isPreview = previewId === identity.id;
          return (
            <div key={identity.id} className={`rounded-2xl border p-3 space-y-2 ${isPreview ? 'border-[#F5C453]' : isActive ? 'border-emerald-400/70' : 'border-white/15'}`}>
              <button
                id={`ts-card-${identity.id}`}
                type="button"
                role="radio"
                aria-checked={isActive}
                aria-describedby={`ts-desc-${identity.id}`}
                tabIndex={isActive || (!activeId && idx === 0) ? 0 : -1}
                onKeyDown={e => onKey(e, idx)}
                onClick={() => preview(identity)}
                className="block w-full text-left space-y-2 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <Preview identity={identity} />
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white truncate">{identity.name}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {isActive && <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300"><Check className="w-3 h-3" aria-hidden="true" />Active</span>}
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${entry.availability === 'pro' ? 'bg-[#F5C453] text-black' : 'bg-white/10 text-white'}`}>{entry.availability === 'pro' ? 'Pro' : 'Free'}</span>
                  </span>
                </span>
                <span id={`ts-desc-${identity.id}`} className="block text-[11px] text-[#DFD0B0]/75">{identity.tagline}. {entry.description}</span>
              </button>
              {isPreview && (
                <div className="flex items-center gap-2">
                  {canApply(access) ? (
                    <button type="button" onClick={() => commit(identity)} className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-[#52673A] text-white border border-[#F5C453]/40 min-h-[40px]">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" /> Apply {identity.name}
                    </button>
                  ) : (
                    <p className="flex-1 flex items-start gap-1.5 text-[11px] text-[#DFD0B0]/85">
                      <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      {access === 'locked' ? 'This Pro theme is not part of your account.' : ent.status === 'signed-out' ? 'Sign in to check your Pro themes.' : 'Pro themes cannot be verified yet, so they stay unavailable. Free themes are unaffected.'}
                    </p>
                  )}
                  <button type="button" onClick={cancel} className="shrink-0 py-2 px-3 rounded-xl text-xs font-bold border border-white/20 text-white min-h-[40px]">Cancel</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {previewing && <p className="sr-only"><Eye aria-hidden="true" />Previewing {previewing.name}</p>}
    </section>
  );
};
