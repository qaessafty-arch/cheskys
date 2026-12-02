/**
 * Builds the vector brand files: the knight-and-flag mark (favicon.svg) and the standalone flag.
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

console.log('Wrote favicon.svg and flag-kurdistan.svg');
