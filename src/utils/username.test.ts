// Run with: npx tsx src/utils/username.test.ts
import { readFileSync } from 'node:fs';
import { isReservedUsername, isValidUsername, normalizeUsername, profileLinkFor, RESERVED_USERNAMES, usernameProblem } from './username';
import { suggestionFrom } from '../components/social/UsernamePicker';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`PASS: ${name}`); } else { failed++; console.log(`FAIL: ${name} ${detail}`); }
};

check('lowercases and drops @', normalizeUsername('  @Qays_K ') === 'qays_k');
for (const ok of ['abc', 'qays.k', 'kurd_2024', 'a.b.c', '___', 'x'.repeat(20)]) check(`accepts ${ok}`, isValidUsername(ok));
for (const bad of ['ab', 'x'.repeat(21), '.abc', 'abc.', 'a..b', 'has space', 'émile', 'a-b', 'a/b', '']) check(`rejects "${bad}"`, !isValidUsername(bad));
check('uppercase is normalized, not rejected', isValidUsername('Qays'));
check('reserved names are blocked', !isValidUsername('admin') && usernameProblem('Sky') === 'That name is reserved.');
check('owner accounts may take reserved names', isValidUsername('sky', { privileged: true }));
check('reserved check is case-insensitive', isReservedUsername('@ADMIN'));
check('share link', profileLinkFor('Q.Brz', 'https://cheskys.app/') === 'https://cheskys.app/?u=q.brz');
check('suggestion from a display name', suggestionFrom('Qays Safty') === 'qays_safty');
check('suggestion strips accents and symbols', suggestionFrom('Émile-Zola!') === 'emile_zola');
check('suggestion has no double underscores', suggestionFrom('Q_ Brz') === 'q_brz');
check('no suggestion from too little', suggestionFrom('Jo') === '');

// The security rules must allow and reserve exactly the same names.
const rules = readFileSync('firestore.rules', 'utf8');
check('rules use the same pattern', rules.includes("name.matches('^[a-z0-9_]+([.][a-z0-9_]+)*$')"));
const block = rules.slice(rules.indexOf('function isReservedUsername'), rules.indexOf('function usernameClaimedBy'));
const inRules = [...block.matchAll(/'([^']+)'/g)].map(m => m[1]).sort();
check('rules reserve the same names', JSON.stringify(inRules) === JSON.stringify([...RESERVED_USERNAMES].sort()), JSON.stringify(inRules));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
