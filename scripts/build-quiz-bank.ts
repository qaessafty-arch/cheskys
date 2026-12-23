// Writes the finished quiz library the app loads. Run: npm run quiz:build
import { writeFileSync } from 'node:fs';
import { buildQuizBank } from '../src/academy/quizBuild';

const bank = buildQuizBank();
writeFileSync(new URL('../src/academy/quizBank.json', import.meta.url), '[\n' + bank.map(q => JSON.stringify(q)).join(',\n') + '\n]\n');
console.log(`quizBank.json: ${bank.length} questions`);
