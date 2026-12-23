// Run with: npx tsx src/utils/reactions.test.ts
import { REACTIONS, REACTION_COOLDOWN_MS, REACTION_WINDOW_MAX, REACTION_WINDOW_MS, reactionAllowed, reactionLabel, stickerStatus } from './reactions';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); }
};

check('six reactions, each with a label', REACTIONS.length === 6 && REACTIONS.every(r => r.emoji && r.label));
check('labels are looked up by emoji', reactionLabel('👑') === 'Good game' && reactionLabel('🦄') === '');
check('the first reaction is allowed', reactionAllowed([], 1000).ok);
check('a second one inside the cooldown is not', !reactionAllowed([1000], 1000 + REACTION_COOLDOWN_MS - 1).ok);
check('and says how long to wait', reactionAllowed([1000], 2000).waitMs === REACTION_COOLDOWN_MS - 1000);
check('after the cooldown it is allowed again', reactionAllowed([1000], 1000 + REACTION_COOLDOWN_MS).ok);

const burst = Array.from({ length: REACTION_WINDOW_MAX }, (_, i) => i * REACTION_COOLDOWN_MS);
const afterBurst = burst[burst.length - 1] + REACTION_COOLDOWN_MS;
check('the window cap stops a steady stream', !reactionAllowed(burst, afterBurst).ok);
check('the cap lifts once the oldest reaction leaves the window', reactionAllowed(burst, REACTION_WINDOW_MS + 1).ok);
check('order of earlier times does not matter', reactionAllowed([...burst].reverse(), afterBurst).ok === false);

const list = ['https://cdn.example.com/a.png'];
check('a sticker on the staff list is shown', stickerStatus('https://cdn.example.com/a.png', list) === 'approved');
check('an address that is not on the list is never shown as a picture', stickerStatus('https://evil.example.com/x.png', list) === 'hidden' && stickerStatus('http://evil.example.com/x.png', list) === 'hidden');
check('an emoji is not a sticker', stickerStatus('🔥', list) === null);

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
