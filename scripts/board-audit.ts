/** Board themes: can the two square colours be told apart, and do the coordinate labels read on their squares? */
import { readFileSync } from 'node:fs';
import { contrast, parseColor } from '../src/utils/colorMath';
import { boardLook, coordinateColors } from '../src/utils/boardPalette';
import { BoardThemeId } from '../src/types/chess';

const src = readFileSync(new URL('../src/components/ChessBoard.tsx', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('const THEME_STYLES'), src.indexOf('const ChessBoardInner'));
const hex = (cls: string | undefined) => cls?.match(/#[0-9a-fA-F]{6}\b/)?.[0];
const out: string[] = [];
let bad = 0;
const re = /\n  ['"]?([a-z-]+)['"]?: \{\n([\s\S]*?)\n  \},?/g;
let m: RegExpExecArray | null;
while ((m = re.exec(block))) {
  const [, id, body] = m;
  const get = (k: string) => hex(body.match(new RegExp(`${k}: '([^']*)'`))?.[1]);
  const light = get('light'), dark = get('dark'), lt = get('lightText'), dt = get('darkText');
  if (!light || !dark) { out.push(`${id}: (uses variables)`); continue; }
  const L = parseColor(light)!, D = parseColor(dark)!;
  const squares = contrast(L, D);
  const cc = coordinateColors(id as BoardThemeId); // what the board actually draws
  const lab1 = contrast(parseColor(cc.onLight)!, L), lab2 = contrast(parseColor(cc.onDark)!, D);
  void lt; void dt; void boardLook;
  const problems = [squares < 1.5 && `squares ${squares.toFixed(2)}`, lab1 < 4.5 && `label on light ${lab1.toFixed(2)}`, lab2 < 4.5 && `label on dark ${lab2.toFixed(2)}`].filter(Boolean);
  if (problems.length) bad++;
  out.push(`${id.padEnd(15)} squares ${squares.toFixed(2).padStart(5)}  labels ${lab1.toFixed(1)} / ${lab2.toFixed(1)} ${problems.length ? '  <-- ' + problems.join(', ') : ''}`);
}
console.log(out.join('\n'));
console.log(`\n${bad} themes need attention`);
