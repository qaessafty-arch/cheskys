// Run with: npx tsx src/themes/resolver.test.ts
import { themeById, themePatch } from './resolver';
import { DEFAULT_THEME_ID, PRESET_THEMES } from '../utils/themePresets';
import { IDENTITIES } from './registry';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};

for (const p of PRESET_THEMES) check(`preset ${p.id} resolves to itself`, themeById(p.id).id === p.id);
for (const i of IDENTITIES) check(`identity ${i.id} resolves to itself`, themeById(i.id).id === i.id);
check('unknown id falls back to Obsidian Blue', themeById('no-such-theme').id === DEFAULT_THEME_ID);
check('missing id falls back to Obsidian Blue', themeById(undefined).id === DEFAULT_THEME_ID && themeById(null).id === DEFAULT_THEME_ID);

// The pairings Settings always wrote, kept exactly
const pick = (id: string) => themePatch(themeById(id));
check('brutalist brings its board', JSON.stringify(pick('brutalist')) === JSON.stringify({ uiThemeId: 'brutalist', boardTheme: 'brutalist' }));
for (const id of ['aot', 'ukh', 'peshmerga']) {
  check(`${id} brings its board and pieces`, JSON.stringify(pick(id)) === JSON.stringify({ uiThemeId: id, boardTheme: id, pieceTheme: id }));
}
check('a plain preset writes only its id', JSON.stringify(pick('daylight')) === JSON.stringify({ uiThemeId: 'daylight' }));
check('a custom theme uses the custom board', themePatch({ ...themeById('daylight'), id: 'custom-x', isCustom: true } as any).boardTheme === 'custom');
for (const i of IDENTITIES) {
  const p = pick(i.id);
  check(`identity ${i.id} brings its board and pieces`, p.boardTheme === i.chess.boardTheme && p.pieceTheme === i.chess.pieceTheme);
}
check('withBoard:false writes only the id', JSON.stringify(themePatch(themeById('aot'), { withBoard: false })) === JSON.stringify({ uiThemeId: 'aot' }));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
