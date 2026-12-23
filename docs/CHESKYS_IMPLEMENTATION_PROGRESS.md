# Cheskys: implementation progress

Follows `CHESKYS_COMPLETE_WEBSITE_AUDIT.md`. Updated 2026-12-23. Batch B and PERF-01 were merged and went live on 2026-12-23 (PRs #133 to #138). A11Y-04 and UI-03 from Batch C were merged the same day (PRs #139 and #140), as were UI-01 for Home, Play and the online game and the two Find Match fixes (PRs #141 to #144).

## Verification of the audit

`main` is unchanged since the audit (commit b3d6650), so all its findings were still valid when this work began.
Problems found since then are listed under "New findings".

## Plan

| Order | Batch | Contents | State |
|---|---|---|---|
| 1 | A. Critical reliability | OPS-01, OPS-02, backups | Waits for the owner |
| 2 | B. Core experience | CHESS-01, CHESS-02, CHESS-03, UX-01, UX-05, UX-06 | Merged and live |
| 3 | C. Visual consistency | A11Y-04, UI-03, UI-01, UI-02, UI-04 | A11Y-04, UI-03 and UI-01 for Home, Play and the online game merged; Puzzles, Learn and Profile in draft PR #146. The other screens, UI-02 and UI-04 wait for approval |
| 4 | D. Performance | PERF-04, PERF-03, PERF-02 | PERF-01 done early, merged and live |
| 5 | E. Accessibility and languages | I18N-01, A11Y-01, A11Y-02, A11Y-03, A11Y-05 | Not started |

**Dependencies**

- UI-02, UI-04 and most of PERF-03 need UI-01 first. PERF-02 needs PERF-03.
- A11Y-01 and A11Y-02 are best done together.
- OPS-03, OPS-04 and SEC-01 follow Batch A.
- The Find Match PR is built on the guest matching PR, so guest matching is merged first.

## Batch A

| ID | Before | Now | Left to do |
|---|---|---|---|
| OPS-01 | Free database expires on 2027-01-08 | Unchanged | The owner upgrades `cheskys-db`, with a backup run just before |
| OPS-02 | Security rules not published although the run is green | Unchanged | The owner adds the GitHub secret `FIREBASE_SERVICE_ACCOUNT`, then approves a rules deploy. After that, a missing secret should fail the run |
| Backups | Not checked | Last run on 2026-12-20 succeeded; one run on 2026-12-13 failed and later runs were fine | Restoring a backup has not been tested |

## Batch B

### CHESS-01 Watch Live (PR #133)
- **Before:** always empty from the menu. **Now:** lists live games with a small board; your own game is left out.
- **Files:** `MultiplayerLobbyView.tsx`, new `multiplayer/LiveGamesList.tsx`, new `MiniBoard.tsx`, translations.
- **Tests:** `online-match-pg.e2e.cjs`, 41 of 41.
- **Risk:** low; the lobby reads one more list.

### UX-01 Find Match (PR #136)
- **Before:** 1,216 px down on a 360x800 phone. **Now:** 472 px, on the first screen at all seven sizes in English and Kurdish.
- **How:** four common times, the rest under "More times", last choice remembered, tabs in one row on phones.
- **Files:** `MultiplayerLobbyView.tsx`, `App.tsx`, translations.
- **Tests:** `find-match.e2e.cjs`, 21 of 21.
- **Remaining:** the changing search status is still English. The sideways size also needs PR #137.
- **Risk:** medium; this is the way into every online game.

### CHESS-02 Online board (PR #137)
- **Before:** the board ended at 870 px on a 360x800 phone. **Now:** 458 px, with both clocks visible, at all seven sizes.
- **Files:** `OnlineMatchView.tsx`, `ChessBoard.tsx`, `ConnectionStatus.tsx`, `App.tsx`; `ModernSpectatorWidget.tsx` removed because nothing used it.
- **Tests:** `online-board.e2e.cjs`, 43 of 43.
- **Remaining:** not tried on a real phone.
- **Risk:** medium; the match screen was rearranged. The game rules and server code were not touched.

### UX-05, UX-06, CHESS-03 Names and texts (PR #138)
- **Before:** the puzzle maker was headed Theme Editor and counted our examples as yours; sign in said guests can only play bots; bot and local games had a chat nobody reads.
- **Now:** Puzzle Creator, with our examples listed separately; correct guest text; a move list instead of the chat.
- **Files:** `App.tsx`, `AuthoringView.tsx`, `authoringService.ts`, `LoginPage.tsx`.
- **Tests:** `wording.e2e.cjs`, 8 of 8.
- **Risk:** low.

## Batch C

### A11Y-04 Text that could not be read (PR #139)
- **Before:** founder names on the Leaderboard measured 1.16 in dark mode and 1.00 in light mode (4.5 is the target). Academy and Shop showed pale text on white in light mode. **Now:** 52 of 52 views pass in dark and light.
- **How:** the theme generator treated a faint brand tint as a solid button; a tint under 20% no longer counts. Academy and Shop got a set of light colours.
- **Files:** `scripts/generate-apple-palette.mjs`, both generated palettes, `academy.css`, `brand.css`, `App.tsx`, `ThroneHall.tsx`, `WorldwideLeaderboardView.tsx`, `DailyPuzzleView.tsx`, `MultiplayerLobbyView.tsx`, `QuizPlayer.tsx`.
- **Tests:** new `contrast.e2e.cjs`; themes 96 of 96, Academy 28 of 28, Shop 55 of 55, Profile 65 of 65.
- **Remaining:** "Week" and "Month" in the Clay theme measure 4.42. Text on top of photos is not measured.
- **Risk:** medium; the generator affects colours on every screen.

### UI-03 Emojis (PR #140)
- **Before:** each device drew its own emojis. **Now:** the same 44 Fluent 3D pictures everywhere in chat, reactions and badges.
- **Files:** new `EmojiText.tsx`, `emojiArt.ts` and `public/emoji`; the chat, badge, leaderboard and profile components.
- **Measured:** about 3 KB per picture, 136 KB if all were shown; loaded only when needed.
- **Tests:** `emojiArt.test.ts` 10 of 10; `emoji.e2e.cjs` 7 of 7 with two players in a real game; chat 10 of 10.
- **Remaining:** pop-up notices and push notifications still use the device's emojis.
- **Risk:** low; messages are sent and stored as before.

### UI-01 One table of colours (PRs #141, #144 and #146)

- **Before:** screens wrote their own colour codes, and generated style sheets repainted them per theme.
- **Now:** 33 named colours in `src/styles/colours.css`. Home and Play (#141) and the online game (#144) use only those names. `npm run colours:check` stops a finished screen from going back to its own colours.
- **PR #146 (draft):** Puzzles, Daily Puzzle, Tactics Trainer, Learn and the avatar window; 22 files guarded. Also fixes icons that were invisible in light mode, a see-through "Puzzle Solved!" panel and achievement labels as faint as 1.3:1. Checked in 14 themes and at seven screen sizes; not on real phones.
- **Fixed on the way:** main buttons on Play turned white on hover with a white label (light mode); dark text on dark artwork in the tournament banner (Brutalist); dark-on-blue chat message and active tab in the game, and a nearly invisible captured-pieces score (light mode, Collage).
- **Tests:** contrast 60, dialogs 24, themes 96, online board 43, game chat 10, 19 unit suites. A running game measured in 14 themes, and at seven screen sizes in light and dark.
- **Remaining:** every other screen. The clock, reaction bar, move stepper and 2D/3D switch use theme variables directly.
- **Risk:** the generated style sheets stay until all screens are moved. The "Match cancelled" window and real phones are not checked.

## Batch D, done early

### PERF-01 Academy freeze (PR #134)
- **Before:** longest freeze 2.3-2.4 s on the slow-phone test, content after 7.3-7.4 s. **Now:** 0.10 s and 5.1 s.
- **How:** the quiz questions are prepared when the app is built, not on the phone.
- **Files:** `academy/quizBank.ts`, `academy/quizBuild.ts`, `academy/quizBank.json`, `scripts/build-quiz-bank.ts`.
- **Tests:** quiz bank 1,064 checks, Academy 22 checks.
- **Risk:** after lessons change, `npm run quiz:build` must be run. A test fails if it was forgotten.

## New findings

| Problem | State |
|---|---|
| A first-time guest was never matched: the search used an id the server had not signed yet | Fixed in PR #135; `guest-match.e2e.cjs` 5 of 5 |
| Every screen was cut off by 68 px on a sideways phone | Fixed in PR #137 |
| "5 \| 3" read "3 \| 5" in Kurdish and Arabic | Fixed in PR #136 |
| "Play the bot now" did nothing during a search | Fixed in PR #136 |
| The match screen showed an invented 24 ms connection time | Fixed in PR #137 |
| Changes to an example puzzle were lost silently | Fixed in PR #138 |
| Two people pressing Find Match at the same moment got two separate games (8 of 8 tries) | Fixed in PR #142 |
| A searcher who closes the tab stays in the queue up to 45 s, and the next player is seated against nobody | Fixed in PR #143. A lost connection still leaves the ticket for up to 45 s |
| Resigning from the button under the board asks twice | Fixed in draft PR #145 |
| Daily Puzzle calendar: dates sit under the wrong weekday, because the first day of the month always goes under Sunday | Open |
| `ProfileModal.tsx` (1,327 lines) can't be opened from anywhere in the app | Open, owner to decide |

## Checks on all six branches together

- All six merge without conflicts.
- Production build works. All 19 unit suites and static checks pass, also on each new branch alone.
- Browser suites that pass: online games 41, profile 65, shop 55, Academy 28, dialogs 24, chat 10, and the four new suites 77.
- Home: 168 of 169. "The move that arrived meanwhile is on the board" fails, and fails the same way on `main`.
  The likely cause is that this suite runs without the game server. Moves reaching the other player are covered by the online and guest suites.
- **Not verified:** real phones, the live site, and the new Kurdish and Arabic texts by a fluent speaker.
