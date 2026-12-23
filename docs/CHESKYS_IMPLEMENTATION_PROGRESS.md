# Cheskys: implementation progress

Follows `CHESKYS_COMPLETE_WEBSITE_AUDIT.md`. Updated 2026-12-23. Nothing below is merged or live yet.

## Verification of the audit

`main` is unchanged since the audit (commit b3d6650), so all its findings were still valid when this work began.
Problems found since then are listed under "New findings".

## Plan

| Order | Batch | Contents | State |
|---|---|---|---|
| 1 | A. Critical reliability | OPS-01, OPS-02, backups | Waits for the owner |
| 2 | B. Core experience | CHESS-01, CHESS-02, CHESS-03, UX-01, UX-05, UX-06 | Built, in draft PRs |
| 3 | C. Visual consistency | A11Y-04, UI-03, UI-01, UI-02, UI-04 | Not started |
| 4 | D. Performance | PERF-04, PERF-03, PERF-02 | PERF-01 built early, in a draft PR |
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
- **Files:** `OnlineMatchView.tsx`, `ChessBoard.tsx`, `ConnectionStatus.tsx`, `ChessClock.tsx`, `App.tsx`; `ModernSpectatorWidget.tsx` removed because nothing used it.
- **Tests:** `online-board.e2e.cjs`, 43 of 43.
- **Remaining:** not tried on a real phone.
- **Risk:** medium; the match screen was rearranged. The game rules and server code were not touched.

### UX-05, UX-06, CHESS-03 Names and texts (PR #138)
- **Before:** the puzzle maker was headed Theme Editor and counted our examples as yours; sign in said guests can only play bots; bot and local games had a chat nobody reads.
- **Now:** Puzzle Creator, with our examples listed separately; correct guest text; a move list instead of the chat.
- **Files:** `App.tsx`, `AuthoringView.tsx`, `authoringService.ts`, `LoginPage.tsx`.
- **Tests:** `wording.e2e.cjs`, 8 of 8.
- **Risk:** low.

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

## Checks on all six branches together

- All six merge without conflicts.
- Production build works. All 19 unit suites and static checks pass, also on each new branch alone.
- Browser suites that pass: online games 41, profile 65, shop 55, Academy 28, dialogs 24, chat 10, and the four new suites 77.
- Home: 168 of 169. "The move that arrived meanwhile is on the board" fails, and fails the same way on `main`.
  The likely cause is that this suite runs without the game server. Moves reaching the other player are covered by the online and guest suites.
- **Not verified:** real phones, the live site, and the new Kurdish and Arabic texts by a fluent speaker.
