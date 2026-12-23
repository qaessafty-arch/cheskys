#!/usr/bin/env node
// Screens listed here use only the shared colours (src/styles/colours.css). This check fails
// when one of them writes a colour of its own again, or uses a name that does not exist.
// Run:  npm run colours:check
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SRC } from './palette-common.mjs';

const DONE = [
  'components/home/HomeDashboard.tsx',
  'components/home/ResumeGamePrompt.tsx',
  'components/MultiplayerLobbyView.tsx',
  'components/multiplayer/LiveGamesList.tsx',
  'components/multiplayer/ModernGameCreationModal.tsx',
  'components/multiplayer/ModernWaitingRoom.tsx',
  'components/OnlineMatchView.tsx',
  'components/InGameChatPanel.tsx',
  'components/CapturedPieces.tsx',
  'components/VoiceMoveDictator.tsx',
  'components/LiveHypeMeter.tsx',
  'components/StickerPicker.tsx',
  'components/multiplayer/ConnectionStatus.tsx',
  'components/multiplayer/ModernFloatingControls.tsx',
  'components/PuzzleMode.tsx',
  'components/DailyPuzzleView.tsx',
  'components/PuzzlePractice.tsx',
  'components/CoachPanel.tsx',
  'components/ChessAvatarModal.tsx',
  'components/RespectHonorBadge.tsx',
  'components/PanelContainer.tsx',
  'utils/dailyPuzzles.ts',
];

const css = readFileSync(join(SRC, 'styles', 'colours.css'), 'utf8');
const names = new Set([...css.matchAll(/--color-(ui-[a-z0-9-]+):/g)].map(m => m[1]));
const PROP = '(?:text|bg|border(?:-[trblxyse])?|ring|divide|outline|from|via|to|fill|stroke|placeholder|shadow|accent|caret|decoration)';
const OWN = new RegExp(String.raw`(?<![\w-])${PROP}-(?:(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})(?![\w-])|\[(?:#|rgb|hsl|var\(--(?!ui-)))`, 'g');
const NAMED = new RegExp(String.raw`(?<![\w-])${PROP}-(ui-[a-z0-9-]+)(\/[\w[\].%]+)?`, 'g');

const problems = [];
const lines = (file, text, re, say) => text.split('\n').forEach((line, i) => {
  for (const m of line.matchAll(re)) { const why = say(m); if (why) problems.push(`${file}:${i + 1}  ${why}`); }
});
for (const file of DONE) {
  lines(file, readFileSync(join(SRC, file), 'utf8'), OWN, m => `"${m[0]}…" is a colour of its own; use a shared name from src/styles/colours.css`);
}
const walk = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : []; });
for (const path of walk(SRC)) {
  lines(path.slice(ROOT.length + 1), readFileSync(path, 'utf8'), NAMED, m => (!names.has(m[1]) ? `there is no shared colour "${m[1]}"` : m[2] ? `"${m[0]}": shared colours take no opacity; use the soft or line version` : ''));
}
// A solid colour picks the label colour on it, which a hover-only background cannot do.
for (const path of walk(SRC)) {
  lines(path.slice(ROOT.length + 1), readFileSync(path, 'utf8'), /hover:bg-ui-(?:accent|success|warning|danger|chip)(?![\w-])/g, m => `"${m[0]}": the label would keep its old colour; use a soft version or hover:bg-ui-accent-hover`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`shared colours: ${DONE.length} files use only the ${names.size} shared names`);
