import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Trash2 } from 'lucide-react';
import { db } from '../../../utils/firebase';
import { ABOUT_US_LIMITS, SOCIAL_KEYS, loadAboutUs, saveAboutUs } from '../../aboutUs';
import { refreshConfig, showSaved } from '../../../system/configFeed';
import { useStickerUrls } from '../../../hooks/useStickerUrls';
import type { AboutUsConfig } from '../../../types/chess';
import { useCC } from '../context';
import { stickerUrlProblem } from '../../profileRules';
import { ErrorNote, SkeletonRows, describeError, useAsync, useConfirm } from '../kit';

/**
 * Content: the About Us page and the chat stickers, moved here from the old
 * Developer Settings window. Admins and developers may save (firestore.rules
 * system_configs: isDeveloper), and the rules check every About Us field.
 */
const Content: React.FC = () => (
  <>
    <div className="cc-head">
      <div><h2 tabIndex={-1}>Content</h2><p>The About Us page and the stickers players can send in chat.</p></div>
    </div>
    <div className="cc-stack">
      <AboutUsEditor />
      <StickerEditor />
    </div>
  </>
);

const SOCIAL_LABELS: Record<string, string> = { discord: 'Discord', github: 'GitHub', twitter: 'X (Twitter)', telegram: 'Telegram', youtube: 'YouTube', instagram: 'Instagram' };

const EMPTY: AboutUsConfig = { appName: 'Cheskys', tagline: '', founderNote: '', visionParagraphs: '', credits: '', announcementBanner: '', socialLinks: {} } as AboutUsConfig;

const AboutUsEditor: React.FC = () => {
  const { actor } = useCC();
  const confirm = useConfirm();
  const loaded = useAsync(loadAboutUs, []);
  const [page, setPage] = useState<AboutUsConfig | null>(null);
  // The form fills once the saved page has loaded (or starts empty when there is none).
  useEffect(() => { if (!loaded.loading && !loaded.error) setPage(loaded.data ?? EMPTY); }, [loaded.loading, loaded.error, loaded.data]);

  if (loaded.error) return <section className="cc-panel"><ErrorNote error={loaded.error} retry={loaded.reload} /></section>;
  if (!page) return <section className="cc-panel"><SkeletonRows rows={5} /></section>;

  const set = (k: keyof AboutUsConfig, v: string) => setPage({ ...page, [k]: v });
  const setLink = (k: string, v: string) => setPage({ ...page, socialLinks: { ...page.socialLinks, [k]: v } });
  const text = (k: keyof typeof ABOUT_US_LIMITS & keyof AboutUsConfig, label: string, rows = 0) => {
    const v = String(page[k] ?? '');
    const max = ABOUT_US_LIMITS[k];
    return (
      <label className="cc-label"><span>{label} <span className="faint">({v.length}/{max})</span></span>
        {rows ? <textarea className="cc-textarea" rows={rows} maxLength={max} value={v} onChange={e => set(k, e.target.value)} />
          : <input className="cc-input" maxLength={max} value={v} onChange={e => set(k, e.target.value)} />}
      </label>
    );
  };

  return (
    <section className="cc-panel" aria-labelledby="about-h">
      <h3 id="about-h" style={{ marginTop: 0 }}>About Us page</h3>
      <div className="cc-stack">
        <div className="cc-grid cc-grid-2">
          {text('appName', 'App name')}
          {text('tagline', 'Tagline')}
        </div>
        {text('announcementBanner', 'Announcement banner')}
        {text('founderNote', 'Founder note', 4)}
        {text('visionParagraphs', 'Vision', 6)}
        {text('credits', 'Credits', 2)}
      </div>
      <fieldset className="cc-grid cc-grid-2" style={{ border: 0, padding: 0, margin: '8px 0 0' }}>
        <legend className="muted" style={{ marginBottom: 6 }}>Social links</legend>
        {SOCIAL_KEYS.map(k => (
          <label key={k} className="cc-label">{SOCIAL_LABELS[k] ?? k}
            <input className="cc-input" type="url" inputMode="url" maxLength={ABOUT_US_LIMITS.link} value={page.socialLinks?.[k] ?? ''} onChange={e => setLink(k, e.target.value)} placeholder="https://…" />
          </label>
        ))}
      </fieldset>
      <div className="cc-row" style={{ marginTop: 12 }}>
        <button type="button" className="cc-btn" data-v="primary" onClick={() => confirm({
          title: 'Publish the About Us page?', confirmLabel: 'Publish',
          impact: 'Every player sees the new page the next time they open it.',
          run: async () => { const saved = await saveAboutUs(page, actor.uid); setPage(saved); refreshConfig('aboutUs'); },
          done: 'About Us page published.',
        })}>Review and publish…</button>
        <button type="button" className="cc-btn" data-v="ghost" onClick={() => setPage(loaded.data ?? EMPTY)}>Undo changes</button>
      </div>
    </section>
  );
};

const StickerEditor: React.FC = () => {
  const confirm = useConfirm();
  const { urls, loading, error } = useStickerUrls();
  const [newUrl, setNewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  // Written directly so a refused save shows an error (the shared safeSetDoc swallowed them).
  const save = async (next: string[]) => {
    await setDoc(doc(db, 'system_configs', 'stickers'), { id: 'stickers', urls: next, updatedAt: serverTimestamp() }, { merge: true });
    showSaved('stickers', { id: 'stickers', urls: next });
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = newUrl.trim();
    const p = stickerUrlProblem(url) ?? (urls.includes(url) ? 'That sticker is already in the list.' : null);
    setProblem(p ?? '');
    if (p) return;
    setBusy(true);
    try { await save([...urls, url]); setNewUrl(''); } catch (err) { setProblem(describeError(err)); } finally { setBusy(false); }
  };

  return (
    <section className="cc-panel" aria-labelledby="stickers-h">
      <h3 id="stickers-h" style={{ marginTop: 0 }}>Chat stickers</h3>
      <p className="muted" style={{ marginTop: 0 }}>Pictures players can send in the chat during a game. Use https images you are allowed to share.</p>
      {(problem || error) && <div className="cc-note" data-tone="danger" role="alert" style={{ marginBottom: 8 }}>{problem || error}</div>}
      <form className="cc-row" onSubmit={add}>
        <input className="cc-input" style={{ flex: 1, minWidth: 200 }} type="url" inputMode="url" value={newUrl} onChange={e => setNewUrl(e.target.value)} placeholder="https://example.com/sticker.png" aria-label="Sticker image address" />
        <button type="submit" className="cc-btn" data-v="primary" disabled={busy || !newUrl.trim()}>Add sticker</button>
      </form>
      {loading ? <SkeletonRows rows={2} /> : !urls.length ? <p className="muted">No stickers yet.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 10 }}>
          {urls.map(url => (
            <li key={url} style={{ border: '1px solid var(--cc-line)', borderRadius: 10, padding: 6, display: 'grid', gap: 6, justifyItems: 'center' }}>
              <img src={url} alt="" width={64} height={64} style={{ objectFit: 'contain' }} loading="lazy" referrerPolicy="no-referrer" />
              <button type="button" className="cc-btn" data-size="sm" data-v="ghost" aria-label="Remove this sticker" disabled={busy} onClick={() => confirm({
                title: 'Remove this sticker?', confirmLabel: 'Remove', impact: 'Players can no longer send it, and it disappears from messages already sent.',
                run: () => save(urls.filter(u => u !== url)), done: 'Sticker removed.',
              })}><Trash2 size={14} /> Remove</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default Content;
