import { DESTINATIONS, botPath, matchPath, pageFromPath, pathFor } from './router';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { if (ok) passed++; else { failed++; console.log(`FAIL ${name}`); } };

check('seven destinations', DESTINATIONS.length === 7);
check('the root is Command', pageFromPath('/next') === 'command' && pageFromPath('/next/') === 'command' && pageFromPath('/next/index.html') === 'command');
check('every destination round-trips', DESTINATIONS.every(d => pageFromPath(pathFor(d.id)) === d.id));
check('a trailing slash and capitals are forgiven', pageFromPath('/next/Play/') === 'play');
check('an unknown address is not a page', pageFromPath('/next/nothing') === null && pageFromPath('/next/play/extra') === null);
check('an address outside /next is not a page', pageFromPath('/play') === null && pageFromPath('/nextdoor') === null);

check('a game has its own address', pageFromPath('/next/match') === 'match' && matchPath('A B', true) === '/next/match?id=A%20B&watch=1');

check('so has a bot game', pageFromPath(botPath) === 'bot');

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
