// Run with: npx tsx server/matchmaking/preciseClock.test.ts
// The server's game clock: a player who runs out of time loses on the server, the clock that runs
// is the side to move's, increments are added, a paused clock never flags, and a move sent after
// the time ran out is recognised as late (isOutOfTime) before it is played.
import { PrecisionMatchClock } from './preciseClock';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function main() {
  {
    const flags: string[] = [];
    const c = new PrecisionMatchClock(0.2, 0, f => flags.push(f));
    c.start();
    check('a fresh clock is not out of time', !c.isOutOfTime());
    await sleep(350);
    check('white flags when white runs out', flags.join() === 'w', flags.join());
    check('after the flag, white is out of time (a late move is refused)', c.isOutOfTime());
    check('lag allowance does not bring back a flag that already fell', c.isOutOfTime(800));
    c.destroy();
  }
  {
    const flags: string[] = [];
    const c = new PrecisionMatchClock(10, 2, f => flags.push(f));
    c.start();
    await sleep(120);
    const s = c.switchTurn(0);
    check('after white moves, black is to move', s.activeColor === 'b');
    check('white keeps time minus the move, plus the 2 s increment', s.whiteMs > 11500 && s.whiteMs <= 12000, String(s.whiteMs));
    check('black has not lost any time yet', s.blackMs >= 9950, String(s.blackMs));
    c.destroy();
    check('no flag in a normal game', flags.length === 0);
  }
  {
    const flags: string[] = [];
    const c = new PrecisionMatchClock(0.15, 0, f => flags.push(f));
    c.start();
    c.pause();
    await sleep(250);
    check('a paused clock never flags', flags.length === 0);
    check('a paused clock with time left is not out of time', !c.isOutOfTime());
    c.resume();
    await sleep(300);
    check('after resuming, the remaining time runs out and flags', flags.join() === 'w', flags.join());
    c.destroy();
  }
  {
    const flags: string[] = [];
    const c = new PrecisionMatchClock(0.15, 0, f => flags.push(f));
    c.start();
    c.destroy();
    await sleep(250);
    check('a destroyed clock never flags', flags.length === 0);
  }
  console.log(`\nResults: ${passed} passed, ${failed} failed.`);
  if (failed) process.exit(1);
}
main();
