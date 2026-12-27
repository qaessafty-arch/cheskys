// Run with: npx tsx src/themes/themes.test.ts
import { readFileSync, readdirSync } from 'node:fs';
import { THEME_CHARACTERS, characterOf, shapeVars } from './character';
import { IDENTITIES, IDENTITY_IDS, identityById } from './registry';
import { identityVars } from './engine';
import { PRESET_THEMES } from '../utils/themePresets';
import { deriveTokens, MIN_TEXT } from '../utils/themeTokens';
import { composite, contrast, parseColor } from '../utils/colorMath';
import { builtinCatalog, loadCatalog, validateCatalog, mergeCatalog, CATALOG_CACHE_KEY, isOutdated } from './catalog';
import { fetchEntitlements, themeAccess, canApply, NO_ENTITLEMENTS } from './entitlements';
import { SHOP_ITEMS, themeItemFor } from '../academy/economy';
import { resolveTheme, stampThemeChange } from './persistence';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const rgb = (c: string) => parseColor(c)!;

// The brief's palette, per identity: [page background, accent]
const BRIEF: Record<string, [string, string]> = {
  minimalism: ['#F5F5F2', '#245DCE'], collage: ['#171719', '#E65A3D'], clay: ['#E9E5DF', '#D77B57'],
  pixel: ['#10141D', '#64D7A4'], editorial: ['#F0EEE9', '#8A332C'], bohemian: ['#F0E8DA', '#A65C3F'],
  'aurora-night': ['#080D17', '#2878DB'], handwritten: ['#F2EBDD', '#A64F3C'],
  // Dry brutalism: Black & White, White & Grey, White & Orange
  'brutal-bw': ['#0B0B0B', '#F4F4F2'], 'brutal-grey': ['#EFEFEC', '#111111'], 'brutal-orange': ['#F1F0EE', '#EA5A0C'],
};
const COUNT = Object.keys(BRIEF).length; // eleven

(async () => {
  // ── Registry ──
  check('eleven identities, one per brief entry', IDENTITIES.length === COUNT && IDENTITY_IDS.length === COUNT && COUNT === 11);
  check('ids are unique', new Set(IDENTITY_IDS).size === COUNT);
  check('every identity has a stylesheet-scoped id lookup', IDENTITIES.every(i => identityById(i.id) === i));
  check('no identity id collides with an existing preset id (the old preset would shadow it)', PRESET_THEMES.every(p => !IDENTITY_IDS.includes(p.id as any)));
  // Pro is what the KÛRO shop sells, nothing more: every sold theme exists, every Pro identity is sold.
  check('an identity is Pro exactly when the KÛRO shop sells it', IDENTITIES.every(i => (i.availability === 'pro') === !!themeItemFor(i.id)));
  check('every theme the shop sells exists', SHOP_ITEMS.filter(i => i.category === 'theme').every(i => PRESET_THEMES.some(t => t.id === i.value))
    && SHOP_ITEMS.filter(i => i.category === 'identity').every(i => IDENTITIES.some(t => t.id === i.value)));
  check('the default theme and the accessibility themes stay free', ['obsidian-cobalt', 'midnight-industrial', 'daylight', 'high-contrast-dark', 'peshmerga', 'ukh'].every(id => !themeItemFor(id)));

  for (const i of IDENTITIES) {
    const [bg, accent] = BRIEF[i.id];
    check(`${i.id}: page background is the brief's ${bg}`, i.ui.colors.appBg.toUpperCase().includes(bg.toUpperCase()) || i.swatches[0].toUpperCase() === bg.toUpperCase());
    check(`${i.id}: accent comes from the brief (${accent})`, i.swatches.map(s => s.toUpperCase()).includes(accent.toUpperCase()));

    // ── Contrast through the existing token engine ──
    check(`${i.id}: the colour set carries the identity's own id (the engine looks the identity up by it)`, i.ui.id === i.id);
    const d = deriveTokens(i.ui);
    check(`${i.id}: every contrast check passes`, d.checks.every(c => c.pass));
    check(`${i.id}: body text reads ${MIN_TEXT}:1 on the page`, d.checks.find(c => c.id === 'text-bg')!.ratio >= MIN_TEXT);

    // ── Board integrity ──
    const light = rgb(i.ui.colors.boardLight), dark = rgb(i.ui.colors.boardDark);
    check(`${i.id}: light and dark squares are distinguishable`, contrast(light, dark) >= 1.25);
    const m = i.chess.markers;
    const over = (c: string, sq: typeof light) => composite(rgb(c), sq);
    check(`${i.id}: legal-move marker visible on both squares (>=1.5:1 against the bare square)`,
      contrast(over(m.legal, light), light) >= 1.5 && contrast(over(m.legal, dark), dark) >= 1.5);
    check(`${i.id}: selected square differs from the bare square on both colours`,
      contrast(over(m.selected, light), light) >= 1.15 && contrast(over(m.selected, dark), dark) >= 1.15);
    check(`${i.id}: last-move highlight is visible on both squares`,
      contrast(over(m.last, light), light) >= 1.15 && contrast(over(m.last, dark), dark) >= 1.15);
    check(`${i.id}: check marker is solid and reads 1.5:1 on both squares (the board adds a ring and king highlight)`,
      rgb(m.check).a === 1 && contrast(rgb(m.check), light) >= 1.5 && contrast(rgb(m.check), dark) >= 1.5);

    // ── Tokens ──
    const v = identityVars(i);
    check(`${i.id}: emits the board marker tokens`, ['--ds-board-last', '--ds-board-selected', '--ds-board-legal', '--ds-board-check'].every(k => k in v));
    check(`${i.id}: emits type, shape and motion tokens`, ['--ds-font-display', '--ds-font-text', '--ds-font-mono'].every(k => k in v));
    check(`${i.id}: notation and clocks use a monospace face`, /mono|courier|consolas/i.test(i.type.mono));
    check(`${i.id}: motion is brief (<=400ms)`, i.motion.slow <= 400);
  }
  check('pixel identity uses the pixel piece set', identityById('pixel').chess.pieceTheme === 'pixel');

  // ── Still at rest, own movement on action ──
  const everyTheme = [...PRESET_THEMES.map(t => t.id), ...IDENTITIES.map(i => i.id)];
  const css = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const motionCss = css('../styles/theme-motion.css');
  check('every theme has a character of its own choosing', everyTheme.every(id => !!THEME_CHARACTERS[id]));
  check('no character is left over from a removed theme', Object.keys(THEME_CHARACTERS).every(id => everyTheme.includes(id)));
  const usedMotions = [...new Set(everyTheme.map(id => characterOf(id).motion))];
  check('every movement used is defined in theme-motion.css', usedMotions.every(m => motionCss.includes(`:root[data-motion='${m}']`)));
  check('a movement lasts at most 400 ms', [...motionCss.matchAll(/--mo-time: (\d+)ms/g)].every(m => Number(m[1]) <= 400));
  check('theme movement never repeats and is off with reduced motion', !/infinite/.test(motionCss) && /prefers-reduced-motion: reduce/.test(motionCss));
  check('presets get corner tokens, identities keep their own', PRESET_THEMES.filter(t => t.id !== 'brutalist').every(t => Object.keys(shapeVars(t.id)).length === 5) && IDENTITIES.every(i => Object.keys(shapeVars(i.id)).length === 0));
  check('no identity glows: no accent glow, no mesh', IDENTITIES.every(i => [i.ui.colors.accentGlow, i.ui.colors.mesh1, i.ui.colors.mesh2, i.ui.colors.mesh3].every(c => /,\s*0\)$/.test(c))));
  const sheets = ['minimalism', 'collage', 'clay', 'pixel', 'editorial', 'bohemian', 'aurora', 'handwritten', 'brutal'].map(n => css(`./identities/${n}.css`)).concat(css('../styles/home.css'));
  check('identities and Home have no blur, radial light or endless animation', sheets.every(s => !/blur\(|radial-gradient|infinite/.test(s)));
  check('Home takes its colours from the theme', /--hd-accent: var\(--ds-accent/.test(sheets[sheets.length - 1]) && /--board-dark/.test(sheets[sheets.length - 1]));

  // ── Catalog ──
  const b = builtinCatalog();
  check('built-in catalog lists all of them', b.length === COUNT);
  check('validation accepts a well-formed catalog', validateCatalog({ themes: b }).length === COUNT);
  const rejects = (x: unknown) => { try { validateCatalog(x); return false; } catch { return true; } };
  check('validation rejects a non-array', rejects({ themes: 'x' }));
  check('validation rejects a bad version', rejects({ themes: [{ id: 'clay', name: 'x', version: 0, availability: 'free' }] }));
  check('validation rejects a bad availability', rejects({ themes: [{ id: 'clay', name: 'x', version: 1, availability: 'vip' }] }));
  check('unknown identities are ignored, not trusted', validateCatalog({ themes: [{ id: 'evil', name: 'x', version: 1, availability: 'free' }] }).length === 0);

  const okFetch = (body: unknown, status = 200) => (async () => ({ ok: status < 300, status, json: async () => body })) as unknown as typeof fetch;
  const store = memory();
  const remote = { themes: [{ id: 'aurora-night', name: 'Aurora', version: 3, availability: 'pro', description: 'x' }] };
  const r1 = await loadCatalog({ url: 'https://x/catalog.json', fetchImpl: okFetch(remote), storage: store });
  check('remote catalog is used when reachable', r1.source === 'remote');
  check('server decides availability and version', r1.entries.find(e => e.id === 'aurora-night')!.availability === 'pro' && r1.entries.find(e => e.id === 'aurora-night')!.version === 3);
  check('themes the server omits stay as shipped', r1.entries.find(e => e.id === 'clay')!.availability === 'free' && r1.entries.length === COUNT);
  check('a valid catalog is cached', !!store.getItem(CATALOG_CACHE_KEY));

  const offline = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  const r2 = await loadCatalog({ url: 'https://x/catalog.json', fetchImpl: offline, storage: store });
  check('offline: last valid catalog is kept', r2.source === 'cache' && r2.entries.find(e => e.id === 'aurora-night')!.availability === 'pro');
  check('offline: error is reported, not hidden', r2.error === 'offline');
  const r3 = await loadCatalog({ url: 'https://x/catalog.json', fetchImpl: offline, storage: memory() });
  check('offline with no cache: built-in catalog', r3.source === 'builtin' && r3.entries.length === COUNT);
  const r4 = await loadCatalog({ url: 'https://x/catalog.json', fetchImpl: okFetch({ themes: [{ id: 'clay', name: 'x', version: 'nope', availability: 'free' }] }), storage: store });
  check('a malformed response never replaces the cached catalog', r4.source === 'cache');
  const r5 = await loadCatalog({ url: 'https://x/catalog.json', fetchImpl: okFetch({}, 503), storage: store });
  check('a 503 falls back to cache', r5.source === 'cache' && /503/.test(r5.error ?? ''));
  const r6 = await loadCatalog({ url: undefined, storage: memory() });
  check('no catalog URL configured: built-in, no network', r6.source === 'builtin' && !r6.error);
  check('a bumped version invalidates the cached asset', isOutdated(1, { ...b[0], version: 2 }) && !isOutdated(2, { ...b[0], version: 2 }) && isOutdated(undefined, b[0]));
  check('merge keeps all of them', mergeCatalog([]).length === COUNT);

  // ── Entitlements ──
  check('no backend configured: unavailable, never "verified"', (await fetchEntitlements({ url: undefined })).status === 'unavailable');
  check('signed out is reported as such', (await fetchEntitlements({ url: 'https://x/e', getToken: async () => null })).status === 'signed-out');
  const ent = await fetchEntitlements({ url: 'https://x/e', getToken: async () => 'tok', fetchImpl: okFetch({ themes: ['aurora-night'] }) });
  check('server-confirmed entitlement is verified', ent.status === 'verified' && ent.themes.includes('aurora-night'));
  check('a malformed entitlement answer grants nothing', (await fetchEntitlements({ url: 'https://x/e', getToken: async () => 't', fetchImpl: okFetch({ themes: [1] }) })).status === 'unavailable');
  check('a failed entitlement call grants nothing', (await fetchEntitlements({ url: 'https://x/e', getToken: async () => 't', fetchImpl: offline })).status === 'unavailable');
  const pro = { id: 'aurora-night', availability: 'pro' as const }, free = { id: 'clay', availability: 'free' as const };
  check('free themes are always open', themeAccess(free, NO_ENTITLEMENTS) === 'open' && canApply('open'));
  check('pro theme without verification is unverifiable, not applied', themeAccess(pro, NO_ENTITLEMENTS) === 'unverifiable' && !canApply('unverifiable'));
  check('pro theme is owned only when the server says so', themeAccess(pro, ent) === 'owned' && themeAccess({ id: 'pixel', availability: 'pro' }, ent) === 'locked');

  // ── Cross-device persistence: newest choice wins ──
  check('newer remote choice wins', resolveTheme({ id: 'clay', at: 100 }, { id: 'aurora-night', at: 200 }) === 'remote');
  check('newer local choice wins', resolveTheme({ id: 'clay', at: 300 }, { id: 'aurora-night', at: 200 }) === 'local');
  check('a tie keeps local (no flip from our own echo)', resolveTheme({ id: 'clay', at: 200 }, { id: 'aurora-night', at: 200 }) === 'local');
  check('fresh device takes the account theme', resolveTheme({}, { id: 'aurora-night', at: 5 }) === 'remote');
  check('an unstamped legacy account value does not override a stamped local choice', resolveTheme({ id: 'clay', at: 100 }, { id: 'aurora-night' }) === 'local');
  check('no remote theme keeps local', resolveTheme({ id: 'clay', at: 1 }, {}) === 'local');
  check('a real change is stamped', stampThemeChange<{ uiThemeId?: string; uiThemeAt?: number }>({ uiThemeId: 'a' }, { uiThemeId: 'b' }, 42).uiThemeAt === 42);
  check('re-applying the same theme is not stamped', stampThemeChange<{ uiThemeId?: string; uiThemeAt?: number }>({ uiThemeId: 'a' }, { uiThemeId: 'a' }, 42).uiThemeAt === undefined);

  // The production CSS minifier drops `backdrop-filter: none` when the -webkit- line follows it, and the blur returns.
  const styles = new URL('../', import.meta.url);
  const blurOrder = (readdirSync(styles, { recursive: true }) as string[]).filter(f => f.endsWith('.css'))
    .filter(f => /(?<!-webkit-)backdrop-filter:\s*none[^;]*;\s*-webkit-backdrop-filter/.test(readFileSync(new URL(f, styles), 'utf8')));
  check('blur is switched off in an order the production build keeps', blurOrder.length === 0);
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
})();
