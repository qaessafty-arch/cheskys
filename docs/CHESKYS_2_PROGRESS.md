# Cheskys 2.0: progress

| Date | Phase | State |
|---|---|---|
| 2026-12-23 | 0 Discovery | Documents written and approved. |
| 2026-12-23 | 1 Foundation | Built: shell, seven destinations, sign-in, one socket, offline notice. Only built with `VITE_NEXT=1`, so not on the live site. |
| 2026-12-23 | 2 Core chess | Built: matchmaking, rooms, open games, the online game, Watch. Uses the current services and game server; `OnlineMatchView` was not changed. |
| 2026-12-23 | 3 Platform: Identity | Built: the account's saved rating and record, its games, sign-out. Fixed for both apps: every finished online game now reaches both players' histories. |
| 2026-12-23 | 3 Platform: Competition | Built: leaderboard, tournaments (create, join, bracket, play, watch). Fixed for both apps: tournament games could not be played since games moved to Postgres. |
| 2026-12-23 | 3 Platform: Analysis | Built: free board, engine, PGN and FEN, review of one side's moves, a link that holds the game. Finished games and the history open in it. |
| 2026-12-23 | 3 Platform: Academy | Built: 33 lessons, level quizzes, puzzle of the day, practice puzzles. An account's progress is the server's; a visitor's stays on the device. Boards now show their file letters and rank numbers. |
| 2026-12-23 | 3 Platform: Command | Built. All seven destinations now work. Fixed for both apps: games that both players left before the first move were listed as live for good. |
| 2026-12-23 | 4 PWA | Built. 2.0 can be installed, opens offline, offers new versions without forcing them, and has an off switch. |
| 2026-12-23 | 5 Quality | Measured and improved: every target met on an emulated slow phone. |
| 2026-12-23 | 6 Release | Plan written (`CHESKYS_2_RELEASE_PLAN.md`). Real devices and the launch wait for the owner. |
| 2026-12-24 | Redesign | The owner found the first look too basic. New typeface, type scale, surfaces and layouts on every page; real positions are shown as boards. 2.0 is now built by default, at `/next/`, unlinked. |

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

## Phase 3 checks: Academy

- Uses the current app's lessons, quiz bank, puzzles and server ledger. For an account the server replays every lesson and grades every answer before it records or pays anything.
- The server's coins are called "coins" here (KÛRO in the current app): same balance, no new name stored.
- Browser suite 22/22: a visitor, an account, a whole quiz, the daily puzzle, every test size.
- Opening it on a phone-size screen with the processor slowed four times: longest task 105 to 136 ms (limit 200). Development build; to be measured again on the production build in Phase 5.
- Different from the current app: the daily puzzle does not add 25 respect, because the browser itself would write that reward; practice puzzles show no rating, because the current one is made up per visit.
- Not in 2.0: the Shop and wallet, the coach, the archive of past daily puzzles.

## Phase 3 checks: Command

- Shows only what is true for this player: a game to return to, a tournament game to play, the rating and record, the last three games, games being played now, and today's puzzle. No counts of players online: there is no reliable source for one.
- Found: a game that both players left before the first move stays "in progress" in the database, so Watch in both apps kept listing it. The list now leaves out a game that nobody can still be playing (`src/utils/liveGames.ts`, 8/8). The records themselves are not changed.
- Offline, nothing is shown as live.
- Browser suite 16/16, with two players and a visitor; the tournament link is covered by the Competition suite (23/23).

## Phase 4: installing and offline

- **Files:** `next/manifest.webmanifest`, `next/icons/`, `next/sw.js`, and `next/pwa.ts`, the build step that lists the files of this version (36 files, about 580 KB compressed). Nothing is added to a build without `VITE_NEXT=1`. No new dependency.
- **Kept on the device:** the app's own files only. Never `/api`, the live connection, accounts or games. Pages come from the network whenever there is one.
- **Offline:** lessons, practice, the board and the engine work. Searching for a match is off, and nothing is shown as live. No move is ever queued.
- **Updates:** a new version is downloaded, then "Update now" is offered. It never appears on the game page and never reloads another tab.
- **Off switch:** build with `VITE_NEXT_SW=off`. Every device that opens 2.0 then removes the worker and its files.
- **Installing:** a button on Identity where the browser offers it; on iPhone and iPad, the Share menu instruction.
- **Icons:** the plain board knight, because the current icons carry the flag (decision: no cultural branding in the new interface).
- **Found:** offline, browsers ask for a background worker's file outside the installed app's folder without the kept copy, so the engine did not start. `src/engine/client.ts` now starts it from the kept copy.
- **Found:** the current app's worker deleted every saved cache of the site when it activated, which would have included 2.0's. It now removes only its own.
- Browser suite 17/17 on a real build. **Not tested:** installing on real phones.

## Phase 5: quality

Production build, compressed as on the live site, emulated phone 360x800: 1.6 Mbit/s, 150 ms, processor slowed four times. Visitor, Google's servers not reachable from the test. One or two runs each, so read them as about right, not exact.

| | Before | After | Target |
|---|---|---|---|
| Home (Command) main content | 3.2 s | 2.8 s | 3.5 s |
| Academy main content | 3.7 s | 3.3 s | |
| Longest Academy task | 167 ms | 134 ms | 200 ms |
| Styles, compressed | 5 KB | 5 KB | 40 KB |
| Script at start, compressed | 469 KB | 408 KB | |
| Layout shift, any page | up to 0.020 | up to 0.008 | 0.05 |

- The other pages show their main content in 3.0 to 3.2 s. Watch took 5.0 s with no games running: its list waits for the server's answer.
- Pages are now separate files, fetched once the open page is idle. React's JSX helper sat in the animation library's file, so 2.0 loaded that library without using it.
- **Shop layout shift** does not apply: 2.0 has no Shop.
- **Accessibility:** axe-core on 11 pages, visitor and guest, 360 and 1366 wide. Two kinds of report, both looked at and not real faults: the board's hidden rank and file letters, and links that were behind the bottom bar at that scroll position. A tool finds only part of the problems; no screen reader user has tried it.
- **Security:** `npm audit` finds no known fault in the shipped packages. No new endpoint, rule or permission.
- Suites: shell 26, play 63, identity 19, competition 23, analysis 19, academy 22, command 16, pwa 17. All pass. Competition timed out once while two builds ran beside it, then passed three times.

## The redesign (2026-12-24)

- **Principle:** the chess board is the decoration. Live games, the next lesson and the daily puzzle are shown as their real position (`board/MiniBoard.tsx`), and the time picker on Play is a strip of board squares.
- **Type:** Archivo, served by us (SIL Open Font License, `design/fonts/`), cut down to the weights and widths used. Titles and numbers use its wide cut through the `display` utility.
- **Surfaces:** `slab`: blocks differ by tone, not by outline. Buttons look like keys and go down when pressed.
- **Photos:** two from the current home page and its trophies (Unsplash License, `public/home/CREDITS.md`). None has a flag or cultural symbol.
- Behaviour, services and rules did not change.

## The 3D board (2026-12-24)

- **What:** the game page and Analysis show a 3D board in one of five worlds: Obsidian Arena, Circuit, Frost Hall, Ember Forge and The Salon. Each has its own stone or wood, lights, surroundings, air and sound. Taken pieces shatter, and the beaten king falls. The choice is kept on the device.
- **Files:** `src/next/arena/` (`worlds.ts` holds every look, `materials.ts`, `stage.ts`, `scene.ts`, `settings.ts`), `board/Stage.tsx` (the switches), `board/Board.tsx`. It reuses the current app's piece shapes, move planning and quality levels. No new dependency.
- **One board for everyone:** the grid of squares lies exactly over the drawn board (`arena/homography.ts`), so the keyboard and screen readers use the same squares in 2D and 3D.
- **Flat board first** on devices with little memory, two processor cores or no graphics card, and whenever the graphics stop. 3D stays one press away. With reduced motion, pieces move at once and nothing drifts.
- **Planned moves and arrows:** on either board a move can be planned while the opponent thinks. It is sent only when the turn comes and it is legal; the server still decides. The right mouse button draws arrows.
- **Size:** about 165 KB compressed, fetched when a 3D board is first shown. It is not kept for offline use; offline shows the flat board.
- **Checks:** `tests/next/arena.e2e.cjs` (34) and unit tests for the overlay, planned moves and sounds. In `play.e2e.cjs` a click out of turn is now a plan, so the test takes it back.
- **Accessibility:** axe-core finds nothing on the 3D board or its world picker, at 360 and 1366 wide.
- **Not checked:** speed on real phones and graphics cards. The test machine draws 3D with its processor.

## Playing: bots, coach, reactions, replay (2026-12-24)

- **Bots:** eleven, from 400 to 2650, chosen on Play and played at `/next/bot`. Strength and style come from the engine the current app uses (`engine/bots.ts`); `bots/cast.ts` gives each a name for 2.0, a portrait, and its own words for a capture, a check, a win or a loss. No clock, and no rating changes, neither the online nor the practice one.
- **One game at a time, on the device** (`cheskys_next_bot_game`): a refresh or a lost connection keeps it, and it works offline. A finished game goes to the player's history once, through the service the current app uses.
- **Live coach:** after each move it searches the position before and after. A mistake or blunder stops the game, says why and draws the better move; the player takes it back or plays on. These mistakes join the coach's memory in the current app. It can be turned off at any time. Hints come in three steps.
- **Quick reactions** in online games use the messages and limits of the current app, so players of both see each other's. Only the six known ones, only from the two players.
- **Replay:** after an online or bot game, the board plays it back, by itself, by steps or with the slider.
- **Checks:** `tests/next/bot.e2e.cjs` (30), more in `play.e2e.cjs` and `pwa.e2e.cjs`, and unit tests for the game rules and the cast.

## Player data (2026-12-24)

- **Where:** Identity, "How you play", from the account's own finished games (`src/next/insights/`). Nothing is shown before there are games for it.
- **What:** rating after each rated game (graph and table); results in all, as White and as Black; points by opening; the score against each opponent. A filter shows all games, online or bots.
- **Accuracy is measured, not guessed.** Nothing in Cheskys worked it out before. The engine goes through finished games in the browser, five at a time, when the player asks. It gives an average and one for the opening, middlegame and endgame, and names the best and worst once each has 15 moves. The scores stay on the device (`cheskys_next_checked_<uid>`); costly moves join the coach's memory.
- **Limits:** the history keeps an opponent's name, not their account, so two people with one name count as one. The graph walks back from today's rating through the saved changes, so a game missing from the history shifts what came before it.
- **Colours:** won, lost and the grey between were checked for colour blindness on our surface; every bar also has its numbers in words.
- **Checks:** `tests/next/insights.e2e.cjs` (22) and unit tests for the sums and the accuracy.

## Worlds as the look of the whole app (2026-12-24)

- **A world now changes everything:** arena, pieces, sounds, and the app's colours and flat board (`src/next/look/`). It is chosen on Identity under "Look" or beside any board, in 2D as well as 3D, and kept on the device. The colours are applied before the first paint, so there is no flash.
- **Colours are worked out, not hand-picked:** each world gives an accent and its board; `palette.ts` makes the rest and moves a colour only as far as readable contrast needs. A unit test checks every world: 4.5:1 for text, 3:1 for marks, and the green, amber and red of messages on every surface.
- **Themes bought with KÛRO are worlds too,** all 17 the shop sells (`look/owned.ts`). They are offered only when the server confirms the account owns them, and another account on the same device goes back to the first world.
- **Pieces on the flat board:** seven of the sets players already have. The others stay available in the current app.
- **Fixed on the way:** the light behind the 3D board burned a white patch into the floor of every world; on a phone the World panel covered the board it was changing (now a sheet at the edge); on a sideways phone the switches lay over the analysis.
- **Fixed for the current app too:** the server answers "which themes do you own" for the account in its session cookie. The question was asked before a new sign-in had its cookie, so owned themes were missing until a refresh, or were the previous account's. It is now asked again when the session is ready.
- **Checks:** `tests/next/look.e2e.cjs` (23), which buys a theme through the real shop, and unit tests.
