# Cheskys: complete website audit

Date: 2026-12-23. Code: `main` at `b3d6650`. **No application code was changed for this audit.**

## How to read this

- **Measured / tested** means it was run here: the real server with a local Postgres and Firebase emulators, and Chromium on this machine.
- **NOT VERIFIED** marks what could not be checked. The live site, Render, Firebase and Vercel dashboards were not opened. No physical Android phone, iPhone, Safari or Firefox was used. Phone results come from Chromium's phone emulation.
- Slow-phone timings use slow 4G (1.6 Mbit/s, 150 ms) with the processor slowed 4 times. They compare screens with each other and are not a promise about a certain phone. Outside hosts such as Google Fonts were blocked, so the fonts' effect on speed is NOT VERIFIED.
- Screens: 21 addresses at 320x640, 360x800, 412x915, 844x390, 768x1024, 1366x768 and 1920x1080, signed in, default dark theme. Pictures are in `docs/audit/2026-12-23/`.

---

## 1. Executive summary

**Condition: a solid engine with an unfinished surface.** Game rules, server checks, dialogs, purchases and lessons hold up under test. What holds Cheskys back is the path a new player walks: finding the Play button on a phone, seeing the whole board, watching a game, and reading it in Kurdish.

The register holds 36 problems: 1 critical, 10 high, 19 medium, 6 low.

The five that matter most:

1. **The live database expires on 2027-01-08** (OPS-01). Only the owner can fix this.
2. **Watch Live is empty** even while games are being played (CHESS-01).
3. **On a phone, the online board does not fit the screen** (CHESS-02), and Find Match sits 1,216 px down the page (UX-01).
4. **Eight of 16 measured screens are 0% translated** in Kurdish and Arabic (I18N-01).
5. **The Academy freezes a slow phone for over 2 seconds** (PERF-01).

What works and should be left alone: server-side move checking, reconnection, the shop ledger, dialog handling, Back/Forward and refresh, and the absence of sideways scrolling at all seven sizes.

## 2. Architecture assessment

| Part | Technology | Where it runs |
|---|---|---|
| Web app | React 19, TypeScript, Vite 6, Tailwind 4, three.js for the 3D board | Vercel |
| Game server | Express and Socket.IO (`server.ts`, `server/`) | Render, one instance |
| Live data | Postgres: games, friends, messages, notifications, fair play | Render, free plan |
| Profiles, settings, rules | Firestore and Firebase Auth | Firebase, free plan |
| Routing | Own table: `src/system/routes.ts`, `screenRoutes.ts` | Browser |
| State | Four React contexts, plus local state in screens | Browser |
| Languages | i18next: English, Arabic, Sorani, Kurmanji | Browser |

**Strengths**
- The server decides moves, clocks and ratings. Two-browser tests confirm forged results are refused and a game survives a server restart.
- Heavy screens load on demand (103 code files). The 3D library is not part of the first load.
- 99 unit test files and 25 browser test files. No known package vulnerabilities (`npm audit`).
- Backups run and are restored as a test; the latest, 2026-12-20, passed.

**Weaknesses and debt**
- Two databases are in use while moving from Firestore to Postgres. Finish the move; do not add a third path.
- Very large files (ARCH-01), loose types (ARCH-02), parallel screens (ARCH-03), unused packages (ARCH-04).
- Colours are written in components and then rewritten by generated style files (UI-01). This is the main cause of slow design work.

**Do not replace:** React, Vite, Express, Socket.IO, chess.js, the routing table or the dialog helper. Nothing found here justifies a rewrite.

## 3. UX assessment

| Journey | Result |
|---|---|
| Home to an online game, phone | Home → Play Now → scroll 1,216 px → Find Match. Works, but the key button is hidden (UX-01). |
| Guest to an online game | Works without an account. The sign-in text says otherwise (UX-06). |
| Watch a game | Broken from the menu; works by direct address (CHESS-01). |
| Solve a puzzle | Three overlapping entries (UX-02); the trainer hides its board (UX-03). |
| Learn from zero | Learn opens the coach, not the lessons (UX-04). |
| Create a puzzle | Works, under the wrong name (UX-05). |
| Leave a live game | Asks first (existing browser test). |

**Navigation.** Desktop shows a side menu and also a menu button; phones show a bottom bar plus the menu button. Five bottom items are right. The Play page then adds seven tabs of equal weight, although Quick Match is what most people want.

## 4. UI assessment

The blue and obsidian direction is good: calm surfaces, clear board, strong photos on Home. It is weakened by:

- **Colour:** 2,114 written colours, 292 different (UI-01). Gold is written most often, then recoloured.
- **Type:** 506 uses of 10-11 px text, and nearly everything bold (UI-02).
- **Consistency:** screens differ in background, tabs, corners and heading style (UI-04).
- **Readability:** founder names, and Academy and Shop in light mode (A11Y-04).
- **Emojis:** device emojis and joke spellings in preset messages (UI-03).

**Generic or cheap patterns checked:** heavy glass is written in about 98 places, but the default theme switches it off: only the Learn screen showed any (4 elements). No endless animations ran on the five screens checked. So the "AI look" now comes mainly from uniform boxes, pill buttons, small bold text and icons beside every label, rather than from effects.

## 5. Performance assessment

| Screen, slow phone | First paint | Content ready | Blocked time | Layout shift |
|---|---|---|---|---|
| Home (3 runs; ready: 2 runs) | 2.4 s | 4.8 s | 0.36-1.01 s | 0.001 |
| Bot game | 2.7 s | 4.9 s | 0.68 s | 0.011 |
| Shop | 2.4 s | 4.7 s | 0.59 s | **0.150** |
| Academy | 2.4 s | **7.3-7.4 s** | **2.55 s** | 0.012 |

- **Largest paint** is 2.5 s, but it is the loading logo, so use "content ready" instead.
- **Laptop, no slowing:** first paint 0.12 s; no meaningful blocking.
- **Taps on a slow phone:** 48-168 ms for choosing a piece, moving and switching tabs. Good is under 200 ms. Real-user INP is NOT VERIFIED.
- **First load of Home:** about 607 KB code, 65 KB styles, 160 KB images, 48 requests, 3 to our server.
- **Memory:** six rounds through four screens grew from 11.0 to 12.4 MB, slowing each round; page elements and listeners stayed level. No leak found. A long 3D session is NOT VERIFIED.
- **Server** (22 December load test, not repeated): about 1,000 people playing used a third of one processor on the test machine. See `docs/operations/CAPACITY.md`.
- **Firebase reads per screen:** NOT VERIFIED in this audit.

## 6. Mobile and responsive assessment

| Size | Result |
|---|---|
| 320 x 640 | No sideways scrolling. Play tabs take six rows, pushing everything down. |
| 360 x 800 | Bot game fits well. Online game does not (CHESS-02). |
| 412 x 915 | No sideways scrolling. Not separately reviewed by eye. |
| 844 x 390 (sideways) | Bot board 304 px and complete. Tactics board only 240 px. |
| 768 x 1024 | Boards 376-656 px. The trainer's is the smallest. |
| 1366 x 768 | Good. Boards 464-600 px. Badge covers a switch (UI-05). |
| 1920 x 1080 | Boards 512-704 px; some screens leave much empty space. |

All 147 screen and size combinations: **no sideways scrolling, no page errors.**

## 7. Interaction assessment

- **Leads nowhere:** Watch Live (CHESS-01). Chat in bot and local games (CHESS-03).
- **Misleading:** puzzle maker's name and "My Creations (3)" (UX-05).
- **Slow:** opening the Academy (PERF-01).
- **Moves under the finger:** Shop (PERF-04).
- **Silent failure:** 83 places ignore an error. Many are harmless, such as typing hints. Each needs a look when its file is next changed.
- **Healthy:** dialogs hold focus, close with Escape and return focus (24 of 24 checks). Pop-ups cover the bars correctly on a phone (8 of 8).

Standard to adopt: every action answers within 100 ms; anything over 400 ms shows progress in place; empty screens offer one next step; errors say what happened and offer Retry.

## 8. Chess experience assessment

| Area | Status |
|---|---|
| Rules, move checks, clocks, ratings | Working. Unit tests pass. Keep as is. |
| Matchmaking and online play | Working. Two test players were matched and seated. |
| Reconnection, server restart, resignation | Working (39 of 39 checks, run on the sticker branch that is now `main`). |
| Private rooms and game chat | Chat works (8 behaviour checks passed). Rooms were not re-run today. |
| Watching | List broken; watching itself works. |
| Bot games and analysis | Bot game loads and accepts moves. Analysis reached depth 12 within 8 s on this machine. |
| AI coaching replies | NOT VERIFIED (outside service not reachable). |
| Saved games, PGN import and export | Screen opens. Import and export NOT VERIFIED today. |
| Leaderboard | Loads. New players have no rank, which is handled. Founder names unreadable (A11Y-04). |
| Fair play | In place with staff review; needs OPS-01 to keep its records. |

## 9. Security and reliability assessment

**Checked in code or tests**
- Server decides results. Purchases are charged on the server (55 of 55 shop checks).
- Request limits exist on sign-in, chat, moves, AI, shop, profile and reports.
- Live connections accept only the site's own origins.
- Strict content policy and other headers are set for the live site in `vercel.json`.
- Rules, ledger and Postgres tests pass in CI on this code.

**Risks:** OPS-01 (database), OPS-02 (rules not published), OPS-03 (free limits), OPS-04 (no error monitoring), SEC-01 (emails in code). There is one server, so a restart pauses play for a minute or two.

**NOT VERIFIED:** live rules against the repository, live headers, production settings, and a full penetration test. Security measures must not be loosened during the work below.

## 10. Feature-by-feature assessment

| Section | Works? | Main issue | IDs |
|---|---|---|---|
| Home | Yes (156 checks; see note) | Not translated | I18N-01 |
| Registration and login | Opens; test sign-in works. Real Google sign-in NOT VERIFIED | Text about guests; not translated | UX-06, I18N-01 |
| Navigation | Yes | No skip link, same title everywhere | A11Y-05 |
| Profile | Yes (65 of 65 checks) | Not translated | I18N-01 |
| Online chess | Yes | Board does not fit phones | CHESS-02 |
| Matchmaking | Yes | Button hidden below | UX-01 |
| Private rooms | Opens; not re-run today | Two waiting rooms in code | ARCH-03 |
| Guest play | Yes | Undersold | UX-06 |
| Spectating | **No, from the menu** | Empty list | CHESS-01 |
| Analysis | Yes | Part translated | I18N-01 |
| Coach (Learn) | Opens; AI replies NOT VERIFIED | Overlaps Academy | UX-04 |
| Academy, lessons, quizzes | Yes (28 of 28 checks) | Freeze; light mode contrast | PERF-01, A11Y-04 |
| Puzzles and daily | Yes | Duplicate pages | UX-02 |
| Tactics Trainer | Opens | Board off screen | UX-03 |
| Tournaments | Opens; full event not run today | Reuses the crowded lobby | UX-01 |
| Leaderboard | Yes | Unreadable founder names | A11Y-04 |
| Shop | Yes (55 of 55 checks) | Jumps; light mode contrast. Real payments off | PERF-04, A11Y-04 |
| Game history | Opens | Unnamed drop-downs | A11Y-03 |
| Puzzle creator | Opens | Wrong name | UX-05 |
| Settings, notifications | Settings tested through dialogs; notifications NOT VERIFIED today | Settings loaded too early | PERF-02 |
| Admin (Command Center) | 119 of 119 on 22 December; not re-run | None new | - |

**Note on test results.** The Home and chat browser tests also report "WebSocket closed without opened" (13 and 2 times). It matches the development tool's reload connection, which the online-game test already filters out for the same reason, and it was the only failure. It was not re-checked on a production build.

## 11. Prioritised problem register

Complexity: S = under a day of work, M = a few days, L = a week or more, as a rough comparison for a human team.

### P0 (1)

#### OPS-01 · The live database expires on 2027-01-08

- **Severity:** P0
- **Location:** Render Postgres `cheskys-db`; `docs/operations/OWNER-CHECKLIST.md:39`
- **Description:** The free database holding online games, friends, messages, notifications and fair-play results reaches its end date in 16 days.
- **Evidence:** Owner checklist and launch report. The Render dashboard was not opened in this audit.
- **User impact:** Online play, friends and chat stop. Data is deleted about two weeks later.
- **Technical impact:** Every Postgres-backed feature fails.
- **Solution:** Owner upgrades the database in Render (paid). Run a backup just before.
- **Complexity:** S (owner action)
- **Depends on:** A decision to pay
- **Testing:** `/api/health/deep` reports Postgres ok; play one online game after the change.

### P1 (10)

#### CHESS-01 · Watch Live shows no games

- **Severity:** P1
- **Location:** `src/components/MultiplayerLobbyView.tsx:100-122, 642-660`; `/watch`
- **Description:** The tab loads the live games and shows how many there are, but the screen has no content for it: there is no `activeTab === 'spectate'` section. The search and filter state is declared and never used.
- **Evidence:** With a real game running between two test players, a third player saw "Watch Live 1" and nothing else. Opening the game by its direct address worked.
- **User impact:** A main menu item leads to an empty page. Nobody can find a game to watch.
- **Technical impact:** `handleSpectate` and the live-match listener do work that is never shown.
- **Solution:** Draw the list (players, ratings, time control, Watch button) from the data already loaded, plus a real empty state with one action.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Browser test: two players start a game, a third opens it from `/watch`; empty state when there are none.

#### CHESS-02 · The online board does not fit on a phone

- **Severity:** P1
- **Location:** `src/components/OnlineMatchView.tsx`
- **Description:** Connection bar, title card, three buttons, a "Live game" bar and a 2D/3D bar sit above the board.
- **Evidence:** At 360 x 800 the first rank ends at 870 px and the bottom menu covers the last 60 px or so. Squares are 34 px, against 40 px in a bot game. See `match-signin-watch-kurdish.jpg`, first picture.
- **User impact:** The player's own pieces are off screen when a timed game starts, so they must scroll while the clock runs.
- **Technical impact:** The bot-game screen already solves this; the two layouts have drifted apart.
- **Solution:** On phones show only opponent row, board, own row, actions. Move status, match ID and view switch into a menu. Reuse the bot-game layout.
- **Complexity:** M
- **Depends on:** None
- **Testing:** Browser test at 320, 360 and 412 px: board and both clocks visible without scrolling.

#### UX-01 · Find Match is far below the first screen on phones

- **Severity:** P1
- **Location:** `src/components/MultiplayerLobbyView.tsx:554-856`
- **Description:** Seven wrapped tabs, a profile card and twelve time controls come before the button.
- **Evidence:** At 360 x 800 the button starts at 1,216 px. "Play Now" on Home opens this same page.
- **User impact:** The most important action needs a long scroll, and many new visitors may not find it.
- **Technical impact:** None
- **Solution:** Preselect the last time control, put Find Match in the first screen, show four common times and fold the rest under "More".
- **Complexity:** M
- **Depends on:** None
- **Testing:** Browser test: Find Match visible without scrolling at 360 x 800; Home to searching in two taps.

#### I18N-01 · Most screens are not translated

- **Severity:** P1
- **Location:** 33 of 149 `.tsx` files use translations; `src/locales/*.json` has 288-289 texts
- **Description:** Choosing Kurdish or Arabic flips the layout to right-to-left but leaves most text in English.
- **Evidence:** Share of text translated in Sorani, measured in the browser: Play 98%, bot game 87%, Analysis 70%, Tournaments 67%, Tactics 12%, Puzzles 9%, Daily 7%, Learn 6%, and 0% on Home, Academy, Shop, Leaderboard, Profile, Private Room, History and Sign in. Arabic is the same.
- **User impact:** A Kurdish-first product greets Kurdish readers in English, laid out backwards.
- **Technical impact:** Home already calls the translator with keys that no language file contains, so a missing text is silent.
- **Solution:** Move texts into the locale files screen by screen: Sign in, Home, Profile, Puzzles, Learn, Shop, Academy. Add a check that fails when a used key is missing.
- **Complexity:** L
- **Depends on:** A fluent Sorani and Kurmanji reader to review
- **Testing:** Key check in CI; the same per-screen measurement with a target of 95%.

#### A11Y-01 · The 2D board cannot be played by keyboard

- **Severity:** P1
- **Location:** `src/components/ChessBoard.tsx:1022-1072`
- **Description:** Squares have no `tabIndex` and no key handler. The 3D board has one (`SpatialBoard.tsx:898`).
- **Evidence:** Focusing e2 failed and Enter did nothing; a search of the file finds no key handling.
- **User impact:** People who use a keyboard, switch or screen reader cannot play on the default board.
- **Technical impact:** Two boards with different abilities.
- **Solution:** One focusable square at a time, arrow keys to move, Enter to pick and drop, Escape to cancel. Announce moves.
- **Complexity:** M
- **Depends on:** A11Y-02 is best done together
- **Testing:** Browser test: play e4 with the keyboard only, in bot and online games.

#### PERF-01 · Opening the Academy freezes slow phones for over 2 seconds

- **Severity:** P1
- **Location:** `src/academy/quizBank.ts:244`
- **Description:** The whole quiz bank is built, move by move, the moment the file loads, even if no quiz is opened.
- **Evidence:** One 2.3-2.4 s blocked task in three of three runs (CPU slowed 4x). Profile: 535 ms unslowed, nearly all inside the quiz build. Academy content appears after 7.4 s against 4.8 s for Home.
- **User impact:** The app looks dead: taps do nothing.
- **Technical impact:** Blocks the main thread.
- **Solution:** Build the bank at build time into a JSON file, or on first quiz.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Performance check: no task over 200 ms on `/academy` in the same setup; existing Academy tests.

#### PERF-02 · First visit is slow on weak phones

- **Severity:** P1
- **Location:** `index.html`, `vite.config.ts:36-44`, `src/main.tsx`
- **Description:** About 600 KB of compressed code and 65 KB of styles are fetched before the app shows. The styles also hold back the loading screen itself.
- **Evidence:** Slow 4G with CPU slowed 4x: first paint 2.4 s, Home content 4.8 s (two runs). Used on Home: 27% of the Firebase file, 36% of the app file, 29% of the styles. The settings window (77 KB, 5% used) is loaded early too.
- **User impact:** Nearly five seconds before anything can be done on first visit.
- **Technical impact:** A 2.5 s "largest paint" figure is the loading logo, so that score hides the real wait.
- **Solution:** Load Firestore after first paint; split the generated theme styles (PERF-03); preload settings only on idle after interaction.
- **Complexity:** L
- **Depends on:** PERF-03
- **Testing:** Same script: Home content under 3.5 s; budget in CI for start-up files.

#### OPS-02 · Security rules are not published, yet the run is green

- **Severity:** P1
- **Location:** `.github/workflows/deploy-rules.yml`
- **Description:** The publish step is skipped because the `FIREBASE_SERVICE_ACCOUNT` secret is missing.
- **Evidence:** Latest run (2026-12-20): "Deploy rules: skipped", overall success. Whether the live rules match the repository is NOT VERIFIED.
- **User impact:** Protection written in recent changes may not be active.
- **Technical impact:** Repository and live system can differ without anyone noticing.
- **Solution:** Owner adds the secret, then run once. After that, make a missing secret fail the run.
- **Complexity:** S
- **Depends on:** Owner secret
- **Testing:** Run shows "Deploy rules: success"; compare live rules with the file.

#### QA-01 · Browser tests do not run automatically

- **Severity:** P1
- **Location:** `.github/workflows/ci.yml`, `tests/*.e2e.cjs` (25 files)
- **Description:** CI runs type check, unit tests, build, rules and database tests. No browser test runs.
- **Evidence:** Workflow file. The empty Watch screen passed every check. Some suites expect one server mode and fail in the other.
- **User impact:** Broken screens can reach players.
- **Technical impact:** Coverage exists but depends on someone remembering it.
- **Solution:** Run a short set on each pull request: start, bot game, online game, Watch, sign in, dialogs. The full set nightly.
- **Complexity:** M
- **Depends on:** CHESS-01
- **Testing:** The job itself; break Watch on purpose once and confirm it fails.

#### OPS-03 · Free daily Firestore limit can stop sign-in

- **Severity:** P1
- **Location:** `docs/operations/CAPACITY.md`
- **Description:** Profiles still live on the free plan: 50,000 reads and 20,000 writes a day.
- **Evidence:** Existing capacity report: about 5 reads per signed-in visit, so about 10,000 visits a day. Not measured again here.
- **User impact:** On a busy day sign-in fails until midnight Pacific time.
- **Technical impact:** Shared limit for every feature.
- **Solution:** Finish moving profiles to Postgres (`firestore-exit-plan.md`) or move to the paid plan before a launch.
- **Complexity:** L
- **Depends on:** OPS-01
- **Testing:** Load script with read counts.

### P2 (19)

#### A11Y-02 · Board structure is wrong for screen readers

- **Severity:** P2
- **Location:** `src/components/ChessBoard.tsx:1025, 1066`
- **Description:** A `grid` whose cells are not inside `row` elements.
- **Evidence:** Accessibility checker: 1,088 cells and 17 boards flagged "critical" across nine screens.
- **User impact:** Screen readers cannot say row and column reliably.
- **Technical impact:** None
- **Solution:** Wrap ranks in `role="row"` with `display: contents`.
- **Complexity:** S
- **Depends on:** A11Y-01
- **Testing:** Checker reports no `aria-required-*` problems.

#### A11Y-03 · Drop-downs without a name

- **Severity:** P2
- **Location:** `PuzzlePractice.tsx:207`, `LoggingView.tsx:313, 326`
- **Description:** Three `select` boxes have no label.
- **Evidence:** Accessibility checker, "critical".
- **User impact:** Screen readers say only "combo box".
- **Technical impact:** None
- **Solution:** Add `aria-label` or a visible label.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Checker clean on `/practice` and `/history`.

#### A11Y-04 · Text that cannot be read

- **Severity:** P2
- **Location:** `ThroneHall.tsx:98-104`; staff-only notice on `/database`; `src/styles/academy.css`
- **Description:** Founder heading and name are near-black on dark. Academy and Shop texts are too pale in light mode.
- **Evidence:** Contrast 1.36 (founders), 1.82 (database button), 1.04-2.45 in light mode: 17 places in Academy, 6 in Shop. The minimum is 4.5.
- **User impact:** Founder names and Academy tabs look missing.
- **Technical impact:** Colours are rewritten by generated theme files, so the source class (gold) is not what appears. The exact rule was not traced.
- **Solution:** Use text tokens in these places; add light mode to the contrast check.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Contrast check on every screen in dark and light.

#### A11Y-05 · No skip link, few main headings, one page title

- **Severity:** P2
- **Location:** `src/App.tsx`, `src/components/Header.tsx`
- **Description:** No way past the menus, and every screen is called "Cheskys".
- **Evidence:** 20 Tab presses to reach content on Home, bot game and Shop. 12 of 21 screens have no `h1`. All 21 share one title.
- **User impact:** Slow keyboard use; browser history and tabs are indistinguishable.
- **Technical impact:** Weak for search engines too.
- **Solution:** Skip link as first item; title and `h1` per screen from the existing route table.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Test over the route table.

#### UX-02 · Three places for puzzles, two of them the same

- **Severity:** P2
- **Location:** `/puzzles`, `/daily`, `/practice`
- **Description:** `/puzzles` opens headed "Daily Puzzle" with today's puzzle, exactly what `/daily` shows. The library is hidden in its second tab, still under the Daily heading.
- **Evidence:** Screens compared side by side in `phone-1.jpg`.
- **User impact:** People cannot tell what each entry is for.
- **Technical impact:** Two views to maintain (`PuzzleMode`, `DailyPuzzleView`).
- **Solution:** One Puzzles page: Daily, Trainer, Library. Keep the old addresses.
- **Complexity:** M
- **Depends on:** None
- **Testing:** Old addresses land on the right tab; streak unchanged.

#### UX-03 · Tactics Trainer shows the puzzle after its statistics

- **Severity:** P2
- **Location:** `src/components/PuzzlePractice.tsx`
- **Description:** On phones, three panels come before the board.
- **Evidence:** At 360 x 800 no part of the board is on the first screen.
- **User impact:** Opening a trainer shows no puzzle.
- **Technical impact:** None
- **Solution:** Board first; stats in one line; category in a menu.
- **Complexity:** S
- **Depends on:** UX-02
- **Testing:** Board visible at 360 x 800.

#### UX-04 · Learn, Coach and Academy overlap

- **Severity:** P2
- **Location:** `/learn`, `/academy`
- **Description:** "Learn" opens the coach beside an empty board; the structured lessons are a card inside it.
- **Evidence:** Route table and screenshots.
- **User impact:** Beginners land on a chat and a starting position, not lesson one.
- **Technical impact:** None
- **Solution:** Make the Academy the Learn page, with Coach as a tab.
- **Complexity:** M
- **Depends on:** Owner decision
- **Testing:** Learn to first lesson in two taps.

#### UX-05 · The puzzle maker is called "Cheskys Theme Editor"

- **Severity:** P2
- **Location:** `src/components/AuthoringView.tsx:363`
- **Description:** Wrong heading. The real theme editor is another window.
- **Evidence:** Heading above "Puzzle Creator". A new account also sees "My Creations (3)", which are three built-in examples by Cheskys.
- **User impact:** Misleading name, and other people's work shown as yours.
- **Technical impact:** None
- **Solution:** Rename to "Puzzle Creator"; list examples under "Examples".
- **Complexity:** S
- **Depends on:** None
- **Testing:** New account shows 0 creations.

#### UI-01 · No single source for colours

- **Severity:** P2
- **Location:** `src/components`, `src/App.tsx`
- **Description:** Colours are written into components, then rewritten by generated files.
- **Evidence:** 2,114 written colours, 292 different ones. The most used is gold `#F5C453` (644), while the product looks blue.
- **User impact:** Uneven screens, and unreadable text such as A11Y-04.
- **Technical impact:** A developer cannot tell a colour from the code. Every change needs a regeneration step.
- **Solution:** Replace by meaning (surface, text, accent, reward, danger), one screen at a time, then retire the generators.
- **Complexity:** L
- **Depends on:** Design system (section 12)
- **Testing:** Count goes down each release; theme tests.

#### UI-02 · Text is too small and too heavy

- **Severity:** P2
- **Location:** `src/**/*.tsx`
- **Description:** Very small sizes and the heaviest weight are the norm.
- **Evidence:** 506 uses of 10-11 px text; `font-black` 471 times against `font-medium` 49. On phones the bottom menu labels are 10 px.
- **User impact:** Tiring on phones; nothing stands out because everything is bold.
- **Technical impact:** None
- **Solution:** Six text sizes, 12 px minimum, three weights.
- **Complexity:** M
- **Depends on:** UI-01
- **Testing:** Search-based check that forbids sizes under 12 px.

#### UI-03 · Emojis look different on every device

- **Severity:** P2
- **Location:** `InGameChatPanel.tsx:34-45`, `ReactionBar.tsx`, `LeaderboardModal.tsx`, profile badges
- **Description:** Reactions and badges use the device's own emoji font.
- **Evidence:** You reported it; the code uses plain characters. Preset messages also contain joke spellings ("kodiiiiiiiiiiii", "sacraficeeeeeeee").
- **User impact:** Looks cheap next to the rest.
- **Technical impact:** None
- **Solution:** Use one artwork set for reactions and badges. Microsoft Fluent 3D emoji is published under the MIT licence (`@lobehub/fluent-emoji-3d`); copy only the pictures used. No new dependency.
- **Complexity:** S
- **Depends on:** Your choice of style
- **Testing:** All reactions load, have names, and total under 100 KB.

#### UI-04 · Screens differ in frame and mood

- **Severity:** P2
- **Location:** `/shop`, `/academy`, `/profile`, `/play`
- **Description:** Some screens have photo backgrounds, some flat; radii, tabs and headings differ.
- **Evidence:** About twenty written corner sizes; tabs look different on Play, Shop, Profile, Leaderboard and History (screenshots).
- **User impact:** Feels like several products.
- **Technical impact:** Few shared parts: 724 raw buttons against 10 uses of the shared one.
- **Solution:** Shared page header, tabs, button, card, empty state.
- **Complexity:** L
- **Depends on:** UI-01
- **Testing:** Screenshot comparison per screen.

#### PERF-03 · The style file is very large

- **Severity:** P2
- **Location:** `src/styles/apple-palette.css` (299 KB), `brutalist-palette.css` (91 KB)
- **Description:** Every visitor downloads the generated rules for all themes.
- **Evidence:** 855 KB raw, 76 KB compressed, 29% used on Home.
- **User impact:** Delays first paint.
- **Technical impact:** Grows with every new class.
- **Solution:** Load each theme's rules only when chosen; shrinks further with UI-01.
- **Complexity:** M
- **Depends on:** UI-01 for the full gain
- **Testing:** Start-up styles under 40 KB compressed; theme tests.

#### PERF-04 · The Shop jumps while loading

- **Severity:** P2
- **Location:** `src/components/shop/ShopView.tsx`
- **Description:** Content moves when the products arrive.
- **Evidence:** Layout shift 0.150; good is under 0.1. Other measured screens are at or under 0.012.
- **User impact:** Mis-taps.
- **Technical impact:** None
- **Solution:** Reserve space for the balance and category rows.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Layout shift under 0.05.

#### ARCH-01 · Very large files

- **Severity:** P2
- **Location:** `engine.ts` 2,340 lines, `server.ts` 1,913, `OnlineMatchView.tsx` 1,843, `App.tsx` 1,820, `MultiplayerLobbyView.tsx` 1,714
- **Description:** `App.tsx` holds 52 state uses and 33 effects.
- **Evidence:** Line and use counts.
- **User impact:** Indirect: bugs such as CHESS-01 hide easily.
- **Technical impact:** Hard to review and test.
- **Solution:** Split when a file is being changed anyway, starting with the lobby (one file per tab). No rewrite.
- **Complexity:** L
- **Depends on:** CHESS-01, UX-01
- **Testing:** Existing suites stay green on each split.

#### ARCH-02 · Type checking is loose and skips the server file

- **Severity:** P2
- **Location:** `tsconfig.json`
- **Description:** No `strict`, and `server.ts` is excluded.
- **Evidence:** 530 `any`, 33 suppressions. This month a syntax error in `server.ts` passed the type check.
- **User impact:** None directly
- **Technical impact:** Mistakes surface only when running.
- **Solution:** Include `server.ts` first, then `strictNullChecks` folder by folder.
- **Complexity:** M
- **Depends on:** None
- **Testing:** `npm run lint` covers `server.ts`.

#### ARCH-03 · Two versions of the same thing

- **Severity:** P2
- **Location:** `Room/WaitingRoom.tsx` and `multiplayer/ModernWaitingRoom.tsx`; `LeaderboardModal` and `WorldwideLeaderboardView`; `WorldwideMatchModal` and the lobby
- **Description:** Parallel screens from different periods.
- **Evidence:** All are still imported.
- **User impact:** The same task looks different depending on the entry.
- **Technical impact:** Fixes must be made twice.
- **Solution:** Pick one each, move the entries over, then remove the other with your approval.
- **Complexity:** M
- **Depends on:** UI-04
- **Testing:** Private-room and leaderboard browser tests.

#### OPS-04 · No error monitoring

- **Severity:** P2
- **Location:** `src/main.tsx`
- **Description:** No service receives crashes from players' browsers.
- **Evidence:** None found in code or dependencies; `main.tsx` listens only in development. 83 places ignore an error silently.
- **User impact:** Problems are known only when a player complains.
- **Technical impact:** No data to prioritise.
- **Solution:** Send crashes to the existing server (rate-limited, no personal data) and show them in the Command Center.
- **Complexity:** M
- **Depends on:** OPS-01
- **Testing:** Forced crash appears in the Command Center.

#### SEC-01 · Owner emails are in the public code

- **Severity:** P2
- **Location:** `src/config/privilegedAccounts.ts`
- **Description:** Three addresses ship to every visitor.
- **Evidence:** File is imported by the web app. Server and rules check powers separately, so this is exposure, not a way in.
- **User impact:** None
- **Technical impact:** Invites phishing of the owner.
- **Solution:** Read the role from the server's answer; keep the list on the server.
- **Complexity:** M
- **Depends on:** OPS-02 (rules)
- **Testing:** Search the built files for "@gmail.com"; owner sign-in test.

### P3 (6)

#### CHESS-03 · Chat with nobody in bot and local games

- **Severity:** P3
- **Location:** `src/App.tsx` game panel
- **Description:** The chat accepts messages that no one receives.
- **Evidence:** Sent "hello" in a local game: shown, no reader and no reply.
- **User impact:** Confusing.
- **Technical impact:** None
- **Solution:** Hide chat outside online games.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Tab absent on `/local` and `/ai`.

#### UX-06 · Sign-in text undersells guests

- **Severity:** P3
- **Location:** `src/components/LoginPage.tsx:243`
- **Description:** It says guests can play the bots.
- **Evidence:** A guest pressed Find Match and joined the search.
- **User impact:** Visitors may leave believing they cannot play people.
- **Technical impact:** None
- **Solution:** "Guests can play anyone. Sign in to keep your rating."
- **Complexity:** S
- **Depends on:** Confirm what guests may do
- **Testing:** Text check.

#### UI-05 · The "null-tech" badge covers controls

- **Severity:** P3
- **Location:** `src/App.tsx:1817`
- **Description:** It floats over the bottom-right corner.
- **Evidence:** Overlaps the Square Control switch at 1366 x 768.
- **User impact:** Blocks a switch.
- **Technical impact:** None
- **Solution:** Move it to the About window or the menu footer.
- **Complexity:** S
- **Depends on:** Owner preference
- **Testing:** Nothing overlaps at 1366 x 768.

#### A11Y-06 · Some small touch targets

- **Severity:** P3
- **Location:** `/academy`, `/shop`, `/profile`
- **Description:** Controls under 44 px, none under 24 px except one slider.
- **Evidence:** 17 in Academy, 14 in Shop, 4 in Profile at 360 px. All other screens: 0 or 1.
- **User impact:** Harder to tap.
- **Technical impact:** None
- **Solution:** Raise to 44 px.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Same measurement.

#### ARCH-04 · Unused packages

- **Severity:** P3
- **Location:** `package.json`
- **Description:** Never imported: `@modelcontextprotocol/sdk`, `bcryptjs`, `dotenv`, `glicko2`, `joi`, `next-themes`, `winston`. Six `@types/*` are in the wrong list.
- **Evidence:** Import search over all tracked code. Confirm by a clean install and build before removal.
- **User impact:** None
- **Technical impact:** Slower installs, more to keep safe.
- **Solution:** Remove in one small change.
- **Complexity:** S
- **Depends on:** None
- **Testing:** Clean install, build, all tests.

#### PERF-05 · Parts of the page come from other companies

- **Severity:** P3
- **Location:** `index.html`, `LoginPage.tsx:226`, `MultiplayerLobbyView.tsx:225`, `WorldwideMatchModal.tsx:277`
- **Description:** Google fonts, the Google logo and default avatars (DiceBear, which receives the player's ID).
- **Evidence:** Code. The logo and an avatar showed as broken pictures when those hosts were blocked.
- **User impact:** Broken pictures on filtered networks.
- **Technical impact:** Privacy and extra connections.
- **Solution:** Serve fonts and logo ourselves; draw initials instead of outside avatars.
- **Complexity:** S
- **Depends on:** None
- **Testing:** No outside request on Home except sign-in.

## 12. Recommended design system

Name colours by purpose, not by value. Suggested starting set, to be confirmed on real screens:

| Token | Use |
|---|---|
| `surface-0 / 1 / 2` | Page, panel, raised panel: obsidian to slate |
| `line` | Borders |
| `text-1 / 2 / 3` | Main, secondary, hint: all at least 4.5 contrast |
| `accent` | Steel blue: main action and current item only |
| `reward` | Gold: KÛRO, ranks and thrones only |
| `good / warn / bad` | Results and warnings |

- **Type:** 12, 14, 16, 20, 28, 40 px. Weights 400, 600, 700. Capitals only for short labels.
- **Spacing:** 4, 8, 12, 16, 24, 32, 48.
- **Corners:** 8 for controls, 12 for panels, round for avatars. No other values.
- **Buttons:** primary (one per screen), secondary, quiet, danger. 44 px high.
- **Shared parts, in this order:** button, tabs, page header, panel, field, empty state, dialog.
- **Board first:** on any screen with a board, it is the largest thing and fully visible on phones.
- **Motion:** 120-200 ms, only to show a change. Always respects reduced motion.
- **Identity:** the falcon, mountain scenery and Kurdish board patterns belong on Home, loading, empty states and results, never behind dense text.
- **Icons and emojis:** Lucide for controls, one artwork set for reactions.

## 13. Performance improvement roadmap

| Step | Now | Goal | Measure |
|---|---|---|---|
| Build the quiz bank ahead of time (PERF-01) | 2.3 s freeze | No task over 200 ms | Long tasks on `/academy` |
| Load theme styles on demand (PERF-03) | 76 KB compressed | Under 40 KB | Build output |
| Firestore after first paint, settings on demand (PERF-02) | About 607 KB at start | Under 400 KB | Network total |
| Result of the above | Home ready 4.8 s | Under 3.5 s | Same slow-phone script |
| Reserve space in Shop (PERF-04) | 0.150 | Under 0.05 | Layout shift |

Goals are targets, not predictions. Measure after each step, and stop if a step brings no gain.

## 14. Implementation roadmap

Small batches, one pull request each. Existing tests stay green, and new behaviour gets a test.

- **Phase A, critical fixes:** OPS-01 (owner), OPS-02 (owner, then code), CHESS-01, A11Y-04.
- **Phase B, core UX:** UX-01, CHESS-02, QA-01, UX-05, UX-06, CHESS-03, then UX-02, UX-03, UX-04.
- **Phase C, design system:** UI-03 (emojis), then tokens and shared parts (UI-01, UI-02, UI-04), then I18N-01 on each screen as it is touched.
- **Phase D, performance:** PERF-01 first (small, large gain), PERF-04, PERF-03, PERF-02.
- **Phase E, mobile and accessibility:** A11Y-01, A11Y-02, A11Y-03, A11Y-05, A11Y-06, UI-05.
- **Phase F, polish and quality:** OPS-04, OPS-03, SEC-01, ARCH-01 to ARCH-04, PERF-05.

**Tests to add:** Watch list; board fits at three phone sizes; Find Match visible; missing translation keys; contrast in dark and light; keyboard-only game; start-up size limit. Existing suites for online games, shop, academy, profile and dialogs serve as the regression set.

**Before each release:** automated tests, then a look on a real Android phone and a desktop, then approval by the owner.

## 15. Before and after

| Today | After |
|---|---|
| Watch Live: "1", then an empty page | List: "Ann 800 vs Ben 800, 5+3, Watch". If none: "No live games now", with Play |
| Play on a phone: seven tabs, profile card, twelve clocks, then Find Match | "5 + 3 · Find Match" at the top; other times and rooms below |
| Online game on a phone: four bars, then two thirds of a board | Opponent and clock, whole board, you and clock, actions |
| Kurdish chosen: English text, reversed layout | Whole screen in Kurdish |
| Puzzles, Daily Puzzle and Tactics Trainer | One Puzzles page with Daily, Trainer and Library |
| "Cheskys Theme Editor" opens a puzzle maker | "Puzzle Creator" |
| Academy: 2 seconds frozen on a slow phone | Lessons show at once; the quiz loads when opened |

## 16. Final professional assessment

Cheskys does not feel unfinished because of missing features. It has more than it can present clearly. Three things separate it from a polished chess platform:

1. **The main path is not protected.** Playing, seeing the board and watching should be the easiest things on a phone. Today they are the ones with faults.
2. **There is no shared design language in the code.** Colours, sizes and tabs were decided screen by screen, then corrected by generated files.
3. **Its strongest identity is not delivered.** A Kurdish chess platform that greets Kurdish readers in English gives away what no competitor offers.

The foundation is good enough to build on. Pause new features until Phases A and B are done.

---

## The 20 highest-priority improvements

1. Upgrade the live database before 2027-01-08 (OPS-01)
2. Show live games in Watch (CHESS-01)
3. Fit the online board on phones (CHESS-02)
4. Bring Find Match to the first screen (UX-01)
5. Publish the security rules and make a skipped run fail (OPS-02)
6. Remove the Academy freeze (PERF-01)
7. Run browser tests on every pull request (QA-01)
8. Translate Sign in and Home, then the other screens (I18N-01)
9. Fix unreadable text (A11Y-04)
10. Keyboard play on the 2D board (A11Y-01)
11. Replace the emojis with one artwork set (UI-03)
12. Speed up the first visit (PERF-02)
13. Lift the Firestore daily limit before a launch (OPS-03)
14. Merge the puzzle pages (UX-02)
15. Put the board first in Tactics Trainer (UX-03)
16. Make the Academy the Learn page (UX-04)
17. Colour, text and spacing tokens (UI-01, UI-02)
18. Shared buttons, tabs and headers (UI-04)
19. Error monitoring in the Command Center (OPS-04)
20. Correct names and texts: Puzzle Creator, guest wording, chat in bot games (UX-05, UX-06, CHESS-03)
