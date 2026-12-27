// Run with: npx tsx src/utils/themeTokens.test.ts
import { PRESET_THEMES, generateThemePalette } from './themePresets';
import { contrast, ensureContrast, parseColor } from './colorMath';
import { deriveTokens, MIN_TEXT } from './themeTokens';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};

// Colour maths
check('black on white is 21:1', Math.abs(contrast(parseColor('#000')!, parseColor('#fff')!) - 21) < 0.01);
check('translucent colours parse', parseColor('rgba(255, 0, 0, 0.5)')!.a === 0.5);
const fixedGrey = ensureContrast(parseColor('#777777')!, parseColor('#808080')!, 4.5);
check('a failing colour is moved until it reads', contrast(fixedGrey, parseColor('#808080')!) >= 4.5);
check('a colour that already reads is left alone', ensureContrast(parseColor('#ffffff')!, parseColor('#000000')!, 4.5).r === 255);

// Presets
const ids = PRESET_THEMES.map(t => t.id);
check('every preset id is unique', new Set(ids).size === ids.length);
for (const t of PRESET_THEMES) {
  const d = deriveTokens(t);
  check(`${t.id}: every check passes`, d.checks.every(c => c.pass));
  check(`${t.id}: readable as written (nothing had to move)`, t.outlined || d.adjustments.length === 0);
  check(`${t.id}: text reads ${MIN_TEXT}:1 on the page`, d.checks.find(c => c.id === 'text-bg')!.ratio >= MIN_TEXT);
}

// Custom themes: the editor builds text from the page colour, so any page colour reads
for (const bg of ['#ffffff', '#fff3dc', '#87ceeb', '#808080', '#112233', '#000000', '#ff00ff']) {
  const t = generateThemePalette('Custom', '#ff8800', '#2266cc', bg);
  const d = deriveTokens(t);
  check(`custom page ${bg}: text reads on the page as written`, d.rawChecks.find(c => c.id === 'text-bg')!.pass);
  check(`custom page ${bg}: every final check passes`, d.checks.every(c => c.pass));
}

// A page colour chosen in Settings: the bars stay solid, and a dark page keeps an exact theme's own look
for (const t of PRESET_THEMES) {
  for (const background of [undefined, '#05070a', '#080C14', '#f2f2f2']) {
    const bar = parseColor(deriveTokens(t, { background, keepSurfaces: true }).vars['--ds-bg-deep'] ?? '');
    check(`${t.id} on ${background ?? 'its own page'}: the fixed bars are a solid colour`, !!bar && bar.a === 1);
  }
}
const cobalt = PRESET_THEMES.find(t => t.id === 'obsidian-cobalt')!;
const own = deriveTokens(cobalt);
const black = deriveTokens(cobalt, { background: '#05070a', keepSurfaces: true });
check('cobalt on black keeps its blue, cards and label', ['--ds-accent', '--ds-on-accent', '--ds-surface', '--ds-text'].every(k => black.vars[k] === own.vars[k]) && black.ownSurfaces);
check('cobalt on black: every check passes', black.checks.every(c => c.pass) && black.vars['--ds-bg'].toLowerCase() === '#05070a');
const pale = deriveTokens(cobalt, { background: '#f2f2f2', keepSurfaces: true });
check('cobalt on a light page takes light cards and dark text', pale.mode === 'light' && !pale.ownSurfaces && pale.checks.every(c => c.pass));

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
