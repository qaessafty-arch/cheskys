// Run with: npx tsx src/utils/profileBanners.test.ts
import { readFileSync } from 'node:fs';
import { PROFILE_BANNERS, bannerOf, isProfileBannerId, DEFAULT_BANNER } from './profileBanners';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

check('five presets', PROFILE_BANNERS.length === 5);
check('ids are unique', new Set(PROFILE_BANNERS.map(b => b.id)).size === PROFILE_BANNERS.length);
check('every preset has a label', PROFILE_BANNERS.every(b => b.label.trim().length > 0));
check('known ids pass', PROFILE_BANNERS.every(b => isProfileBannerId(b.id)));
check('unknown values fail', !isProfileBannerId('https://x/y.png') && !isProfileBannerId(3) && !isProfileBannerId(undefined) && !isProfileBannerId(''));
check('missing or unknown shows the default', bannerOf(undefined) === DEFAULT_BANNER && bannerOf('nope') === DEFAULT_BANNER && bannerOf(null) === 'default');
check('a known id is kept', bannerOf('summit') === 'summit');

// The rules must accept exactly the same ids.
const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const m = rules.match(/'bannerId', 'default'\) in \[([^\]]+)\]/);
const ruleIds = m ? m[1].split(',').map(s => s.trim().replace(/'/g, '')) : [];
check('rules list the same ids', JSON.stringify([...ruleIds].sort()) === JSON.stringify(PROFILE_BANNERS.map(b => b.id).sort()), JSON.stringify(ruleIds));

// Every image a banner uses ships with the app.
const css = readFileSync(new URL('../styles/profile.css', import.meta.url), 'utf8');
const urls = [...css.matchAll(/url\(['"]?(\/home\/[^'")]+)['"]?\)/g)].map(x => x[1]);
check('banner CSS uses shipped images', urls.length >= 2, String(urls.length));
for (const u of urls) {
  let ok = true;
  try { readFileSync(new URL(`../../public${u}`, import.meta.url)); } catch { ok = false; }
  check(`image exists: ${u}`, ok);
}
for (const b of PROFILE_BANNERS.filter(b => b.id !== 'default')) {
  check(`CSS styles the ${b.id} banner`, css.includes(`[data-banner='${b.id}']`));
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
