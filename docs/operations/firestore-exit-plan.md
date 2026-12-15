# Leaving Firestore's daily read limit (plan, Dec 2026)

Why: the Firestore database is on the free tier and its daily read limit cannot be raised,
even with billing. Render Postgres has no per-read limit and is already paid for.
Firebase Auth (sign-in) stays; only data moves.

## Where things stand (15 Dec 2026, evening)

Live on www.cheskys.online:
- Online games, queue, rooms, in-game chat in Postgres (`MATCH_STORE=postgres`).
- Step 1: online rating results copied to Postgres (`RATINGS_TO_POSTGRES=1`).
- Step 2: leaderboard, stats and game history from Postgres (`VITE_PG_GAMES=1`).
- Step 4: friends, requests, notifications, direct messages and online status in Postgres
  (`VITE_PG_SOCIAL=1`; check-ins go to `PUT /api/v2/me/presence`).
- Step 6 (the parts that cost reads):
  - Session checks: the server watches ended sessions and signed-out session ids live instead of
    reading each signed-in player's profile every minute (`server/security/revocationWatch.ts`,
    `REVOCATION_WATCH=0` turns it off).
  - Settings documents (maintenance, platform switches, locks, stickers, About Us): the server
    watches them once and serves `GET /api/system-config/:name`; browsers no longer read them
    (`server/system/configRelay.ts`, `CONFIG_RELAY=0` turns it off; browsers then read Firestore).
- KÛRO wallet views remembered on the server for 5 minutes, forgotten on every change
  (`server/academy/ledgerCache.ts`). The ledger itself stays in Firestore.
- Fewer profile reads per browser (tab-return recheck at most every 2 minutes).

Still in Firestore, on purpose for now:
- Profiles (load at sign-in, edits, usernames, restrictions, roles). About 5 reads per signed-in
  page load. Moving them touches sign-in, moderation and the security rules: a larger change.
- KÛRO ledger, purchases, top-ups (money; reads are now cached).
- Command Center (staff only, small volume).
- Step 7 (Firestore read-only, then retired) needs the steps above first and a few weeks of
  watching.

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
