# Cheskys 2.0: progress

| Date | Phase | State |
|---|---|---|
| 2026-12-23 | 0 Discovery | Documents written and approved. |
| 2026-12-23 | 1 Foundation | Built: shell, seven destinations, sign-in, one socket, offline notice. Only built with `VITE_NEXT=1`, so not on the live site. |
| 2026-12-23 | 2 Core chess | Built: matchmaking, rooms, open games, the online game, Watch. Uses the current services and game server; `OnlineMatchView` was not changed. |
| 2026-12-23 | 3 Platform: Identity | Built: the account's saved rating and record, its games, sign-out. Fixed for both apps: every finished online game now reaches both players' histories. |
| 2026-12-23 | 3 Platform: Competition | Built: leaderboard, tournaments (create, join, bracket, play, watch). Fixed for both apps: tournament games could not be played since games moved to Postgres. |
| 2026-12-23 | 3 Platform: Analysis | Built: free board, engine, PGN and FEN, review of one side's moves, a link that holds the game. Finished games and the history open in it. |

## Verified in Phase 0

- Code read from `main` at `7e661e9`; the audit (`b3d6650`, pull request #132, not yet in `main`) and its progress record.
- Audit items fixed since: CHESS-01, CHESS-02, CHESS-03, UX-01, UX-05, UX-06, A11Y-04, UI-03, PERF-01, and UI-01 for part of the app.

## Not verified

- Request and reply schemas beyond the core contracts in the integration map.
- PGN import and export; performance numbers; real phones.

## Phase 1 checks

- New: router 6/6, shell browser suite 26/26.
- Current app unchanged: unit suites, Themes 96/96, Home 169/169, online board 48/48, Find Match 27/27.
- Not done: translations of the new shell (English only), real phones, Google sign-in on the new page.

## Phase 2 checks

- New: game rules 19/19, two-player browser suite 63/63 with the live switches (`MATCH_STORE=postgres VITE_MATCH_STORE=postgres VITE_PG_GAMES=1 VITE_PG_SOCIAL=1 RATINGS_TO_POSTGRES=1`).
- Fixed on the way, also for the current app: the live and open game lists were in id order, so a full list kept the oldest games and never showed new ones. They are now newest first.
- Not in 2.0 yet: emoji reactions and stickers, looking back through moves, the 3D board, board and piece themes, bot games, tournaments.
- Not done: translations (English only), real phones, "online" status for friends while in 2.0.

## Phase 3 checks: Identity

- Found: online games reached the history only when the player won by checkmate. Losses, draws, resignations and timeouts were never saved, in either app.
- Now one recorder (`src/hooks/useOnlineHistory.ts`) saves each finished game once, with the rating change the server sent. Games from before this fix cannot be recovered, so the 2.0 record comes from the server's saved numbers, not from the history.
- Limit: the player's own browser saves the entry, so a game that ends after they closed the page is missing from the history (its rating is still right).
- Two-account browser suite 17/17, online history rules 8/8, game lines 5/5.

## Phase 3 checks: Competition

- Found: the server stored tournament games in Firestore while players and the game engine read games from Postgres, so a started bracket game opened as "not found". The bracket now uses the game server's own match store.
- Also fixed: a draw or a cancelled game left the bracket stuck (now the two play again); a missing game is made when a player opens it, which also repairs tournaments already under way; the tournament list is newest first.
- The leaderboard leaves out the pinned founder rows, which have no real rating. They stay in the current app.
- Four-account browser suite 22/22 (a whole tournament), bracket rules and store 30/30, competition rules 6/6, database suites.
- Not in 2.0: deleting a tournament, public player profiles.

## Phase 3 checks: Analysis

- The engine and the game review are the current app's own (`src/engine`, `src/coach/review`), run in a web worker. Nothing is sent to the server.
- The game is kept in the address, so a refresh or a shared link opens the same one. A damaged address opens what it can.
- Line rules 11/11; browser suite 19/19 at every test size; history and result links covered by the Identity suite (19/19); Play 63/63; shell 26/26.
- Not in 2.0: side lines (a new move replaces what followed), several engine lines at once, coach characters.
