/** Prints, for every preset theme, the contrast of its own colours and what the engine had to change. */
import { PRESET_THEMES } from '../src/utils/themePresets';
import { deriveTokens } from '../src/utils/themeTokens';

const ids = new Map<string, number>();
for (const t of PRESET_THEMES) ids.set(t.id, (ids.get(t.id) ?? 0) + 1);
for (const [id, n] of ids) if (n > 1) console.log(`DUPLICATE ID: ${id} x${n}`);

let failing = 0;
for (const t of PRESET_THEMES) {
  const d = deriveTokens(t);
  const bad = d.rawChecks.filter(c => !c.pass && c.id !== 'accent-text'); // accent-as-text is derived, not a flaw
  const finalBad = d.checks.filter(c => !c.pass);
  if (t.outlined) d.adjustments.length = 0; // its accent is drawn with outlines; the token copy is only for token-based components
  if (bad.length || finalBad.length) failing++;
  console.log(`\n${t.id} (${d.mode}) ${bad.length ? 'AS WRITTEN: ' + bad.map(c => `${c.label} ${c.ratio}<${c.min}`).join('; ') : 'ok as written'}${finalBad.length ? '  STILL FAILING: ' + finalBad.map(c => c.label).join(', ') : ''}`);
  for (const a of d.adjustments) console.log(`   moved ${a.token} ${a.from} -> ${a.to}`);
}
console.log(`\n${PRESET_THEMES.length} presets, ${failing} need attention`);
