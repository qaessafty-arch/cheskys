# CHESKYS mobile audit (Phases 1–2)

Date: 2026-12-12. Code checked: `main` at `0af2bc5`.
Nothing was changed in the app, and nothing was deployed. This is a report only.

## How it was checked

- The app was run locally against the Firebase emulators. No production data was used.
- Test accounts were synthetic (emulator sign-in only).
- Headless Chromium. Phone checks used a Pixel 7 profile (412 × 915, real touch, scale 2.625).
- An automated sweep opened 22 routes at widths 320, 360, 390, 430 and 768, signed out and signed in (205 page loads). For each page it measured:
  - sideways scrolling;
  - buttons hidden under the bottom tab bar;
  - touch targets smaller than 32 px;
  - text smaller than 11 px;
  - console errors.
- A separate check placed a test overlay (`position: fixed; inset: 0; z-index: 9999`) inside the page to see what sits on top of it.
- Not checked: real devices, iOS Safari, landscape on every route, or a 3D board in a live online game.

## The main finding: pop-ups open underneath the header and tab bar

**Severity: high. It affects every route.**

**What happens.** A pop-up that opens inside the page content shows up *behind* two things:

- the top header, which covers its top;
- the bottom tab bar, which covers its bottom.

On the shop's product sheet at Pixel 7:

- the product title sits under the header;
- the sheet's ✕ button is under the header's avatar button, so tapping ✕ opens the account menu instead of closing the sheet;
- the tab bar covers the purchase area.

**Why.** In `src/App.tsx` the page container `<main>` has `z-10`. As a flex item with a z-index, it forms its own stacking layer. Everything inside it, including `position: fixed` pop-ups with `z-[90]` or `z-50`, is stacked as part of that layer, which sits under:

- the header (`sticky z-30`, `src/components/Header.tsx`);
- the tab bar (`fixed z-40`, `src/components/AppNav.tsx`).

The shop root adds a second `relative z-10` layer.

**Proof.** The test overlay with `z-index: 9999` inside `<main>` on `/local`, `/play` and `/shop`:

- a tap at its top hit the HEADER;
- a tap at its bottom hit the BOTTOM-NAV.

**Pop-ups mounted inside `<main>`, and so affected:**

| Area | Pop-up | Where it is used |
|---|---|---|
| Game | PromotionModal (pick a piece) | CoachPanel, AnalysisPanel |
| Game | GameOverModal (bottom sheet on phones) | OnlineMatchView |
| Game | promotion and "game ended" dialogs | OnlineMatchView |
| Game | resign and shortcuts dialogs | ModernFloatingControls |
| Shop | product sheet, ConfirmPurchase, PacksDialog | ShopView |
| Other | DailyPuzzleView, DatabaseView, GameRoom, Matchmaking, lobby modals | each view |

The generic overlay was proven on the game routes. Each game pop-up has not yet been opened one by one; that is part of the repair checks.

**Not affected.** These pop-ups are mounted outside `<main>`:

- Leave game, Checkmate, and the App-level Promotion and Game over (corrected after the audit; they were wrongly listed as affected);
- Profile, Settings, Friends, Leaderboard, New Game;
- Keyboard shortcuts, Username, Worldwide match.

**Repair (shell level, one change for every route).**

- Remove the stacking layer from `<main>`, and the extra `z-10` from the shop root.
- Or render the pop-ups into `document.body` with a portal.

The first is smaller. Each affected pop-up is then checked on a phone, including the game ones.

**Depends on:** nothing. Do this first.

## The tiny product-detail screenshot

- The phone screenshot showed:
  - a desktop header (rating, PRO badge);
  - a clipped "Mercy checkmate" title;
  - a large empty sheet;
  - a small centred bar at the bottom.
- The same picture appears when the page is drawn 980 px wide on a phone: `before-detail-980.jpg`.
- The page's viewport setting is correct (`width=device-width, initial-scale=1`), and no code changes it.
- Most likely the phone browser was in "Desktop site" mode or zoomed out. This is likely, not proven: it cannot be checked from here.
- The layering bug above is real either way. It is visible in the normal phone view too: `before-detail-pixel7.jpg`.

## Shop (`/shop`) at Pixel 7

`before-shop-pixel7.jpg`

| Problem | Cause | Severity | Repair |
|---|---|---|---|
| The balance panel sits beside the title and squeezes the description to about 5 words a line. It overlaps the right of the hero. | Header row is `flex flex-wrap`, and the panel does not drop below the title on narrow screens. | Medium | Stack title, then description, then balance on phones; keep side by side from `md`. |
| The KÛRO pill in the top bar covers the "CHESKYS" wordmark (only "CHESK" shows). | Left group shrinks (`min-w-0`, `truncate`), right group does not. The pill is wide on Shop and Academy only. | Medium | Shorter pill on phones, or hide the wordmark text when the pill is shown and keep the logo mark. |
| Background photo behind the hero lowers text contrast. | Scenery image under the hero text with no scrim. | Low | Dim the image behind the hero on phones only. |
| Product sheet title and ✕ under the header; purchase area under the tab bar. | Main finding above. | High | Main repair above. |

## Profile at Pixel 7

`before-profile-page-pixel7.jpg`, `before-profile-editor-pixel7.jpg`

| Problem | Severity | Repair |
|---|---|---|
| The camera button overlaps the avatar initials. | Low | Move it to the avatar's corner, outside the letters. |
| Quick-action chips wrap unevenly ("Sign out" alone on its own row). | Low | Even grid of actions, or a list. |
| Tab icons have no text labels. | Medium | Short labels under the icons. |
| The profile editor repeats the stats cards that are already on the page. | Medium | Remove the repeat from the editor; keep editing fields first. |
| The big "About Cheskys PRO" card and the large Send Feedback and Delete account cards push the settings down. | Medium | Make them plain rows in a list. |
| Content is cut above the sticky "Close Profile" footer, and the full-height dialog has its own inner scroller. | Medium | One scroller, with bottom padding equal to the footer height plus the safe area. |
| Delete account is a small text button inside a large red card. | Low | A plain row that opens the existing confirmation. The confirmation itself stays as it is. |

No profile feature is removed. Developer Settings stays visible only to owner and developer accounts (fixed earlier in `fded988`).

## Route inventory (automated sweep, 320–768 px)

Signed out unless marked. "Small text" is the highest count of elements under 11 px across the widths tested.

| Route | Sideways scroll | Hidden under tab bar | Targets < 32 px | Small text | Console errors |
|---|---|---|---|---|---|
| `/` home | none | none | 0 | 8 | none |
| `/play` | none | none | 0 | 23 (24 signed in) | none |
| `/ai` | none | none | 0 | 19 | none |
| `/local` | none | none | 0 | 19 | none |
| `/watch` | none | none | 0 | 11–12 | none |
| `/puzzles` | none | none | 0 | 12 | none |
| `/practice` | none | none | 0 | 10 | none |
| `/daily` | none | none | 0 | 15 | none |
| `/analysis` | none | none | 0 | 13–15 | none |
| `/learn` | none | none | 0 | 14 | none |
| `/academy` | none | none | 0 | 8–9 | 401 signed out (expected) |
| `/shop` | none | none | 0 | 8–9 | 401 signed out (expected) |
| `/tournaments` | none | none | 0 | 11–12 | none |
| `/leaderboard` | none | none | 0 | 8–12 | one 404 signed in (not yet traced) |
| `/profile` (signed in) | none | none | 0 | 8 | one 404 (not yet traced) |
| `/history` (signed in) | none | none | 0 | 9 | none |
| `/database` (signed in) | none | none | 0 | 8 | none |
| `/room` | none | none | 0 | 9 | none |
| `/login` | none | none | 2 (signed out) | 8 | none |
| `/404` | none | none | 0 | 0 | none |
| `/privacy/`, `/terms/` | none | none | 0 | 0 | none |

Notes:

- Many signed-in pages also logged `429 Too Many Requests`. That was the local server's rate limiter reacting to the sweep's fast page loads. It is a test effect, not an app bug.
- Decorative background shapes are wider than the screen, but they are clipped and cause no scrolling.
- The automated header-overlap check did **not** catch the KÛRO pill covering the wordmark. The wordmark clips itself inside its own box, so the boxes never touch. It was found by looking at the screenshot. The repair checks will compare positions instead.

## What is fine

- No route scrolls sideways at any tested width from 320 to 768.
- After scrolling, no buttons were left under the bottom tab bar.
- Nearly all touch targets are 32 px or larger.
- The viewport tag is correct; browser zoom is not blocked.
- Safe-area insets are already used for the tab bar and main padding.

## Repair order (proposed, not started)

1. **Shell stacking fix.** One change. Then open each affected pop-up on a phone, the game ones first: promotion, game over, leave game, checkmate.
2. **Shop.** Hero and balance stacking on phones, top-bar wordmark vs KÛRO pill, product sheet layout.
3. **Profile and profile editor.** Hierarchy, one scroller, labels.
4. **Small text.** Raise text under 11 px to an 11–12 px minimum, starting with `/play`, `/ai`, `/local`, `/daily`, `/analysis`. Board coordinates and clock layout are left alone unless they are clearly too small.
5. **Trace the two 404s** on signed-in `/leaderboard` and `/profile`.
6. **Tests.**
   - Add the overlay check, the shop sheet ✕ test and a no-sideways-scroll check to the e2e tests.
   - Run the existing suites.
   - Take before/after screenshots for shop, detail, profile, home and a game.

All of this happens on the work branch. Nothing goes to `main` (production) without a separate yes.

## Repair 1 done: pop-up layering

- `<main>` keeps its place above the background (`relative`, no z-index), so it no longer traps pop-ups. The extra `z-10` on the shop root is gone.
- The shared panel wrapper (`PanelContainer`) uses a background blur, which also traps fixed pop-ups. Removing the blur would change every screen's look, so the pop-ups inside the page now render straight into the page body with React `createPortal` instead.
- Changed: PromotionModal, GameOverModal, ChessAvatarModal, the room create/join/invite dialogs, the lobby game-creation dialog, UsernamePrompt, Matchmaking, the GameRoom end banner, and the dialogs inside AnalysisPanel, DailyPuzzleView, DatabaseView, OnlineMatchView, ModernFloatingControls and the shop (confirm, Get KÛRO).
- Left alone on purpose:
  - the chess drag piece (gameplay, positioned against the board);
  - the room countdown (meant to cover only the room card);
  - the shop product sheet (inline on desktop; it has no trapping parent now).
- Check: `tests/overlays.e2e.cjs` opens the real pop-ups at Pixel 7 size.
  - New code: 8 of 8 pass, no page errors.
  - Old code: the first checks fail (header over the top, tab bar over the bottom, ✕ not tappable).
  - The check covers: the shop sheet, the shop sheet ✕, Get KÛRO, the analysis FEN dialog, promotion (with a real promotion played to a8) and the daily puzzle calendar.
- Existing suites:

  | Suite | Result |
  |---|---|
  | shop | 51/51 |
  | online match | 27/27 |
  | dialogs | 24/24 |
  | coach hints | 10/10 |
  | home | 168/169 — the one failure ("the move that arrived meanwhile is on the board") also failed before this change |

  The type check and the production build pass.

## Repair 2 done: shop layout

- **Shop header:** on phones the title takes the full width and the balance box sits on its own row under the description. From 768 px up, they stay side by side as before.
- **Top bar:** below 640 px, when the KÛRO amount is shown (Shop and Academy only), the "CHESKYS" text is hidden and the logo stays, so nothing is half cut.
- **Measured at 360 and 412 px:** the description runs the full width (3 lines instead of about 5 words a line), and there is no sideways scroll at 360, 412, 768 or 1280.
- **Tests:** shop 51/51, academy 28/28, pop-ups 8/8. The type check and the build pass.
- **Not changed:** the background photo behind the hero (low severity, left for later).
- **Screenshot:** `after-shop-phones.jpg` (360, 412, 768).

## Also noted (not mobile)

The backup export now halves its page size when Firestore answers `RESOURCE_EXHAUSTED` (`0af2bc5`). Firestore uses the same error code for "free daily read quota used up". On a quota error the script therefore retries with smaller and smaller pages before it fails. It still fails correctly, just more slowly. It could check the message text and fail at once on a quota error.
