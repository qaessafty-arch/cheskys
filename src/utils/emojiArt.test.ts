import { existsSync, readdirSync, statSync } from 'node:fs';
import { EMOJI_ART, emojiArtUrl, splitEmoji } from './emojiArt';
import { REACTIONS } from './reactions';
import { HONOR_RANKS } from './respectSystem';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };
const file = (e: string) => `public${emojiArtUrl(e)}`;

check('every emoji has its picture', EMOJI_ART.every(e => existsSync(file(e))));
check('no picture without an emoji', readdirSync('public/emoji').filter(f => f.endsWith('.webp')).length === EMOJI_ART.length);
check('pictures are small (under 6 KB each)', EMOJI_ART.every(e => statSync(file(e)).size < 6 * 1024));
check('all reactions are drawn', REACTIONS.every(r => emojiArtUrl(r.emoji)));
check('all rank badges are drawn', HONOR_RANKS.every(r => emojiArtUrl(r.badge)));
check('with or without the picture mark', emojiArtUrl('☀️') === '/emoji/2600.webp' && emojiArtUrl('☀') === '/emoji/2600.webp');
const parts = splitEmoji('Rematch? ⚔️ ok 🔥🔥');
check('text around emojis is kept', parts.map(p => p.text).join('') === 'Rematch? ⚔️ ok 🔥🔥' && parts.filter(p => p.art).length === 3);
check('other emojis stay as they are', splitEmoji('🦄 hi').every(p => !p.art));
check('a longer emoji is never cut apart', ['🏳️‍🌈', '👏🏽', '❤️‍🔥', '👍🏿'].every(e => splitEmoji(e).every(p => !p.art)));
check('plain text is one part', splitEmoji('Good game').length === 1 && splitEmoji('').length === 0);
process.exit(failed ? 1 : 0);
