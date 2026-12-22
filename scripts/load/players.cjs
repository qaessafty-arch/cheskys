// How many people one game server carries: guests paired into real games who keep moving, and
// others watching the games list. Results are in docs/operations/CAPACITY.md.
//
// For a server on this machine only (it opens thousands of connections):
//   npm run build && PORT=3200 NODE_ENV=production DATABASE_URL=<throwaway> MATCH_STORE=postgres npm start
//   node scripts/load/players.cjs --players 400 --watchers 200 --seconds 20 --port 3200 --pid <server pid>
const fs = require('node:fs');
const { io } = require('socket.io-client');
const { Chess } = require('chess.js');

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : Number(process.argv[i + 1]); };
const PLAYERS = arg('players', 200), WATCHERS = arg('watchers', 50), SECONDS = arg('seconds', 20), PID = arg('pid', 0);
const URL = `http://127.0.0.1:${arg('port', 3200)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const at = (list, p) => (list.length ? Math.round([...list].sort((a, b) => a - b)[Math.floor(list.length * p)]) : null);

const seen = { messages: 0, moves: 0, refused: 0, started: 0, lists: 0, listsFailed: 0 };
const moveMs = [], pairMs = [], listMs = [];

// Processor seconds used by the server so far, and its memory in MB (Linux).
const cpu = () => { if (!PID) return 0; const f = fs.readFileSync(`/proc/${PID}/stat`, 'utf8').split(' '); return (Number(f[13]) + Number(f[14])) / 100; };
const memory = () => (PID ? Math.round(Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${PID}/status`, 'utf8'))[1]) / 1024) : null);

async function guest(i) {
  // Each guest comes from its own address, as the server sees it behind its proxy.
  const headers = { 'content-type': 'application/json', 'x-forwarded-for': `9.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` };
  return (await fetch(`${URL}/api/guest/token`, { method: 'POST', headers, body: '{}' })).json();
}

function connect(auth) {
  return new Promise((ok, no) => {
    const s = io(URL, { auth, transports: ['websocket'], forceNew: true, reconnection: false });
    s.onAny(() => seen.messages++);
    s.on('connect', () => ok(s));
    s.on('connect_error', no);
  });
}

async function inBatches(n, make) {
  const out = [];
  for (let i = 0; i < n; i += 40) out.push(...await Promise.all(Array.from({ length: Math.min(40, n - i) }, (_, k) => make(i + k))));
  return out;
}

async function readList() {
  const t = performance.now();
  seen.lists++;
  try {
    const r = await fetch(`${URL}/api/v2/live/query`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ collection: 'online_matches', where: [['status', 'in', ['in_progress', 'active', 'ready']]], limit: 30 }) });
    await r.text();
    if (!r.ok) seen.listsFailed++;
    listMs.push(performance.now() - t);
  } catch { seen.listsFailed++; }
}

let running = true;
function play(s) {
  const asked = performance.now();
  s.once('match_found', (m) => {
    seen.started++;
    pairMs.push(performance.now() - asked);
    const board = new Chess(), mine = m.white.uid === s.uid ? 'w' : 'b';
    let sentAt = 0, thinking = false;
    const move = async () => {
      if (thinking || board.turn() !== mine) return;
      thinking = true;
      await sleep(2000 + Math.random() * 4000);
      thinking = false;
      const moves = board.moves({ verbose: true });
      if (!running || board.turn() !== mine || !moves.length) return;
      const pick = moves[Math.floor(Math.random() * moves.length)];
      sentAt = performance.now();
      s.emit('makeMove', { matchId: m.matchId, from: pick.from, to: pick.to, promotion: pick.promotion }, (r) => { if (r?.error) seen.refused++; });
    };
    s.on('move_made', (d) => {
      const wasMine = board.turn() === mine;
      board.load(d.fen);
      if (wasMine && sentAt) { moveMs.push(performance.now() - sentAt); sentAt = 0; seen.moves++; }
      void move();
    });
    s.emit('join_match', { matchId: m.matchId });
    void move();
  });
  s.emit('join_queue', { rating: 1200, pool: 'rapid_10+0', rated: false });
}

(async () => {
  const players = await inBatches(PLAYERS, async (i) => { const g = await guest(i + 1); const s = await connect({ uid: g.uid, guestToken: g.token }); s.uid = g.uid; return s; });
  const watchers = await inBatches(WATCHERS, async () => { const s = await connect({}); s.emit('db:subscribe', 'live:online_matches'); return s; });
  // As the app does: read the list again after a notice, not all at the same moment.
  for (const s of watchers) {
    let waiting = false;
    s.on('live:col', () => { if (waiting) return; waiting = true; setTimeout(async () => { await readList(); waiting = false; }, 2000 + Math.random() * 1500); });
  }
  players.forEach(play);
  await sleep(12_000); // pairing and first moves
  const before = { ...seen }, cpu0 = cpu(), t0 = Date.now();
  moveMs.length = 0; listMs.length = 0;
  await sleep(SECONDS * 1000);
  running = false;
  const s = (Date.now() - t0) / 1000;
  console.log(JSON.stringify({
    players: players.length, watchers: watchers.length, paired: seen.started, pairedMsP95: at(pairMs, 0.95),
    movesPerSecond: Math.round((seen.moves - before.moves) / s), moveMsMiddle: at(moveMs, 0.5), moveMsP99: at(moveMs, 0.99), movesRefused: seen.refused,
    listsPerSecond: Math.round((seen.lists - before.lists) / s), listMsP95: at(listMs, 0.95), listsFailed: seen.listsFailed,
    messagesPerSecond: Math.round((seen.messages - before.messages) / s),
    processorPercent: PID ? Math.round(((cpu() - cpu0) / s) * 100) : null, memoryMb: memory(),
  }, null, 2));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
