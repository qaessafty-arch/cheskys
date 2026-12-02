/**
 * Builds the Cheskys brand assets into public/brand (and the favicon into public).
 *   npx tsx scripts/brand/build-brand.ts
 * SVGs come from scripts/brand/art.ts; PNGs are rendered with the pre-installed
 * Chromium (Playwright). Commit the outputs; the build does not run this.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bannerSvg, faviconSvg, logoSvg, ogSvg } from './art';
import { flagDocument } from '../../src/brand/kurdistanFlag';

const root = join(import.meta.dirname ?? process.cwd(), '..', '..');
const out = join(root, 'public', 'brand');
mkdirSync(out, { recursive: true });

const svgs: Record<string, string> = {
  'logo.svg': logoSvg(),
  'favicon.svg': faviconSvg(),
  'banner.svg': bannerSvg(1500, 500),
  'og.svg': ogSvg(),
  'flag-kurdistan.svg': flagDocument(300),
};
for (const [name, svg] of Object.entries(svgs)) writeFileSync(join(out, name), svg);
writeFileSync(join(root, 'public', 'favicon.svg'), svgs['favicon.svg']);

const pngs: { file: string; svg: string; w: number; h: number }[] = [
  { file: 'logo-512.png', svg: 'logo.svg', w: 512, h: 512 },
  { file: 'icon-192.png', svg: 'logo.svg', w: 192, h: 192 },
  { file: 'apple-touch-icon.png', svg: 'logo.svg', w: 180, h: 180 },
  { file: 'favicon-32.png', svg: 'favicon.svg', w: 32, h: 32 },
  { file: 'favicon-16.png', svg: 'favicon.svg', w: 16, h: 16 },
  { file: 'banner-1500x500.png', svg: 'banner.svg', w: 1500, h: 500 },
  { file: 'og-1200x630.png', svg: 'og.svg', w: 1200, h: 630 },
];

const { chromium } = await import('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const p of pngs) {
  await page.setViewportSize({ width: p.w, height: p.h });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${svgs[p.svg].replace('<svg ', `<svg width="${p.w}" height="${p.h}" `)}</body></html>`);
  await page.screenshot({ path: join(out, p.file), omitBackground: true, clip: { x: 0, y: 0, width: p.w, height: p.h } });
}
await browser.close();
console.log(`Wrote ${Object.keys(svgs).length} SVGs and ${pngs.length} PNGs to public/brand`);
