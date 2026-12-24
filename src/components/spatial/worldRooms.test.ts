import { BOARD_THEMES, PIECE_THEMES } from '../../themes/chessLooks';
import { PRODUCTS } from '../../shop/catalog';
import { boardLook } from '../../utils/boardPalette';
import { ROOM_KINDS } from '../room/kit';
import { PIECE_LOOKS_3D } from './pieceLooks';
import { defaultRoom, dressWorld, isWorldRoom, WORLD_IDS } from './worldRooms';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { if (ok) passed++; else { failed++; console.error(`FAIL: ${name}`); } };
const bright = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const colour = /^#[0-9a-f]{6}$/i;

for (const { id } of BOARD_THEMES) {
  if (id === 'custom') continue;
  const w = dressWorld('arena', boardLook(id), PIECE_LOOKS_3D.classic);
  check(`${id}: light and dark squares can be told apart in a world`, bright(w.light.color) - bright(w.dark.color) > 0.12);
  check(`${id}: every colour is a colour`, [w.light, w.dark, w.frame, w.white, w.black].every(f => colour.test(f.color) && (!f.vein || colour.test(f.vein))) && colour.test(w.edge));
  check(`${id}: has a room of its own to start in`, isWorldRoom(defaultRoom('classic', id)) || defaultRoom('classic', id) === 'terrace');
}
for (const { id } of PIECE_THEMES) {
  const w = dressWorld('salon', boardLook('wood'), PIECE_LOOKS_3D[id]);
  check(`${id}: the two sides stay far apart`, bright(w.white.color) - bright(w.black.color) > 0.2);
}
check('a world keeps its place, light and air when dressed', WORLD_IDS.every(p => { const w = dressWorld(p, boardLook('ivory'), PIECE_LOOKS_3D.classic); return w.place === p && !!w.sky && !!w.air; }));
check('the quiet rooms are not worlds', ROOM_KINDS.every(r => !isWorldRoom(r)) && !isWorldRoom(undefined) && !isWorldRoom('nowhere'));
check('every place to play is in the shop, included', [...WORLD_IDS, ...ROOM_KINDS].every(r => PRODUCTS.some(p => p.kind === 'room' && p.value === r && p.access === 'included')));
check('Kurdish boards and pieces start on the terrace', defaultRoom('kurdish', 'wood') === 'terrace' && defaultRoom('classic', 'kurdish') === 'terrace');

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
