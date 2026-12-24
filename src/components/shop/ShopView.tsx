/**
 * The Shop: every look in CHESKYS in one place. Included looks (boards, piece sets, rooms,
 * effects, free themes) are free for everyone and equipped straight into settings; sold
 * items are bought with KÛRO through the game server, which decides the price, checks the
 * balance and records the purchase. Nothing here is counted as bought until the server says so.
 */
import { defaultRoom } from '../spatial/worldRooms';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import {
  Check, Coins, Crown, GraduationCap, History, Lock, Package, Search, ShoppingBag, Swords, X,
} from 'lucide-react';
import type { AppSettings } from '../../types/chess';
import { ChessBoard } from '../ChessBoard';
import { ChessPiece } from '../ChessPiece';
import { Thumb } from './ShopThumb';
import { PreviewSettingsProvider } from '../../context/SettingsContext';
import { preloadSpatialBoard } from '../BoardViewToggle';
import { isLookLocked } from '../../themes/lookLock';
import { commitTheme, previewTheme, restoreTheme, themeById, themePatch } from '../../themes/resolver';
import { getActiveThemeId, PRESET_THEMES } from '../../utils/themePresets';
import { IDENTITIES } from '../../themes/registry';
import { ENTITLEMENTS_CHANGED } from '../../themes/useThemeEntitlements';
import { CURRENCY, DAILY_PLAY_CAP, DAILY_QUIZ_CAP, KURO_PACKS, PLAY_REWARD, formatPrice, isEquipCategory, lessonReward, levelReward, type ShopCategory } from '../../academy/economy';
import { academyApi, type LedgerEntry } from '../../academy/client';
import { lessonById } from '../../academy/curriculum';
import { useDialogRef } from '../../system/useDialogRef';
import { COLLECTIONS, PRODUCTS, SECTIONS, productById, type CollectionId, type Product, type ShopSection } from '../../shop/catalog';
import { announceKuroChange } from '../../shop/useKuroBalance';
import { shopApi, ShopApiError, type PriceInfo, type ShopCatalog, type ShopSummary } from '../../shop/client';

const SpatialBoard = React.lazy(() => preloadSpatialBoard().then(m => ({ default: m.SpatialBoard })));

const PREVIEW_FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5';
const RARITY_LABEL = { standard: 'Standard', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' } as const;
const COMPAT_LABEL = { '2d': '2D board', '3d': '3D board', app: 'Whole app', academy: 'Academy card' } as const;

type Tab = 'store' | 'inventory' | 'history';
type Filter = 'featured' | ShopSection | 'collections' | 'pro';
type Mode = 'loading' | 'server' | 'guest' | 'offline';

interface ShopViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenPro?: () => void;
  /** Opens another part of the app (the Academy, online play, sign-in). */
  onNavigate?: (where: 'academy' | 'multiplayer' | 'login') => void;
}

export const ShopView: React.FC<ShopViewProps> = ({ settings, onUpdateSettings, onOpenPro, onNavigate }) => {
  const [mode, setMode] = useState<Mode>('loading');
  const [summary, setSummary] = useState<ShopSummary | null>(null);
  const [catalog, setCatalog] = useState<ShopCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('store');
  const [filter, setFilter] = useState<Filter>('featured');
  const [collection, setCollection] = useState<CollectionId | null>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirm, setConfirm] = useState<Product | null>(null);
  const [packsOpen, setPacksOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'right' | 'wrong'; text: string } | null>(null);
  const [themeTick, setThemeTick] = useState(0);

  const refreshMe = useCallback(async () => {
    try {
      setSummary(await shopApi.me());
      setMode('server');
    } catch (e) {
      setMode(e instanceof ShopApiError && e.status === 401 ? 'guest' : 'offline');
    }
  }, []);
  const refreshCatalog = useCallback(async () => {
    try {
      setCatalog(await shopApi.catalog());
      setCatalogError(null);
    } catch (e) {
      setCatalogError((e as Error).message);
    }
  }, []);
  useEffect(() => { void refreshMe(); void refreshCatalog(); }, [refreshMe, refreshCatalog]);
  // A theme preview never outlives the page.
  useEffect(() => () => { restoreTheme(); }, []);

  const earns = mode === 'server';
  const owned = useMemo(() => new Set(summary?.owned ?? []), [summary]);
  const priceOf = (p: Product): PriceInfo | null => (p.access === 'sold' ? catalog?.prices[p.id] ?? null : null);
  const mastered = (level: number | undefined) => level === undefined || !!summary?.mastery[level]?.mastered;

  /** Whether an item is the one in use right now. */
  const inUse = (p: Product): boolean => {
    void themeTick;
    switch (p.kind) {
      case 'board': return settings.boardTheme === p.value;
      case 'pieces': return settings.pieceTheme === p.value;
      case 'room': return (settings.spatialRoom ?? defaultRoom(settings.pieceTheme, settings.boardTheme)) === p.value;
      case 'checkmate': return (settings.checkmateStyle ?? 'random') === p.value;
      case 'fx': return p.value === 'celebrationConfetti' ? !!settings.celebrationConfetti : settings[p.value as 'fxCaptures'] !== false;
      case 'theme': case 'identity': return (settings.uiThemeId ?? getActiveThemeId()) === p.value;
      default: return summary?.equipped[p.kind as ShopCategory] === p.id;
    }
  };
  const isOwned = (p: Product) => p.access === 'included' || owned.has(p.id);

  // ---------- what the grid shows ----------
  const featured = useMemo(() => (catalog?.featured ?? []).map(productById).filter((p): p is Product => !!p), [catalog]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list: Product[];
    if (filter === 'featured') list = featured.length ? featured : PRODUCTS.filter(p => p.access === 'sold').slice(0, 6);
    else if (filter === 'collections') list = collection ? PRODUCTS.filter(p => p.collection === collection) : [];
    else if (filter === 'pro') list = [];
    else list = PRODUCTS.filter(p => p.section === filter);
    if (q) list = (filter === 'featured' ? PRODUCTS : list).filter(p => `${p.name} ${p.description}`.toLowerCase().includes(q));
    return list;
  }, [filter, collection, query, featured]);
  const selected = (selectedId && productById(selectedId)) || visible[0] || null;

  const select = (p: Product) => {
    restoreTheme();
    setSelectedId(p.id);
    setSheetOpen(true);
    setNotice(null);
  };

  // ---------- actions ----------
  const act = async (key: string, run: () => Promise<string>) => {
    setBusy(key); setNotice(null);
    try { setNotice({ kind: 'right', text: await run() }); }
    catch (e) { setNotice({ kind: 'wrong', text: (e as Error).message }); }
    finally { setBusy(null); }
  };

  const equip = (p: Product) => act(`equip-${p.id}`, async () => {
    const on = inUse(p);
    if (isLookLocked() && ['board', 'pieces', 'room', 'theme', 'identity'].includes(p.kind)) throw new Error('Finish your game first. Then you can change your theme and board.');
    switch (p.kind) {
      case 'board': onUpdateSettings({ boardTheme: p.value as AppSettings['boardTheme'] }); break;
      case 'pieces': onUpdateSettings({ pieceTheme: p.value as AppSettings['pieceTheme'] }); break;
      case 'room': onUpdateSettings({ spatialRoom: p.value as AppSettings['spatialRoom'] }); break;
      case 'checkmate': onUpdateSettings({ checkmateStyle: p.value as AppSettings['checkmateStyle'] }); break;
      case 'fx': onUpdateSettings({ [p.value]: !on } as Partial<AppSettings>); return `${p.name} ${on ? 'off' : 'on'}.`;
      case 'theme': case 'identity':
        restoreTheme();
        onUpdateSettings(commitTheme(p.value));
        setThemeTick(t => t + 1);
        break;
      default: {
        if (!isEquipCategory(p.kind)) throw new Error('This item cannot be equipped.');
        await shopApi.equip(p.kind, on ? null : p.id);
        await refreshMe();
        return on ? `${p.name} removed.` : `${p.name} equipped.`;
      }
    }
    return `${p.name} is now in use.`;
  });

  const buy = async (p: Product, expected: number) => {
    setBusy(`buy-${p.id}`); setNotice(null);
    try {
      const r = await shopApi.buy(p.id, expected);
      await refreshMe();
      announceKuroChange();
      if (p.kind === 'theme' || p.kind === 'identity') window.dispatchEvent(new Event(ENTITLEMENTS_CHANGED));
      setConfirm(null);
      setNotice({ kind: 'right', text: r.already ? `You already own ${p.name}. Nothing was charged.` : `${p.name} is yours. ${r.price} ${CURRENCY} spent.` });
    } catch (e) {
      const err = e as ShopApiError;
      if (err.status === 409 || err.status === 410) await refreshCatalog();
      if (err.status !== 409) setConfirm(null);
      setNotice({ kind: 'wrong', text: err.status === 0 ? `${err.message} If you were charged, the item will show in your inventory.` : err.message });
      if (err.status === 0) void refreshMe();
    } finally {
      setBusy(null);
    }
  };

  const checkout = (packId: string) => act(`pack-${packId}`, async () => {
    const { url } = await academyApi.checkout(packId);
    window.location.assign(url);
    return 'Opening the secure payment page…';
  });

  // ---------- layout ----------
  const filters: { id: Filter; label: string }[] = [
    { id: 'featured', label: 'Featured' },
    ...SECTIONS.map(s => ({ id: s.id as Filter, label: s.label })),
    { id: 'collections', label: 'Collections' },
    { id: 'pro', label: 'PRO' },
  ];
  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'store', label: 'Store', icon: ShoppingBag },
    { id: 'inventory', label: 'My inventory', icon: Package },
    { id: 'history', label: 'Purchase history', icon: History },
  ];

  return (
    <div className="academy shop relative w-full max-w-[1280px] mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-28 lg:pb-8" data-testid="shop">
      <header className="flex flex-wrap items-end gap-4 mb-4">
        <div className="min-w-0 basis-full md:basis-0 md:flex-1">
          <div className="academy-kicker">CHESKYS Shop</div>
          <h1 className="academy-display text-3xl sm:text-5xl mt-1">Customize. Collect. Enjoy.</h1>
          <p className="academy-muted mt-2 max-w-2xl text-sm sm:text-base">Boards, pieces, rooms, effects and styles. Everything here changes how CHESKYS looks, never how a game is played.</p>
        </div>
        <div className="academy-surface px-4 py-3 flex items-center gap-3 w-full md:w-auto" aria-label="Your balance">
          <Coins className="w-5 h-5 text-[var(--ac-gold)]" aria-hidden />
          {mode === 'server' && summary ? (
            <span data-testid="shop-balance"><span className="academy-display text-2xl">{summary.kuro.toLocaleString()}</span> <span className="academy-kicker">{CURRENCY}</span></span>
          ) : mode === 'loading' ? <span className="academy-muted text-sm">Loading…</span>
            : mode === 'guest' ? <span className="text-sm">Sign in to buy</span>
            : <span className="text-sm academy-muted">{CURRENCY} unavailable</span>}
          {(earns || mode === 'guest') && <button type="button" className="academy-btn academy-btn--gold !min-h-[36px] ms-auto md:ms-0" onClick={() => setPacksOpen(true)} data-testid="shop-get-kuro">{earns ? `Get ${CURRENCY}` : `Earn ${CURRENCY}`}</button>}
        </div>
      </header>

      <div role="tablist" aria-label="Shop" className="flex gap-1 border-b border-[var(--ac-steel)] mb-4 overflow-x-auto">
        {tabs.map(t => (
          <button key={t.id} type="button" role="tab" id={`shop-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`shop-panel-${t.id}`}
            className="academy-tab flex items-center gap-2 whitespace-nowrap" onClick={() => { setTab(t.id); setSheetOpen(false); restoreTheme(); setNotice(null); }}>
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>

      {notice && <p role="status" className={`academy-note academy-note--${notice.kind} text-sm mb-4`} data-testid="shop-notice">{notice.text}</p>}
      {catalogError && tab === 'store' && (
        <p className="academy-note academy-note--wrong text-sm mb-4">Prices could not be loaded: {catalogError} <button type="button" className="underline" onClick={() => void refreshCatalog()}>Try again</button></p>
      )}

      {tab === 'store' && (
        <section role="tabpanel" id="shop-panel-store" aria-labelledby="shop-tab-store">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center mb-4">
            <div role="group" aria-label="Categories" className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 flex-1">
              {filters.map(f => (
                <button key={f.id} type="button" aria-pressed={filter === f.id}
                  className={`academy-btn !min-h-[40px] shrink-0 whitespace-nowrap ${filter === f.id ? 'academy-btn--primary' : ''}`}
                  onClick={() => { setFilter(f.id); setCollection(null); setSelectedId(null); setSheetOpen(false); restoreTheme(); }}
                  data-testid={`shop-filter-${f.id}`}>{f.label}</button>
              ))}
            </div>
            <label className="relative sm:w-64">
              <span className="sr-only">Search the shop</span>
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 academy-muted" aria-hidden />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-[6px] bg-[var(--ac-night)] border border-[var(--ac-steel)] text-sm focus:outline-none focus:border-[var(--ac-blue)]" data-testid="shop-search" />
            </label>
          </div>

          {filter === 'pro' ? (
            <ProCard onOpenPro={onOpenPro} />
          ) : filter === 'collections' && !collection && !query ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {COLLECTIONS.map(c => {
                const items = PRODUCTS.filter(p => p.collection === c.id);
                return (
                  <button key={c.id} type="button" className="academy-surface shop-card p-4 flex flex-col gap-2" onClick={() => setCollection(c.id)} data-testid={`shop-collection-${c.id}`}>
                    <div className="flex gap-1" aria-hidden>{items.slice(0, 5).map(p => <Thumb key={p.id} p={p} small />)}</div>
                    <div className="academy-display text-xl">{c.name}</div>
                    <div className="academy-muted text-sm">{c.blurb}</div>
                    <div className="academy-muted text-xs mt-auto">{items.length} items</div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
              <div className="min-w-0">
                {filter === 'collections' && collection && (
                  <div className="flex items-center gap-3 mb-3">
                    <button type="button" className="academy-btn !min-h-[36px]" onClick={() => setCollection(null)}>All collections</button>
                    <h2 className="academy-display text-2xl">{COLLECTIONS.find(c => c.id === collection)?.name}</h2>
                  </div>
                )}
                {filter !== 'featured' && filter !== 'collections' && !query && (
                  <p className="academy-muted text-sm mb-3">{SECTIONS.find(s => s.id === filter)?.blurb}</p>
                )}
                {visible.length === 0 ? (
                  <p className="academy-muted text-sm py-8 text-center">Nothing matches “{query}”.</p>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3" data-testid="shop-grid">
                    {visible.map(p => (
                      <ProductCard key={p.id} p={p} price={priceOf(p)} owned={isOwned(p)} inUse={inUse(p)} selected={selected?.id === p.id} onSelect={() => select(p)} />
                    ))}
                  </div>
                )}
                {filter === 'featured' && !query && <div className="mt-5"><ProCard onOpenPro={onOpenPro} compact /></div>}
              </div>
              {selected && (
                <aside aria-label="Product details"
                  className={`${sheetOpen ? 'fixed inset-0 z-[90] overflow-y-auto bg-[var(--ac-night)] p-3 pb-8' : 'hidden'} lg:block lg:inset-auto lg:z-auto lg:bg-transparent lg:p-0 lg:pb-0 lg:sticky lg:top-4`}>
                  <ProductDetail
                    key={selected.id} p={selected} settings={settings} price={priceOf(selected)} owned={isOwned(selected)} inUse={inUse(selected)}
                    mode={mode} balance={summary?.kuro ?? 0} levelOk={mastered(selected.requiresLevel)} busy={busy}
                    onClose={() => { setSheetOpen(false); restoreTheme(); }}
                    onBuy={() => setConfirm(selected)} onEquip={() => equip(selected)}
                    onRelated={select}
                  />
                </aside>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'inventory' && (
        <section role="tabpanel" id="shop-panel-inventory" aria-labelledby="shop-tab-inventory">
          <Inventory
            mode={mode} summary={summary} settings={settings} inUse={inUse} busy={busy} onEquip={equip}
            onBrowse={() => setTab('store')}
          />
        </section>
      )}

      {tab === 'history' && (
        <section role="tabpanel" id="shop-panel-history" aria-labelledby="shop-tab-history">
          <PurchaseHistory mode={mode} />
        </section>
      )}

      {confirm && (
        <ConfirmPurchase
          p={confirm} price={priceOf(confirm)} balance={summary?.kuro ?? 0} busy={busy === `buy-${confirm.id}`}
          error={notice?.kind === 'wrong' ? notice.text : null}
          onCancel={() => { setConfirm(null); setNotice(null); }}
          onConfirm={expected => buy(confirm, expected)}
        />
      )}
      {packsOpen && <PacksDialog busy={busy} signedIn={mode === 'server'} onClose={() => setPacksOpen(false)} onPick={checkout} onGo={onNavigate} />}
    </div>
  );
};

/* ------------------------------------------------------------------ */

function ProductCard({ p, price, owned, inUse, selected, onSelect }: { p: Product; price: PriceInfo | null; owned: boolean; inUse: boolean; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onSelect} className="academy-surface shop-card p-3 flex flex-col gap-2 min-w-0" data-testid={`shop-card-${p.id}`}>
      <Thumb p={p} />
      <div className="min-w-0">
        <div className="font-semibold text-sm leading-tight truncate">{p.name}</div>
        <div className="academy-muted text-xs">{p.access === 'sold' ? RARITY_LABEL[p.rarity] : SECTIONS.find(s => s.id === p.section)?.label}</div>
      </div>
      <div className="flex items-center gap-1.5 mt-auto flex-wrap">
        {inUse ? <span className="academy-chip"><Check className="w-3 h-3" /> In use</span>
          : owned && p.access === 'sold' ? <span className="academy-chip"><Check className="w-3 h-3" /> Owned</span>
          : p.access === 'included' ? <span className="academy-chip">Included</span>
          : price && !price.available ? <span className="academy-chip">Unavailable</span>
          : <PriceTag price={price} fallback={p.price} />}
      </div>
    </button>
  );
}

function PriceTag({ price, fallback }: { price: PriceInfo | null; fallback: number }) {
  const shown = price?.price ?? fallback;
  return (
    <span className="academy-chip academy-chip--gold">
      <Coins className="w-3 h-3" aria-hidden /> {shown.toLocaleString()}
      {price?.onSale && <s className="academy-muted ml-1">{price.regular}</s>}
      <span className="sr-only"> {CURRENCY}{price?.onSale ? `, on sale from ${price.regular}` : ''}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */

function ProductDetail({ p, settings, price, owned, inUse, mode, balance, levelOk, busy, onClose, onBuy, onEquip, onRelated }: {
  p: Product; settings: AppSettings; price: PriceInfo | null; owned: boolean; inUse: boolean; mode: Mode; balance: number; levelOk: boolean; busy: string | null;
  onClose: () => void; onBuy: () => void; onEquip: () => void; onRelated: (p: Product) => void;
}) {
  const canBoard = p.kind === 'board' || p.kind === 'pieces' || p.kind === 'room' || p.kind === 'theme' || p.kind === 'identity';
  const [view, setView] = useState<'2d' | '3d'>(p.kind === 'room' ? '3d' : '2d');
  const [previewing, setPreviewing] = useState(false);
  const game = useMemo(() => new Chess(PREVIEW_FEN), []);
  const isTheme = p.kind === 'theme' || p.kind === 'identity';
  const themeLook = isTheme ? themePatch(themeById(p.value)) : null;
  const boardTheme = (p.kind === 'board' ? p.value : themeLook?.boardTheme ?? settings.boardTheme) as AppSettings['boardTheme'];
  const pieceTheme = (p.kind === 'pieces' ? p.value : themeLook?.pieceTheme ?? settings.pieceTheme) as AppSettings['pieceTheme'];
  const overrides: Partial<AppSettings> = { boardTheme, pieceTheme, boardView: view, ...(p.kind === 'room' ? { spatialRoom: p.value as AppSettings['spatialRoom'] } : {}) };
  const related = useMemo(() => PRODUCTS.filter(x => x.id !== p.id && (p.collection ? x.collection === p.collection : x.section === p.section)).slice(0, 4), [p]);
  const price_ = price?.price ?? p.price;
  const unavailable = p.access === 'sold' && price !== null && !price.available;
  const togglePreview = () => {
    if (previewing) { restoreTheme(); setPreviewing(false); }
    else { previewTheme(themeById(p.value)); setPreviewing(true); }
  };
  useEffect(() => () => { if (isTheme) restoreTheme(); }, [isTheme]);

  return (
    <div className="academy-surface p-4 flex flex-col gap-3" data-testid="shop-detail">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="academy-kicker">{p.access === 'sold' ? RARITY_LABEL[p.rarity] : 'Included with CHESKYS'}</div>
          <h2 className="academy-display text-2xl mt-0.5">{p.name}</h2>
        </div>
        <button type="button" className="academy-btn !min-h-[40px] !px-2 lg:hidden" onClick={onClose} aria-label="Close details"><X className="w-5 h-5" /></button>
      </div>

      {canBoard ? (
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="academy-kicker">Preview on board</span>
            <div role="group" aria-label="Board view" className="flex gap-1">
              {(['2d', '3d'] as const).map(v => (
                <button key={v} type="button" aria-pressed={view === v} className={`academy-btn !min-h-[32px] !px-3 text-xs ${view === v ? 'academy-btn--primary' : ''}`}
                  onClick={() => setView(v)} disabled={p.kind === 'room' && v === '2d'}>{v.toUpperCase()}</button>
              ))}
            </div>
          </div>
          <PreviewSettingsProvider overrides={overrides}>
            {view === '3d' ? (
              <Suspense fallback={<div className="w-full aspect-[4/3] rounded-[6px] bg-[var(--ac-night)]" aria-busy="true" />}>
                <div className="w-full aspect-[4/3] rounded-[6px] overflow-hidden" data-testid="shop-preview-3d">
                  <SpatialBoard game={game} isFlipped={false} boardTheme={boardTheme} lastMove={null} onMove={() => {}} disabled showLegalMoves={false} highlightLastMove={false} bare />
                </div>
              </Suspense>
            ) : (
              <div data-testid="shop-preview-2d">
                <ChessBoard game={game} isFlipped={false} boardTheme={boardTheme} pieceTheme={pieceTheme} showCoordinates={false} highlightLastMove={false} showLegalMoves={false} onMove={() => false} disabled allowSpatial={false} />
              </div>
            )}
          </PreviewSettingsProvider>
          <p className="academy-muted text-xs mt-2">A preview only: your settings and any game in progress are not changed.</p>
        </div>
      ) : (
        <div className="w-full max-w-[240px] mx-auto"><Thumb p={p} /></div>
      )}

      <p className="text-sm">{p.description}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="academy-muted">Works with</dt><dd>{p.compatibility.map(c => COMPAT_LABEL[c]).join(', ')}</dd>
        <dt className="academy-muted">Ownership</dt><dd>{p.access === 'included' ? 'Free for every player' : 'Permanent. Bought once, kept on every device.'}</dd>
        {p.collection && <><dt className="academy-muted">Collection</dt><dd>{COLLECTIONS.find(c => c.id === p.collection)?.name}</dd></>}
        {p.requiresLevel !== undefined && <><dt className="academy-muted">Unlock</dt><dd>Master Academy level {p.requiresLevel}</dd></>}
      </dl>

      {isTheme && !inUse && (
        <button type="button" className="academy-btn" aria-pressed={previewing} onClick={togglePreview} data-testid="shop-preview-theme">
          {previewing ? 'End preview' : 'Preview this theme on the app'}
        </button>
      )}

      <hr className="academy-rule" />
      {p.access === 'sold' && !owned ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline gap-2">
            <Coins className="w-4 h-4 text-[var(--ac-gold)] self-center" aria-hidden />
            <span className="academy-display text-3xl">{price_.toLocaleString()}</span>
            <span className="academy-kicker">{CURRENCY}</span>
            {price?.onSale && <span className="academy-muted text-sm"><s>{price.regular}</s> · sale ends {new Date(price.saleEndsAt!).toLocaleDateString()}</span>}
          </div>
          {mode === 'guest' ? <p className="academy-note text-sm">Sign in to buy with {CURRENCY}.</p>
            : mode === 'offline' ? <p className="academy-note text-sm">Buying is not available on this server right now.</p>
            : unavailable ? <p className="academy-note text-sm">This item is not on sale right now.</p>
            : !levelOk ? <p className="academy-note text-sm"><Lock className="w-3.5 h-3.5 inline mr-1" />Master Academy level {p.requiresLevel} to unlock it.</p>
            : balance < price_ ? <p className="academy-note text-sm">You need {(price_ - balance).toLocaleString()} more {CURRENCY}.</p> : null}
          <button type="button" className="academy-btn academy-btn--ivory w-full !min-h-[46px] font-semibold"
            disabled={mode !== 'server' || unavailable || !levelOk || balance < price_ || !price || busy === `buy-${p.id}`}
            onClick={onBuy} data-testid="shop-purchase">Purchase</button>
          <p className="academy-muted text-xs text-center">Checked and recorded by the CHESKYS server · added to your inventory at once</p>
        </div>
      ) : (
        <button type="button" className={`academy-btn w-full !min-h-[46px] font-semibold ${inUse ? '' : 'academy-btn--primary'}`}
          disabled={busy === `equip-${p.id}` || (inUse && !(p.kind === 'fx' || isEquipCategory(p.kind))) || (p.access === 'sold' && isEquipCategory(p.kind) && mode !== 'server')}
          onClick={onEquip} data-testid="shop-equip">
          {inUse ? (p.kind === 'fx' ? 'Turn off' : isEquipCategory(p.kind) ? 'Unequip' : 'In use') : p.kind === 'fx' ? 'Turn on' : 'Equip'}
        </button>
      )}

      {related.length > 0 && (
        <div>
          <div className="academy-kicker mb-2">{p.collection ? 'More from this collection' : 'Related'}</div>
          <div className="grid grid-cols-4 gap-2">
            {related.map(r => (
              <button key={r.id} type="button" className="shop-card rounded-[4px] flex flex-col gap-1 min-w-0" onClick={() => onRelated(r)} aria-label={r.name}>
                <Thumb p={r} />
                <span className="text-[11px] truncate">{r.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ConfirmPurchase({ p, price, balance, busy, error, onCancel, onConfirm }: {
  p: Product; price: PriceInfo | null; balance: number; busy: boolean; error: string | null; onCancel: () => void; onConfirm: (expected: number) => void;
}) {
  const ref = useDialogRef<HTMLDivElement>(busy ? null : onCancel);
  const cost = price?.price ?? p.price;
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="shop-confirm-title" className="academy shop academy-surface w-full max-w-sm p-5 flex flex-col gap-3" data-testid="shop-confirm">
        <h2 id="shop-confirm-title" className="academy-display text-2xl">Buy {p.name}?</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
          <dt className="academy-muted">Price</dt><dd className="text-right font-semibold" data-testid="shop-confirm-price">{cost.toLocaleString()} {CURRENCY}</dd>
          <dt className="academy-muted">Your balance</dt><dd className="text-right">{balance.toLocaleString()} {CURRENCY}</dd>
          <dt className="academy-muted border-t border-[var(--ac-steel)] pt-1.5">After buying</dt><dd className="text-right border-t border-[var(--ac-steel)] pt-1.5" data-testid="shop-confirm-after">{(balance - cost).toLocaleString()} {CURRENCY}</dd>
        </dl>
        <p className="academy-muted text-xs">A permanent item. It is yours on every device as soon as the server confirms the purchase.</p>
        {error && <p role="alert" className="academy-note academy-note--wrong text-sm">{error}</p>}
        <div className="flex gap-2 justify-end mt-1">
          <button type="button" className="academy-btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="academy-btn academy-btn--ivory font-semibold" onClick={() => onConfirm(cost)} disabled={busy || !price || balance < cost} data-testid="shop-confirm-buy">
            {busy ? 'Buying…' : `Buy for ${cost.toLocaleString()}`}
          </button>
        </div>
      </div>
    </div>
  , document.body);
}

/** How to get KÛRO: the free ways first (with a button to each), money packs only when switched on. */
function PacksDialog({ busy, signedIn, onClose, onPick, onGo }: {
  busy: string | null; signedIn: boolean; onClose: () => void; onPick: (id: string) => void;
  onGo?: (where: 'academy' | 'multiplayer' | 'login') => void;
}) {
  const ref = useDialogRef<HTMLDivElement>(onClose);
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    academyApi.topupStatus().then(r => { if (alive) setOn(!!r.enabled); }).catch(() => { if (alive) setOn(false); });
    return () => { alive = false; };
  }, []);
  const go = (where: 'academy' | 'multiplayer' | 'login') => { onClose(); onGo?.(where); };
  const ways: { icon: React.ReactNode; title: string; detail: string; action: string; where: 'academy' | 'multiplayer' }[] = [
    { icon: <GraduationCap className="w-5 h-5" />, title: 'Learn in the Academy', where: 'academy', action: 'Open Academy',
      detail: `${lessonReward(0)}–${lessonReward(10)} per lesson, ${levelReward(0)}–${levelReward(10)} per level, and 1–4 per new correct quiz answer (up to ${DAILY_QUIZ_CAP} a day).` },
    { icon: <Swords className="w-5 h-5" />, title: 'Play rated online games', where: 'multiplayer', action: 'Play online',
      detail: `+${PLAY_REWARD.win} for a win and +${PLAY_REWARD.draw} for a draw (up to ${DAILY_PLAY_CAP} a day).` },
  ];
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="shop-packs-title" className="academy shop academy-surface w-full max-w-md p-5 flex flex-col gap-4 max-h-[90vh] overflow-y-auto" data-testid="shop-packs">
        <div className="flex items-center">
          <h2 id="shop-packs-title" className="academy-display text-2xl flex-1">Get {CURRENCY}</h2>
          <button type="button" className="academy-btn !min-h-[36px] !px-2" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div>
          <div className="academy-kicker mb-2">Earn for free</div>
          <ul className="flex flex-col gap-2">
            {ways.map(w => (
              <li key={w.where} className="academy-surface academy-surface--deep p-3 flex items-start gap-3" data-testid={`shop-earn-${w.where}`}>
                <span className="text-[var(--ac-gold)] mt-0.5" aria-hidden>{w.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm">{w.title}</div>
                  <p className="academy-muted text-xs mt-0.5">{w.detail}</p>
                </div>
                {signedIn && onGo && <button type="button" className="academy-btn academy-btn--gold !min-h-[36px] shrink-0 text-sm" onClick={() => go(w.where)}>{w.action}</button>}
              </li>
            ))}
          </ul>
          {!signedIn && (
            <div className="flex items-center gap-3 mt-3">
              <p className="academy-muted text-xs flex-1">Sign in to start earning. Your {CURRENCY} is saved to your account.</p>
              {onGo && <button type="button" className="academy-btn academy-btn--ivory !min-h-[36px] shrink-0 text-sm" onClick={() => go('login')} data-testid="shop-earn-signin">Sign in</button>}
            </div>
          )}
        </div>
        {on && signedIn && (
          <div>
            <div className="academy-kicker mb-2">Or buy a pack</div>
            {KURO_PACKS.map(p => (
              <div key={p.id} className="flex items-center gap-2 py-1">
                <Coins className="w-4 h-4 text-[var(--ac-gold)]" aria-hidden />
                <span className="font-semibold">{p.kuro.toLocaleString()}</span>
                <span className="academy-muted text-xs">{p.label}</span>
                <button type="button" className="academy-btn academy-btn--ivory ml-auto !min-h-[40px]" disabled={busy === `pack-${p.id}`} onClick={() => onPick(p.id)}>{formatPrice(p.priceCents, p.currency)}</button>
              </div>
            ))}
            <p className="academy-muted text-xs mt-1">Paid securely on Stripe. The {CURRENCY} is added when Stripe confirms the payment.</p>
          </div>
        )}
      </div>
    </div>
  , document.body);
}

function ProCard({ onOpenPro, compact }: { onOpenPro?: () => void; compact?: boolean }) {
  return (
    <div className={`academy-surface p-5 flex ${compact ? 'flex-col sm:flex-row sm:items-center' : 'flex-col'} gap-3`} data-testid="shop-pro">
      <Crown className="w-8 h-8 text-[var(--ac-gold)] shrink-0" aria-hidden />
      <div className="flex-1">
        <div className="academy-kicker">Membership</div>
        <h2 className="academy-display text-2xl">CHESKYS PRO</h2>
        <p className="academy-muted text-sm mt-1">A subscription, paid separately from {CURRENCY}. PRO adds comfort and looks. It never gives an advantage in a game.</p>
      </div>
      {onOpenPro ? <button type="button" className="academy-btn academy-btn--gold" onClick={onOpenPro}>See PRO</button>
        : <span className="academy-muted text-sm">PRO is not available here.</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Inventory({ mode, summary, settings, inUse, busy, onEquip, onBrowse }: {
  mode: Mode; summary: ShopSummary | null; settings: AppSettings; inUse: (p: Product) => boolean; busy: string | null;
  onEquip: (p: Product) => void; onBrowse: () => void;
}) {
  const [section, setSection] = useState<ShopSection | 'all' | 'equipped'>('all');
  const [q, setQ] = useState('');
  void settings;
  const bought = (summary?.owned ?? []).map(productById).filter((p): p is Product => !!p);
  const inUseIncluded = PRODUCTS.filter(p => p.access === 'included' && inUse(p) && p.kind !== 'fx');
  const all = [...bought, ...inUseIncluded];
  const shown = all
    .filter(p => section === 'all' || (section === 'equipped' ? inUse(p) : p.section === section))
    .filter(p => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="flex flex-col gap-4">
      {mode === 'guest' && <p className="academy-note text-sm">Sign in to see what you own. Your purchases are kept by the server and come back on every device.</p>}
      {mode === 'offline' && <p className="academy-note text-sm">Your purchases could not be loaded right now.</p>}
      <div className="flex flex-col sm:flex-row gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="academy-muted">Show</span>
          <select value={section} onChange={e => setSection(e.target.value as typeof section)} className="min-h-[40px] rounded-[6px] bg-[var(--ac-night)] border border-[var(--ac-steel)] px-2" data-testid="inventory-filter">
            <option value="all">Everything</option>
            <option value="equipped">In use</option>
            {SECTIONS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label className="relative sm:w-64">
          <span className="sr-only">Search your inventory</span>
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 academy-muted" aria-hidden />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search" className="w-full min-h-[40px] pl-9 pr-3 rounded-[6px] bg-[var(--ac-night)] border border-[var(--ac-steel)] text-sm" />
        </label>
      </div>
      {shown.length === 0 ? (
        <div className="academy-surface p-6 text-center flex flex-col items-center gap-3">
          <p className="academy-muted text-sm">{bought.length === 0 ? 'You have not bought anything yet.' : 'Nothing matches.'}</p>
          <button type="button" className="academy-btn academy-btn--primary" onClick={onBrowse}>Browse the store</button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" data-testid="inventory-list">
          {shown.map(p => {
            const on = inUse(p);
            const at = summary?.acquired?.[p.id];
            const equipable = p.kind === 'theme' || p.kind === 'identity' || isEquipCategory(p.kind) || p.access === 'included';
            return (
              <li key={p.id} className="academy-surface p-3 flex gap-3 items-center" data-testid={`inventory-${p.id}`}>
                <Thumb p={p} small />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm truncate">{p.name}</div>
                  <div className="academy-muted text-xs">
                    {p.access === 'included' ? 'Included' : at ? `Bought ${new Date(at).toLocaleDateString()}` : 'Owned'} · {p.compatibility.map(c => COMPAT_LABEL[c]).join(', ')}
                  </div>
                </div>
                {equipable && (
                  <button type="button" className={`academy-btn !min-h-[40px] ${on ? '' : 'academy-btn--primary'}`}
                    disabled={busy === `equip-${p.id}` || (on && !isEquipCategory(p.kind))}
                    onClick={() => onEquip(p)}>{on ? (isEquipCategory(p.kind) ? 'Unequip' : 'In use') : 'Equip'}</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PurchaseHistory({ mode }: { mode: Mode }) {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const loading = useRef(false);
  const load = useCallback(async (before?: number) => {
    if (loading.current) return;
    loading.current = true;
    try {
      const r = await shopApi.history(before);
      setEntries(prev => (before ? [...prev, ...r.entries] : r.entries));
      setMore(r.more);
      setState('ready');
    } catch (e) {
      setError((e as Error).message);
      setState('error');
    } finally {
      loading.current = false;
    }
  }, []);
  useEffect(() => { if (mode === 'server') void load(); }, [mode, load]);

  if (mode === 'guest') return <p className="academy-note text-sm">Sign in to see your history.</p>;
  if (mode === 'offline') return <p className="academy-note text-sm">Your history could not be loaded right now.</p>;
  if (state === 'loading') return <p className="academy-muted text-sm">Loading…</p>;
  if (state === 'error') return <p className="academy-note academy-note--wrong text-sm">{error} <button type="button" className="underline" onClick={() => { setState('loading'); void load(); }}>Try again</button></p>;
  if (entries.length === 0) return <p className="academy-muted text-sm">Nothing yet.</p>;
  return (
    <div className="academy-surface p-4" data-testid="shop-history">
      <table className="w-full text-sm">
        <caption className="sr-only">Every {CURRENCY} change on your account, newest first</caption>
        <thead><tr className="academy-muted text-xs text-left"><th className="font-normal pb-1">When</th><th className="font-normal pb-1">What</th><th className="font-normal pb-1 text-right">Amount</th><th className="font-normal pb-1 text-right hidden sm:table-cell">Balance</th></tr></thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={`${e.at}-${i}`} className="border-t border-[var(--ac-steel)]">
              <td className="py-2 academy-muted whitespace-nowrap pr-2">{new Date(e.at).toLocaleDateString()}</td>
              <td className="py-2">{describeEntry(e)}</td>
              <td className={`py-2 text-right ${e.kind === 'earn' ? 'text-[var(--ac-turquoise)]' : 'text-[var(--ac-rose)]'}`}>{e.kind === 'earn' ? '+' : '−'}{e.amount}</td>
              <td className="py-2 text-right hidden sm:table-cell">{e.balance}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more && <button type="button" className="academy-btn mt-3" onClick={() => void load(entries[entries.length - 1]?.at)}>Show older</button>}
    </div>
  );
}

export function describeEntry(e: Pick<LedgerEntry, 'reason' | 'ref'>): string {
  switch (e.reason) {
    case 'purchase': return `Bought ${productById(e.ref)?.name ?? e.ref}`;
    case 'lesson': return `Lesson: ${lessonById(e.ref)?.title ?? e.ref}`;
    case 'level': return `Level ${e.ref.replace('level-', '')} mastered`;
    case 'game': return 'Online game';
    case 'topup': return 'Bought with money';
    case 'grant': return 'Added by CHESKYS support';
    case 'revoke': return 'Removed by CHESKYS support';
    default: return 'Quiz answer';
  }
}

export default ShopView;
