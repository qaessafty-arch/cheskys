# Cheskys — Phase 0 audit

Date: 4 December 2026. Nothing in the app was changed for this audit.

## How it was inspected

- **Code:** repository structure, dependencies, routes, Firestore rules, the matchmaking code and the build output.
- **Browser:** production builds of three versions, side by side, in headless Chromium:
  - **Original:** commit `8a21077`, before any redesign. This is the mobile design to protect.
  - **Live:** `main` at `af9d397`, which includes PR #50.
  - **Branch:** `claude/epic-mccarthy-zsr96p`, with four fixes not yet merged (see the last section).
- **Widths:** 320, 360, 390, 430, 768, 1024, 1440 and 1920 px, plus phone landscape (844×390).
- **Screens:** Home (game against the bot), Play (online lobby), Puzzles and Profile.
- **Limitations:**
  - The live site (cheskys.vercel.app) is unreachable from this environment, so the same commits were built locally instead.
  - Signed-in screens and two-player online games were not tested. They need real accounts and the database allowance, which was used up today.

Screenshots are in [`docs/audit/`](audit/). The `orig-vs-now-*` images show the original on the left and the current version on the right.

## Measured results

| Check | Result |
|---|---|
| Horizontal overflow, all widths and screens | None (0px everywhere) |
| Console errors | None |
| Board size, phone 320 / 390 / 430 | 278 / 348 / 388 px (full width) |
| Board size, tablet 768 | 696 px |
| Board size, phone landscape | **240 px**, partly behind the bottom tab bar |
| Desktop nav at 1024 px | **Broken.** The nav runs under the logo ("Home" is hidden by the PRO badge) and under the bell ("Profile" can't be clicked). |
| JavaScript | 4.1 MB in total. Loaded first: `index` 652 KB, `firebase` 714 KB. Also `three` 515 KB and two 370 KB view chunks. |
| CSS | **884 KB** in one file, mostly the generated theme palettes |
| Web fonts | The stylesheet lists 9 families, but only 3 font files download on a normal visit (Inter, Space Grotesk, JetBrains Mono: 102 KB). *Corrected after the first version of this audit, which counted the stylesheet.* |
| Brand images | `banner-1500x500.png` 1.1 MB and `logo-512.png` 523 KB exist, but pages load the WebP versions (10–96 KB). The PNGs are only the install icon and a social banner. *Corrected.* |
| Code size | 135 components, about 59,000 lines of TypeScript; 25 lazy-loaded imports |

## 1. What already looks excellent (keep)

**Mobile game screen** (`orig-vs-now-390-Home`):
- A compact header: menu, logo, bell, theme, profile.
- A five-tab bottom bar with clear icons and labels.
- The board spans the full width, with player bars above and below.
- Large clocks with tabular figures, easy to read at a glance.
- A 4×2 grid of game controls with clear labels.
- Moves and Chat as tabs, not stacked panels.

This structure is the strongest part of the product. It stays.

**Other strengths:**
- **Mobile online lobby:** a clear primary action (Quick Match) and the secondary actions as a quiet list.
- **Profile:** a clear identity block, three stat tiles, and one primary action.
- **Engineering:** a contrast-checked token engine (`themeTokens.ts`), real system pages (404/500/maintenance/restricted), reduced-motion support, a 3D board, 22 test suites.

## 2. What to preserve during the redesign

- The mobile layout order: player, board, player, view toggle, controls, moves/chat.
- The bottom tab bar and its five destinations.
- The clock treatment (large, tabular figures, inverted when active).
- The logo with the Kurdistan flag, in the header and the banner only.

## 3. What looks generic or AI-generated

- **The same header on every screen:** an icon tile, a title and a small pill, e.g. "Play Online · Live" and "Daily Puzzle · Puzzles".
- **Too many fonts listed:** nine families in the stylesheet, three used by the interface. Cinzel, Dancing Script and Playfair are now removed.
- **Content-free badges:** "PRO" next to the logo, and "Zagros Vanguard" with an emoji shield.
- **A generic hero:** the landing page (signed-out) is a marketing hero, not checked in this pass.
- **The "Board Aids" panel:** a stack of identical toggle cards.

## 4. Visual inconsistencies

- The palette in the code (`#05070d` base, `#087cff` blue) doesn't match the palette in the new brief (`#080D17`, `#2878DB`). Phase B moves to the brief's tokens.
- Bot picker and badges still use emoji as pictures, while the rest of the interface uses line icons.
- Toggles are green in Settings but blue in Board Aids.

## 5. Hard to use

- **Small phones (320–390 px):** the game controls (Resign, Undo, Flip) sit below the fold. You must scroll past "Board view" to reach them.
- **Tablet (768 px):** the controls are entirely below the fold, and the "null-tech" credit overlaps the 3D toggle.
- **Phone landscape:** the board is 240 px and partly covered by the tab bar.
- **Laptop (1024 px):** the nav overlaps the logo and the bell, and "Profile" can't be clicked.

## 6. Slow

- **CSS:** 884 KB in one file, loaded before the first paint.
- **Fonts:** one 53 KB Google Fonts stylesheet listing nine families blocks the first render; three font files follow.
- **Startup JS:** `index` and `firebase` together are about 1.4 MB before anything is interactive.
- **Images:** fine. Pages already use the WebP versions; the large PNGs are only the install icon and a download.
- **Lighthouse/Core Web Vitals:** not measured yet (Phase J measures before and after).

## 7. What breaks on mobile

- Landscape gameplay (see section 5).
- Critical game actions need scrolling on phones and tablets.
- No overflow, clipping or console errors were found at any phone width.

## 8. Redesign targets

In this order:
1. Mobile gameplay: controls within reach without scrolling.
2. Landscape layout.
3. Tablet layout.
4. The 1024 px desktop nav.
5. Unify the screen headers.
6. Fonts down to three.
7. The design tokens from the brief.
8. The board and piece customisation engine (live preview, reset, saved preferences).
9. Then the remaining pages.

## 9. Engineering findings

**Features in the brief that don't exist (not invented; listed for a decision):**
- **Chess960:** no implementation anywhere in the code.
- **The ±150 matchmaking rule:** not present.
  - The live game uses Firestore matchmaking, which pairs any two waiting players, with no rating window.
  - A separate Node server (`server/matchmaking/engine.ts`) has a widening window (50 → 300 by wait time). Vercel doesn't run that server.

**Reliability and security:**
- **Cloud allowance:** online play depends on the free Firestore quota (50,000 reads a day), which ran out today. Anyone can exhaust it on purpose. Firebase App Check isn't enabled.
- **`firestore.rules`, guest records:** anyone, signed in or not, can read and write any record in `guests/`.
- **Ratings:** players update their own stats within limits, but the rating is calculated in the browser, so a cheater can inflate it within those limits.
- **Test coverage:** no automated test covers Firestore matchmaking or a live two-player game.

## Not yet live

PR #50 merged with the first two redesign commits only. Four later commits are on the branch but not on the live site:
- The Settings button opening Gameplay.
- The new sounds.
- The quota message and shared sticker listener.
- The drag fix that keeps the piece under the cursor.

They need a new pull request.
