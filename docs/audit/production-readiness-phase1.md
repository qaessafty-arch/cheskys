# Cheskys production readiness: Phase 1 investigation

Date: 2026-12-08. Code at `main` 6c9f808. No application code was changed for this report.

Each finding says how it was established:
- **Verified**: observed directly (live request, test run, workflow log, or file contents).
- **From code**: read in the source but not yet exercised. These are tested in Phases 2 to 6.

## 1. Architecture as it runs today

| Part | Technology | Where it runs |
|---|---|---|
| Web app | React 19, Vite 6, Tailwind 4, three.js (3D board), motion | Vercel, static files only (cheskys.online) |
| Accounts | Firebase Auth: Google, email and password, phone, Apple; local "guest" profiles | Firebase (Spark, no-cost plan) |
| Data | Firestore, named database `ai-studio-remixchesskys-…`, rules in `firestore.rules` (about 1,000 lines) | Firebase |
| Online games | Firestore documents in `online_matches`, written by the two players' browsers | Browser + Firestore |
| Game server | Express + Socket.IO (`server.ts`, `server/matchmaking/engine.ts`): matchmaking, server move validation, session cookie, AI coach, fair-play queue, leaderboard API | Deployed on Render at `https://cheskys.onrender.com` (Starter plan), but **not connected** to cheskys.online |
| Chess rules | chess.js 1.4 everywhere games are played; a separate in-house engine (`src/engine`, perft-tested) for bots | Browser |
| CI | GitHub Actions: typecheck and build only | GitHub |

The client is written to work with or without the game server. Most server calls have a Firestore fallback, so the site runs on Vercel alone. The cost is that every server-side guarantee is missing for players on cheskys.online (see C1).

## 2. Baseline measurements (Verified)

- Unit tests (`npm test`): 34 suites, **1,766 checks passed, 0 failed**, 46 s.
- Typecheck (`tsc --noEmit`): passes (after PR #67).
- `npm audit --omit=dev`: **0 known vulnerabilities**.
- Web build: succeeds in 35 s, 88 JS files, 4.2 MB raw.
- First load downloads about **560 KB of gzipped JavaScript** before the app starts: main bundle 231 KB, Firebase 174 KB, plus motion, i18n, icons, React and chess.js.
- Production headers on cheskys.online: HSTS (2 years), CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy are all present.

## 3. Findings by severity

### CRITICAL

**C1. The game server runs on Render, but cheskys.online does not use it.** *Verified on Vercel; Render status not re-checked from here.*
The server was deployed to `https://cheskys.onrender.com` earlier (its health check returned ok at the time). The planned next step, a rewrite in `vercel.json` sending `/api/*` to Render, was never added. The web app calls `/api/...` and `/socket.io/` on its own origin, so on cheskys.online both return 404 from Vercel. Everything in `server.ts` is unavailable to real players:
- the Socket.IO channel the online view connects to;
- server move validation (`/api/chess/validate-move`);
- the signed session cookie, and with it the AI coach, game recap and fair-play review;
- server room creation and join (`/api/games`, `/api/rooms/join`);
- the server leaderboard (the client falls back to reading Firestore directly, up to 500 profiles per view).

The browser retries the socket up to 10 times per page and treats the failure as "connected" (see M5).

Connecting the two takes care:
- A Vercel rewrite covers the REST calls with the same domain, so cookies keep working.
- Vercel rewrites do not carry WebSocket upgrades. Socket.IO would either run over HTTP long-polling through the rewrite, or connect directly to `cheskys.onrender.com`. The direct connection needs CORS limited to cheskys.online, and the session would have to reach the socket without a same-site cookie.

**C2. Online results and ratings are decided by the players' browsers.** *From code: `firestore.rules` and `onlineMatchService.ts`.*
- Either player can write any `fen`, `status`, `winner` and clock value to the match document. The rule `isValidOnlineMatch` only checks that `fen`, `status`, `turn` and `id` exist and that `status` is one of the known values.
- On matches with a guest seat, a visitor who is not signed in can update the match (rule branch `request.auth == null && hasGuestSeat(...)`).
- Each player writes their own Elo. The rules allow +50 per write, 5 seconds apart, for a self-declared win, with no link to a finished game.

A player can therefore declare themselves the winner, set the opponent's clock to zero, or raise their own rating without playing. Fixing this properly needs a trusted writer, such as the game server or a Cloud Function. That is an architectural decision (see section 5).

### HIGH

**H1. Online clocks appear not to run, and nobody loses on time.** *From code.*
The clock only ticks once `session.moves` is non-empty (`OnlineMatchView.tsx`, around line 816). `sendOnlineMove` never writes `moves`, so every snapshot from Firestore carries `moves: []`. No code path in the online view writes a `timeout` result. To confirm with two real browsers in Phase 4.

**H2. Disconnects and abandoned games are never detected in production.** *From code.*
Opponent presence comes only from Socket.IO events (`opponentDisconnected`, `playerReconnected`), and the socket server is missing (C1). `isOpponentPresent` starts `true` and stays `true`. A game where one player leaves stays `in_progress` with no result.

**H3. A failed move write leaves the board wrong, and simultaneous writes overwrite each other.** *From code.*
- The mover's board updates before the write (`handleMakeMove`). If `sendOnlineMove` fails, the error only goes to the console. The board keeps a move the opponent never receives, and the turn has passed, so the game stalls.
- Writes are plain `updateDoc` calls with no check of the previous position. Two writes, such as two tabs or a bot move racing a player move, are decided by whichever lands last.

**H4. The tested match logic is not used by live games.** *From code.*
`src/services/matchRules.ts` already has timestamp-based clocks, move verification against the full move list, flag-fall with insufficient-material draws (`computeMoveUpdate`, `computeTimeoutUpdate`, `verifySession`), and unit tests. The live online view uses its own simpler logic instead. Only the matchmaking helpers from that file are used.

**H5. Firestore rules in the repository are not being deployed.** *Verified from the workflow log.*
The `Deploy Firestore rules` workflow skips its deploy step on every run because the `FIREBASE_SERVICE_ACCOUNT` secret is not set. The run still shows as green. Unless the rules were published by hand, the security work merged in recent PRs is not live. Whether the live rules match the repository is unknown.

**H6. The Firebase project is on the free Spark plan with "AI shared quota" limits.** *Verified from your console screenshot.*
Spark has daily read and write caps and no scheduled backups or point-in-time recovery. The direct leaderboard read (up to 500 documents per visit) uses the read quota quickly. There is no backup of player data.

### MEDIUM

**M1.** If Apple sign-in fails for any reason, the app silently switches the player to a local guest profile instead of showing the error (`signInWithApple`). *From code.*

**M2.** Account deletion deletes the Firestore profile before the Firebase account. If Firebase refuses (for example `auth/requires-recent-login`), the account survives without a profile, and the next sign-in creates a fresh one with stats reset. *From code.*

**M3.** If the profile read fails at sign-in, the app shows an invented in-memory profile (a founder sees Elo 3000). It looks real but is not saved. *From code.*

**M4.** The online game view has no error boundary of its own. A render error there falls through to the app-wide boundary and takes the whole app down. The board and clock components have their own boundaries. *From code.*

**M5.** Errors are hidden in two places. `onConnectError` sets the status to `connected`. A global handler in `main.tsx` swallows every error or rejection whose message mentions "WebSocket" or "vite", which was meant for development only. *From code.*

**M6.** About 560 KB of gzipped JavaScript loads before first render. That is slow on weak phones and mobile networks. *Verified size; impact to be measured in Phase 8.*

**M7.** CI runs only typecheck and build. The 1,766 unit checks, the Firestore rules tests and the browser tests never run on a pull request. *Verified.*

**M8.** cheskys.online is not yet confirmed as a Firebase Auth authorized domain. Without it, Google sign-in on the custom domain fails. *Pending your console check.*

**M9.** No error monitoring service is configured. Production errors are only visible in each player's browser console. *Verified: none in code or dependencies.*

### LOW

**L1.** About 19 one-off scripts and a 443 KB `page.html` are tracked at the repository root (`fix-*.js`, `patch*.js`, `fix_v*.py`, `screenshot*.cjs`, `test_room.mjs` and others).

**L2.** The Socket.IO server accepts any origin (`cors: { origin: '*' }`). This matters once the server is deployed.

**L3.** The online view listens to many alias event names for the same message (`move_made`, `moveMade`, `opponent_move` and others), which is a sign of duplicated protocol handling.

## 4. Not yet assessed

These are covered by the later phases with real tests:
- authentication lifecycle in a browser (Phase 2);
- chess rules through the actual UI (Phase 3);
- two-browser multiplayer (Phase 4);
- mobile at 360, 390 and 430 px (Phase 5);
- crash reproduction (Phase 6);
- runtime performance and memory (Phase 8).

## 5. Decisions that need your approval (architectural)

1. **Where game authority lives (C1, C2, H2).** The options:
   - **A.** Connect cheskys.online to the server already running on Render: a `vercel.json` rewrite for `/api/*`, and Socket.IO either through the rewrite (long-polling) or direct to Render. Then make the server the only writer of results and ratings.
   - **B.** Keep Vercel only and move result and rating writes into Firebase Cloud Functions. This needs the Blaze (pay-as-you-go) plan.
   - **C.** Keep the current browser-only model and accept that rated results can be forged. Phase 4 then hardens what it can within the rules.
2. **Firebase plan (H6).** Blaze is needed for backups, Cloud Functions and higher quotas.

Fixes that do not need a decision and can go ahead within the current architecture:
- H1, H3 and H4: use `matchRules` for clocks and timeouts, and write moves in a transaction that checks the previous position;
- a Firestore presence heartbeat for H2;
- M1 to M5, M7 and L1.

## 6. Update: connecting cheskys.online to the game server

You chose to keep Vercel for the site and connect it to the server on Render (option A, first half). The connection is built in this pull request and is **not live until it is merged and both sides are deployed**.

How it works:
- `vercel.json` forwards `/api/*` to `https://cheskys.onrender.com/api/*`. The browser still talks to cheskys.online, so the sign-in cookie stays on the site's own domain.
- The live connection (Socket.IO) goes straight from the browser to `cheskys.onrender.com`, because Vercel cannot forward it. Only the site's own addresses may open it (`ALLOWED_ORIGINS` overrides the list). A signed-in player proves who they are with their Firebase sign-in token, which the server checks with Firebase. Guests connect as before.
- Behind Vercel every request comes from Vercel's network, so the server reads the player's real address from Vercel's `x-vercel-forwarded-for` header for its rate limits. Trade-off: someone calling `cheskys.onrender.com` directly can set that header themselves and dodge the per-address limits. The limits it affects guard cheap checks, sign-in (which still needs a valid Firebase token) and the AI coach (which also has a per-account daily cap). `CLIENT_IP_HEADER=none` turns it off.

Problems found while testing it with two separate browsers (Verified):

**N1 (HIGH, fixed here). "Create Room" in the lobby never saved the room.** The room was written with an empty (`undefined`) value for the colour the host was not playing. Firestore refuses that, and `safeSetDoc` hides the error, so the friend got "room not found". Once `/api` works, the join code falls back to the server and builds a game with a placeholder "Host" player, which made the real host a spectator in their own game (N4). Fixed by writing only the host's own seat.

**N2 (HIGH, fixed here). The server never treated browser-started games as live.** It copied the browser's status word `in_progress`, which is not one of its own. So disconnect notices, the abandon and abort timers and the server clock never ran for any real online game. Now such a game starts as `starting` (or `active` mid-game), and the first move starts the clock.

**N3 (fixed here).** The game screen copied the server's status into its own state, so after N2 the board froze on "Match STARTING". The match document now owns the status; the server's word only fills a missing status, translated.

**N4 (MEDIUM, not fixed).** When the joiner cannot find a room in Firestore but the server knows it, the join code writes a game with a made-up "Host" player (`host_server`). With N1 fixed this only happens if the host's own save failed, but the result is always a broken game. Better to show "room not found".

**N5 (HIGH, not fixed, needs Phase 2).** In the Firestore emulator with this repository's rules, profile writes to `users/{uid}` are refused with "maximum of 1000 expressions to evaluate has been reached" (rules lines 545 and 549). Whether live players are affected depends on which rules are live (H5).

Effect on the earlier findings: H1 improves (clocks now count down during online games, driven by the server), and H2 is fixed while the server is reachable. Losing on time is still not recorded in the match document.

Tested locally (two separate Chromium processes, two Firebase accounts on the emulators, the production server build, a proxy playing Vercel's part):
- 29 checks on the connection: sign-in through the proxy, cookie on the site, socket to the server, moves relayed both ways, impersonation refused, other websites refused, forged and missing tokens refused, guests allowed, separate rate limits per player, disconnect notice.
- 13 checks through the real lobby UI: create room, join by code, both players seated correctly, moves both ways, clocks running, no page errors.
