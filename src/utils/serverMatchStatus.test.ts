// Run with: npx tsx src/utils/serverMatchStatus.test.ts
import { sessionStatusFromServer } from './serverMatchStatus';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean) => { if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name}`); } };

check('the match document keeps its status', sessionStatusFromServer('starting', 'in_progress') === 'in_progress');
check('a waiting room stays waiting until the document changes', sessionStatusFromServer('active', 'waiting') === 'waiting');
check('a finished game is not reopened by the server', sessionStatusFromServer('active', 'checkmate') === 'checkmate');
check('server "starting" becomes in_progress when nothing is loaded', sessionStatusFromServer('starting', undefined) === 'in_progress');
check('server "active" becomes in_progress when nothing is loaded', sessionStatusFromServer('active', null) === 'in_progress');
check('server "waiting" stays waiting', sessionStatusFromServer('waiting', undefined) === 'waiting');
check('an unknown server word means waiting', sessionStatusFromServer('expired', undefined) === 'waiting');
check('nothing known means waiting', sessionStatusFromServer(undefined, undefined) === 'waiting');

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
