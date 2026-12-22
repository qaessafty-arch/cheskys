# Cheskys architecture (production, December 2026)

Status words used here: **verified** (seen working: test run, live check or log), **implemented**
(code exists, not proven live), **planned** (not built).

## 1. What runs where

```
 Players (browser / phone)
   │  https://www.cheskys.online   (cheskys.online → 301 → www)
   ▼
 Render web service "cheskys"  (Starter, 1 instance, Oregon, Node 22, auto-deploy from main)
   Express + Socket.IO  (server.ts, bundled to dist/server.cjs)
   ├─ serves the React/Vite app (dist/) with SPA fallback; unknown /api → JSON 404
   ├─ /api/*            REST: sessions, academy/KÛRO, shop, tournaments, feedback, Stripe webhook
   ├─ /api/v2/*         Postgres API (mounted because DATABASE_URL is set; used only behind switches)
   ├─ /socket.io        game server: MatchmakingEngine (server/matchmaking/engine.ts)
   └─ /api/health, /api/health/deep
        │                         │                               │
        ▼                         ▼                               ▼
 Firebase Authentication    Cloud Firestore (Spark)          Render Postgres "cheskys-db"
 (Google sign-in, tokens)   named DB, asia-east1             FREE plan, Oregon, v18
 free, no Blaze needed      profiles, KÛRO, shop, settings   expires 2027-01-08, no HA
                            (see §3)                          live games, friends, messages

 GitHub Actions (free minutes, private repo):  CI gate · hourly uptime check · weekly encrypted backup
```

## 2. Decisions for a no-Blaze, $5/month setup

| Area | Decision | Why |
|---|---|---|
| Sign-in | Keep Firebase Authentication | Free on Spark, works from Iraq, already integrated with sessions (D1). It does not need Firestore. |
| Main data | Keep Firestore as the single source of truth **for now** | Every critical feature (games, ratings, KÛRO, shop, tournaments, staff roles) is built and tested on it. Moving money and competitive records is only safe once a durable, non-expiring Postgres with backups exists. |
| Postgres | Do **not** make the current Render free Postgres primary | It expires on 2027-01-08 and has no backups. A paid Render Postgres is about $6/month (over the $5 limit; owner decision). A free external Postgres (for example Neon's free tier, no card needed) is the in-budget option; the owner must create it. |
| Backups | GitHub Actions weekly logical backup of both databases, encrypted, 90-day retention, restore drill each run | Firestore managed backups and PITR need Blaze. This costs $0 and stores backups outside Render and Firebase. |
| Monitoring | /api/health/deep + hourly GitHub uptime check (+ free external monitor, owner) | $0. |
| Game safety without a database | In production new online games are refused while games cannot be saved | No silent memory-only games (Part 7). |

Spark quotas that bound the app (per day): 50,000 document reads, 20,000 writes, 20,000 deletes;
1 GiB stored; 10 GiB/month egress. The biggest writer is the game server (one write per accepted
move). Roughly 20,000 moves a day across all games is the ceiling before writes fail; when they
fail, new games pause automatically (see §5) and resume when the quota resets.

## 3. Firestore dependency map (source of truth today)

Server (Admin SDK through `leaderboardDb()` in `server.ts`):

| Data | Collections | Code |
|---|---|---|
| Online games (state, moves, clocks, result) | `online_matches` | `server/matchmaking/matchStore.ts` `firestoreMatchStore`, `engine.ts` `persist`, `restoreLiveMatches` |
| Online ratings | `users`, `rated_games` | `server/ratings/firestoreRatings.ts` |
| KÛRO wallet, ledger, lessons, quizzes, purchases, Stripe credit, refunds | `academy/{uid}`, `academy/{uid}/ledger`, `academy_topups` | `server/academy/ledger.ts` |
| Shop prices and stats | `shop_catalog`, `shop_stats`, `shop_failures` | `server/shop/store.ts` |
| Tournaments | `tournaments`, `online_matches` | `server/tournaments/bracket.ts` |
| Chain locks, staff roles | `lock_grants`, `staff` | `server/security/chainLocks.ts`, `staffRoleResolver` |
| Sign-out records | `revoked_sessions` | `server.ts` session validator |
| Feedback inbox, admin audit | `feedbacks`, `admin_audit` | `server.ts` |
| Health probes | `_system_health_` | `server.ts` deep health, `matchStore.probe` |

Browser (Firebase client SDK, guarded by `firestore.rules`): profiles (`users`, `usernames`),
rooms and matchmaking queue, friends, blocks, notifications, direct messages, authored puzzles,
game logs, announcements, system configs and health, and the Command Center collections
(`staff`, `admin_audit`, `security_events`, `moderation_events`, `investigations`,
`security_reviews`, `incidents`, `config_history`, `export_jobs`).

## 4. PostgreSQL (implemented, not the source of truth)

- Code: `server/db/` — pool (`pool.ts`), migrations runner with advisory lock and checksums
  (`migrate.ts`, applied at start by `bootstrap.ts`), repositories (`repo/*.ts`), `/api/v2`
  router (`api/router.ts`), live updates (`realtime.ts`), one-way Firestore copy (`copy/`).
- Schema: `server/db/migrations/0001`–`0011` (users, user_private, usernames, matches, game_logs,
  friend_requests, friendships, blocks, notifications, staff, admin_audit, system_configs,
  config_history, security_events, matchmaking, match_chat, direct_chats, dm_messages,
  direct_chat_reads, tournaments, tournament_players, authored_puzzles, puzzle_likes, feedbacks,
  announcements, copy_progress, copy_runs, live_docs). Design notes: `docs/postgres-design.md`.
- Use today: only browsers that turn on `VITE_PG_SOCIAL` / `VITE_PG_GAMES` / `VITE_PG_MATCHES`
  (build) or the matching localStorage switch. No production build has them, so nobody uses it.
- Its data is a snapshot from the last Firestore copy (logs: "everything is already copied").
- Tests: `npm run test:db` (needs `TEST_DATABASE_URL`), run in CI against Postgres 16.

### Migration plan (owner approval needed at each gate)

1. Owner provides a durable Postgres (Neon free, or Render paid with approval) and the backup
   workflow runs green against it.
2. Match persistence first: add `postgresMatchStore(pool)` implementing `MatchStore`
   (`load`, `save`, `listLive`, `probe`, `durable`), migration for the match columns, chosen in
   `server.ts` by a `MATCH_STORE=postgres` setting. Biggest Firestore write saving.
   **Built, not switched on (Dec 2026).** `postgresMatchStore` (server/matchmaking/matchStore.ts)
   saves games in `live_docs` (online_matches/{id}); the setting `MATCH_STORE=postgres` on the
   Render service switches the server *and* the browser build together (vite.config.ts builds it
   in, so they cannot disagree; there is no per-browser override). Games, the matchmaking queue,
   rooms and in-game chat then use Postgres. At the first start with the setting, games still in
   Firestore are copied once (`server/db/copy/matchesCopy.ts`, recorded in `copy_runs` as
   `live-matches-1`; a game already in Postgres is never overwritten) before games in progress are
   restored. Account deletion cleans the Postgres copies too. Rollback: remove the setting; the
   server goes back to Firestore (games played meanwhile stay only in Postgres).
   Tests: `server/matchmaking/postgresMatchStore.test.ts`, `server/db/copy/matchesCopy.test.ts`
   (TEST_DATABASE_URL), `tests/online-match-pg.e2e.cjs` (two browsers, restart, forgeries).
   The admin Command Center follows the same setting: overview counts, a player's games, the
   security scan, exports and the Database section read games, queue and rooms wherever they are
   kept (`/api/v2/live/count` and id-order pages), and label the Postgres rows.
3. Ratings and leaderboards (`firestoreRatings` → SQL with row locks), then tournaments.
4. KÛRO ledger and shop last (money): new tables with a balance row locked `FOR UPDATE`, unique
   payment references, a reconciliation report comparing every balance with Firestore before cutover.
5. Each step: copy with `server/db/copy` extended to the new stages, freeze writes during the
   switch, compare counts and balances, keep Firestore read-only for one week as rollback.

## 5. Online game reliability (verified in tests)

- The server is authoritative: legal moves, seats, turns, clocks, draws, resignation, game end
  and results are decided on the server (D2; `matchAuthority.test.ts` 50 checks,
  `online-match.e2e.cjs` 27 checks).
- Every accepted move is saved with a version; a failed save is retried twice (0.5 s, 2 s).
- After 3 failed saves in a row the engine is **degraded**: running games continue, new games
  (queue, private rooms) are refused with "Online games are paused…", and a 30 s probe write
  re-opens play as soon as saving works. Production without database access refuses new games
  from the start. `/api/health/deep` reports `acceptingNewGames`.
- On restart, games in progress (under 6 h old) are restored with paused clocks (60 s grace).
- One instance only: matches live in that process. Do not add instances without a shared
  ownership and Socket.IO adapter design.
