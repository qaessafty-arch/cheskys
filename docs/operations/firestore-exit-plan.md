# Leaving Firestore's daily read limit (plan, Dec 2026)

Why: the Firestore database is on the free tier and its daily read limit cannot be raised,
even with billing. Render Postgres has no per-read limit and is already paid for.
Firebase Auth (sign-in) stays; only data moves.

## Where things stand (15 Dec 2026)

- Already on Postgres: online games, matchmaking queue, rooms, in-game chat (`MATCH_STORE=postgres`).
- Built but switched off (`VITE_PG_SOCIAL`, `VITE_PG_GAMES`): friends, blocks, notifications,
  direct messages, game logs, respect/executions stats, Postgres leaderboard, tournaments,
  puzzles, feedback, announcements (`/api/v2`, `server/db/api/router.ts`).
- Still Firestore only:
  - Online rating results: the server writes them with `firestoreRatings` (server.ts `onlineRatings`).
  - Profile load at sign-in (`AuthContext`: `getDoc(users/{uid})`), profile edits, usernames.
  - KÛRO ledger, Academy top-ups, shop catalog and stats (`server/academy`, `server/shop`).
  - Presence check-ins, maintenance flag, sign-out list (`revoked_sessions`), staff and Command Center.
- Data: Postgres holds the same 2 accounts as Firestore after the demo reset.
- Backup: run 49512099139 (15 Dec) passed export, Firestore restore drill, Postgres dump and
  restore drill, encryption and upload.

## Steps (each tested, each its own deploy, rollback = switch off)

1. Ratings: the server writes online results to Postgres as well as Firestore (both, so either
   side can be switched back). Test: two-browser rated game, both stores agree.
2. Turn on `VITE_PG_GAMES` for the build: leaderboard, stats and game logs read Postgres.
3. Profiles: load and edit the profile through `/api/v2/me`; usernames in Postgres.
4. Turn on `VITE_PG_SOCIAL`: friends, notifications, messages.
5. KÛRO ledger and shop in Postgres (money-related: needs its own review and approval).
6. Presence, maintenance flag, sign-out list, Command Center.
7. Firestore kept read-only for a few weeks as a backup, then retired with approval.

Every step needs the owner's go-ahead before it goes live.
