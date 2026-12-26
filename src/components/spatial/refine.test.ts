import { STILL_SAMPLES, spread, stillWeight } from './refine';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, info = '') => { if (ok) passed++; else { failed++; console.log(`FAIL: ${name} ${info}`); } };

check('the lightest level draws no still', STILL_SAMPLES.low === 0);
check('more drawings on the highest level', STILL_SAMPLES.high > STILL_SAMPLES.medium && STILL_SAMPLES.medium > 0);

for (const base of [2, 3, 5, 7, 11]) {
  const xs = Array.from({ length: 64 }, (_, i) => spread(i + 1, base));
  check(`base ${base}: always within 0 to 1`, xs.every(x => x >= 0 && x < 1));
  check(`base ${base}: no number twice`, new Set(xs).size === 64);
  const mean = xs.reduce((a, b) => a + b, 0) / 64;
  check(`base ${base}: centred, so the still does not shift`, Math.abs(mean - 0.5) < 0.05, String(mean));
}

for (const total of [STILL_SAMPLES.medium, STILL_SAMPLES.high]) {
  const w = Array.from({ length: total }, (_, i) => stillWeight(i + 1, total));
  check(`${total}: rough first drawings stay hidden`, w[0] === 0 && w[5] === 0);
  check(`${total}: only ever fades in`, w.every((x, i) => !i || x >= w[i - 1]));
  check(`${total}: no jump`, w.every((x, i) => !i || x - w[i - 1] < 0.15));
  check(`${total}: ends as the still alone`, w[total - 1] === 1);
}

console.log(`resting still: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
