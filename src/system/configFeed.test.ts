/** Settings saved on this page stay on it until the server has them. Run: npx tsx src/system/configFeed.test.ts */
import { isStale, showSaved } from './configFeed';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`); if (!ok) failed++; };

check('nothing saved here: every copy is used', !isStale('platform', { version: 1 }));
showSaved('platform', { version: 8 });
check('an older copy is ignored right after a save', isStale('platform', { version: 7 }) && isStale('platform', null));
check('the saved version is used', !isStale('platform', { version: 8 }));
check("a colleague's newer version is used", !isStale('platform', { version: 9 }));
check('a restored older version shows again after ten seconds', !isStale('platform', { version: 2 }, Date.now() + 10_001));
showSaved('stickers', { urls: ['a'] });
check('settings without a version wait a moment for the server', isStale('stickers', { urls: [] }) && !isStale('stickers', { urls: [] }, Date.now() + 3_501));
check('other settings are not affected', !isStale('locks', { version: 0 }));
process.exit(failed ? 1 : 0);
