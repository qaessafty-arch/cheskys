// Run with: npx tsx src/utils/resultReasons.test.ts
import fs from 'node:fs';
import { reasonKey, translateReason } from './resultReasons';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

// Every reason the code produces today, with the key it must map to
const KNOWN: [string, string][] = [
  ['by checkmate', 'checkmate'],
  ['White resigned', 'resigned'],
  ['Black ran out of time', 'timeout'],
  ['White ran out of time, but Black has no mating material', 'timeoutNoMaterial'],
  ['Draw by stalemate.', 'stalemate'],
  ['Draw by threefold repetition.', 'repetition'],
  ['Draw by insufficient material.', 'insufficientMaterial'],
  ['Draw by the fifty-move rule.', 'fiftyMoves'],
  ['Game drawn.', 'drawn'],
  ['Draw.', 'drawn'],
  ['Checkmate — Black wins.', 'checkmateWins'],
  ['White ran out of time.', 'timeout'],
  ['Time out with insufficient mating material — draw.', 'timeoutDraw'],
  ['Draw agreed by both players.', 'agreed'],
  ['Ahmad Zagros resigned the match.', 'resignedNamed'],
  ['Match was cancelled.', 'cancelled'],
  ['Cancelled by host', 'cancelled'],
  ['Executed', 'executed'],
  ['Spared', 'spared'],
  ['Game Over', 'gameOver'],
  ['checkmate', 'checkmate'],
  ['resignation', 'resignation'],
  ['stalemate', 'stalemate'],
  ['abandoned', 'abandoned'],
  ['draw', 'drawn'],
];
for (const [reason, key] of KNOWN) {
  check(`"${reason}" -> ${key}`, reasonKey(reason)?.key === key, `got ${reasonKey(reason)?.key}`);
}

check('colours are captured', reasonKey('Black resigned')?.sides?.side === 'black');
check('names are captured', reasonKey('Shilan resigned the match.')?.params?.name === 'Shilan');
check('unknown reasons are left alone', reasonKey('Imported from PGN') === null && translateReason('Imported from PGN', k => k) === 'Imported from PGN');
check('empty reasons give an empty string', translateReason(undefined, k => k) === '');

// Each language has a translation for every key, and every placeholder survives
const keys = [...new Set(KNOWN.map(([, k]) => k)), 'timeoutPlain', 'white', 'black'];
const en = JSON.parse(fs.readFileSync('src/locales/en.json', 'utf-8')).reasons ?? {};
for (const lang of ['en', 'ckb', 'kmr', 'ar']) {
  const reasons = JSON.parse(fs.readFileSync(`src/locales/${lang}.json`, 'utf-8')).reasons ?? {};
  const missing = keys.filter(k => !reasons[k]);
  check(`${lang}: every reason is translated`, missing.length === 0, missing.join(', '));
  const badPlaceholders = keys.filter(k => {
    const want = (en[k]?.match(/\{\{\w+\}\}/g) ?? []).sort().join();
    const have = (reasons[k]?.match(/\{\{\w+\}\}/g) ?? []).sort().join();
    return want !== have;
  });
  check(`${lang}: placeholders match English`, badPlaceholders.length === 0, badPlaceholders.join(', '));
}

// A fake translator: shows the key path and parameters were passed through
const fakeT = (key: string, options?: Record<string, unknown>) =>
  key === 'reasons.white' ? 'Spî' : key === 'reasons.black' ? 'Reş' : `${key}|${options?.side ?? ''}|${options?.name ?? ''}`;
check('colour parameters are translated first', translateReason('White resigned', fakeT) === 'reasons.resigned|Spî|');
check('names pass through unchanged', translateReason('Shilan resigned the match.', fakeT) === 'reasons.resignedNamed||Shilan');

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
