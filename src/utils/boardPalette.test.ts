// Run with: npx tsx src/utils/boardPalette.test.ts
import { boardLook, coordinateColors } from './boardPalette';
import { contrast, parseColor } from './colorMath';
import { PRESET_THEMES } from './themePresets';
import type { BoardThemeId } from '../types/chess';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};

const THEMES: BoardThemeId[] = ['cobalt', 'obsidian-blue', 'obsidian', 'one-piece', 'aot', 'wall-maria', 'batman', 'gotham-city', 'classic', 'peshmerga', 'ukh', 'emerald', 'wood', 'ocean', 'midnight', 'marble', 'premium', 'brutalist', 'ivory', 'apple-midnight', 'titanium', 'natural-wood', 'silver'];

for (const id of THEMES) {
  const look = boardLook(id);
  const L = parseColor(look.light)!, D = parseColor(look.dark)!;
  const cc = coordinateColors(id);
  check(`${id}: the two square colours can be told apart (1.5:1 or more)`, contrast(L, D) >= 1.5);
  check(`${id}: labels read on light squares (4.5:1)`, contrast(parseColor(cc.onLight)!, L) >= 4.5);
  check(`${id}: labels read on dark squares (4.5:1)`, contrast(parseColor(cc.onDark)!, D) >= 4.5);
}

// The board colours a theme preset carries (used by the custom board and the previews)
for (const t of PRESET_THEMES) {
  const L = parseColor(t.colors.boardLight || '#eeeed2')!, D = parseColor(t.colors.boardDark || '#769656')!;
  check(`theme ${t.id}: its board squares can be told apart`, contrast(L, D) >= 1.3);
}

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
