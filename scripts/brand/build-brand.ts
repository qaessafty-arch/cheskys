/**
 * Builds the vector brand files: the 16 px tab mark and the standalone flag.
 *   npx tsx scripts/brand/build-brand.ts
 * The logo, banner, share image and app icons come from the concept artwork:
 *   python3 scripts/brand/photo_brand.py
 * Commit the outputs; the app build does not run either script.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { faviconSvg } from './art';
import { flagDocument } from '../../src/brand/kurdistanFlag';

const root = join(import.meta.dirname ?? process.cwd(), '..', '..');
const out = join(root, 'public', 'brand');
const favicon = faviconSvg();
writeFileSync(join(out, 'favicon.svg'), favicon);
writeFileSync(join(out, 'flag-kurdistan.svg'), flagDocument(300));
writeFileSync(join(root, 'public', 'favicon.svg'), favicon);

const { chromium } = await import('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setViewportSize({ width: 16, height: 16 });
await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${favicon.replace('<svg ', '<svg width="16" height="16" ')}</body></html>`);
await page.screenshot({ path: join(out, 'favicon-16.png'), omitBackground: true, clip: { x: 0, y: 0, width: 16, height: 16 } });
await browser.close();
console.log('Wrote favicon.svg, flag-kurdistan.svg and favicon-16.png');
