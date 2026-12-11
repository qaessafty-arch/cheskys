import { claimedRating, sanitizeQueueClaims, RATING_MAX, RATING_MIN } from './queueClaims';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { if (ok) pass++; else fail++; console.log((ok ? 'PASS: ' : 'FAIL: ') + name); };

check('a normal rating is kept', claimedRating(1543) === 1543);
check('a rating is rounded', claimedRating(1200.6) === 1201);
check('an absurd rating is clamped high', claimedRating(1e9) === RATING_MAX);
check('a negative rating is clamped low', claimedRating(-50) === RATING_MIN);
check('a numeric string is read', claimedRating('1400') === 1400);
check('garbage falls back', claimedRating({}) === 1200 && claimedRating('abc') === 1200 && claimedRating(NaN) === 1200);
check('missing falls back', claimedRating(undefined, 800) === 800);

const ok = sanitizeQueueClaims({ rating: 1500, rd: 80, ping: 40, pool: 'blitz', rated: true, recentColors: ['w', 'b'] });
check('valid claims pass through', ok.rating === 1500 && ok.rd === 80 && ok.ping === 40 && ok.pool === 'blitz' && ok.rated && ok.recentColors.join('') === 'wb');
const bad = sanitizeQueueClaims({ rating: 'x', rd: -1, ping: 1e9, pool: 'x'.repeat(500), rated: 'yes', recentColors: 'wwww' });
check('a string colour history becomes empty, so pairing cannot throw', Array.isArray(bad.recentColors) && bad.recentColors.length === 0);
check('an oversized pool name falls back', bad.pool === 'rapid');
check('rated must be exactly true', bad.rated === false);
check('rd and ping are clamped', bad.rd === 30 && bad.ping === 5000);
check('only w and b survive, last ten', sanitizeQueueClaims({ recentColors: ['w', 'x', 3, 'b', ...Array(20).fill('w')] }).recentColors.length === 10);
check('no data at all is safe', sanitizeQueueClaims(null).pool === 'rapid' && sanitizeQueueClaims(undefined).rating === 1200);

console.log(`\nResults: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
