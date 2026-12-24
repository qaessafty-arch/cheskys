import assert from 'node:assert';
import { SHOP_ITEMS } from '../../academy/economy';
import { WORLDS } from '../arena/worlds';
import { OWNED_WORLDS } from './owned';
import { contrast, hsl, mix, paletteOf } from './palette';

assert.equal(hsl(0, 1, 0.5), '#ff0000'); assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
assert.equal(contrast('#000000', '#ffffff'), 21);

const sold = SHOP_ITEMS.filter(i => i.category === 'theme' || i.category === 'identity').map(i => `own-${i.value}`).sort();
assert.deepEqual(OWNED_WORLDS.map(w => w.id).sort(), sold, 'every theme the shop sells is a world');
assert.equal(WORLDS.filter(w => !w.tones).length, 1, 'only the first world wears the Cheskys colours');

const FIXED = { success: '#3FB97A', warning: '#E0A83A', danger: '#F0716B' };
for (const w of [...WORLDS, ...OWNED_WORLDS]) {
  if (!w.tones) continue;
  const p = paletteOf(w.tones), least = (a: string, b: string, n: number, what: string) => assert(contrast(a, b) >= n, `${w.name}: ${what} ${contrast(a, b).toFixed(2)}`);
  for (const on of ['background', 'surface', 'surface-raised']) {
    for (const t of ['text-primary', 'text-secondary', 'accent-text']) least(p[t], p[on], 4.5, `${t} on ${on}`);
    for (const [n, c] of Object.entries(FIXED)) least(c, p[on], 4.5, `${n} on ${on}`);
    least(p.accent, p[on], 3, `accent on ${on}`);
  }
  least(p['text-muted'], p.surface, 4.5, 'muted on surface');
  least('#ffffff', p['accent-strong'], 4.5, 'buttons'); least('#ffffff', p['accent-hover'], 4.5, 'pressed buttons');
  least('#ffffff', p['board-dark'], 4.5, 'names on dark squares'); least(p.background, p['board-light'], 4.5, 'names on light squares');
  least(p['board-light'], p['board-dark'], 1.8, 'light and dark squares');
}
console.log('looks: ok');
