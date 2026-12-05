/**
 * The theme catalog: which identities exist, their version and who may use them.
 *
 * The app always ships a built-in catalog, so themes work offline and on first load.
 * When VITE_THEME_CATALOG_URL is set, the server's catalog is fetched and merged over it:
 * the server decides availability (free or pro) and the version of each theme, and a bumped
 * version replaces the cached copy. If the server cannot be reached the last valid catalog
 * is used, and if there is none the built-in one. A malformed response is rejected whole.
 *
 * Remote entries can only change the metadata of identities this build knows how to render.
 * Delivering a brand-new identity's stylesheet from the server is a documented extension
 * point (see docs/themes/AUDIT-AND-PLAN.md), not something this build pretends to do.
 */
import { IDENTITIES, IDENTITY_IDS } from './registry';
import type { Availability, CatalogEntry, IdentityId } from './types';

export const CATALOG_CACHE_KEY = 'chesskys_theme_catalog_v1';
export const CATALOG_TIMEOUT_MS = 6000;

export type CatalogSource = 'remote' | 'cache' | 'builtin';

export interface CatalogResult {
  entries: CatalogEntry[];
  source: CatalogSource;
  /** Why the server copy was not used, when it was not. */
  error?: string;
}

export function builtinCatalog(): CatalogEntry[] {
  return IDENTITIES.map(i => ({
    id: i.id,
    version: i.version,
    name: i.name,
    description: i.description,
    availability: i.availability,
  }));
}

const isAvailability = (v: unknown): v is Availability => v === 'free' || v === 'pro';

/**
 * Accepts only a well-formed catalog. Entries for identities this build cannot render are
 * dropped, but any structurally wrong entry rejects the whole response, so a half-broken
 * server answer never replaces a good one.
 */
export function validateCatalog(json: unknown): CatalogEntry[] {
  const list = (json as { themes?: unknown })?.themes;
  if (!Array.isArray(list)) throw new Error('catalog: "themes" must be an array');
  const out: CatalogEntry[] = [];
  for (const raw of list) {
    const e = raw as Record<string, unknown>;
    if (!e || typeof e !== 'object') throw new Error('catalog: entry is not an object');
    if (typeof e.id !== 'string' || typeof e.name !== 'string') throw new Error('catalog: entry needs id and name');
    if (typeof e.version !== 'number' || !Number.isInteger(e.version) || e.version < 1) throw new Error(`catalog: bad version for ${e.id}`);
    if (!isAvailability(e.availability)) throw new Error(`catalog: bad availability for ${e.id}`);
    if (!IDENTITY_IDS.includes(e.id as IdentityId)) continue;
    out.push({
      id: e.id as IdentityId,
      version: e.version,
      name: e.name.slice(0, 60),
      description: typeof e.description === 'string' ? e.description.slice(0, 240) : '',
      availability: e.availability,
    });
  }
  return out;
}

/** The server copy over the built-in one, id by id. Built-in themes the server omits stay as shipped. */
export function mergeCatalog(remote: CatalogEntry[]): CatalogEntry[] {
  const byId = new Map(remote.map(e => [e.id, e]));
  return builtinCatalog().map(b => {
    const r = byId.get(b.id);
    return r ? { ...b, ...r, description: r.description || b.description } : b;
  });
}

interface CacheShape { fetchedAt: number; entries: CatalogEntry[] }

export function readCachedCatalog(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): CatalogEntry[] | null {
  try {
    const raw = storage?.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheShape;
    return validateCatalog({ themes: parsed.entries });
  } catch {
    return null;
  }
}

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}

export interface LoadOptions {
  url?: string;
  fetchImpl?: typeof fetch;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  timeoutMs?: number;
}

export async function loadCatalog(opts: LoadOptions = {}): Promise<CatalogResult> {
  const url = opts.url ?? ((import.meta as any).env?.VITE_THEME_CATALOG_URL as string | undefined);
  const storage = opts.storage ?? safeStorage();
  const cached = readCachedCatalog(storage);
  const fallback = (error?: string): CatalogResult =>
    cached ? { entries: mergeCatalog(cached), source: 'cache', error } : { entries: builtinCatalog(), source: 'builtin', error };

  if (!url) return fallback();
  const doFetch = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!doFetch) return fallback('fetch unavailable');

  const ctrl = typeof AbortController === 'function' ? new AbortController() : undefined;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), opts.timeoutMs ?? CATALOG_TIMEOUT_MS) : undefined;
  try {
    const res = await doFetch(url, { signal: ctrl?.signal, credentials: 'omit', headers: { accept: 'application/json' } });
    if (!res.ok) return fallback(`catalog server answered ${res.status}`);
    const entries = validateCatalog(await res.json());
    try { storage?.setItem(CATALOG_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), entries } satisfies CacheShape)); } catch {}
    return { entries: mergeCatalog(entries), source: 'remote' };
  } catch (e) {
    return fallback(e instanceof Error ? e.message : 'catalog request failed');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** True when the cached copy of a theme is older than the catalog's version of it. */
export function isOutdated(cachedVersion: number | undefined, entry: CatalogEntry): boolean {
  return cachedVersion === undefined || cachedVersion < entry.version;
}
