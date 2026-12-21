# Cheskys multi-theme system: audit, architecture and status

## 1. Audit (what was already in the repo)

| Area | Finding |
| --- | --- |
| Colour engine | `UITheme` presets feed `deriveTokens` / `applyTokens` (`src/utils/themeTokens.ts`), which write the `--ds-*` CSS variables and correct contrast to WCAG (`checks`, `adjustments`). Mature, tested (`src/utils/themeTokens.test.ts`). |
| Component mapping | `src/styles/apple.css` plus the generated `apple-palette.css` remap Tailwind utility classes to tokens under `[data-ui-style]` / `[data-color-mode]`. `brutalist.css` is a separate style. `npm run theme:check` (part of `npm test`) fails with STALE if the generated CSS is not regenerated. |
| Switching | Existing presets switch without a reload, but cost is uneven: in the same settled measurement some presets take 900–1400 ms to the second frame, others under 150 ms. |
| Persistence | `SettingsContext` writes localStorage `chess_settings` and Firestore `users/{uid}.settings`; the active theme id is in `chesskys_active_theme_id`. |
| Cross-device sync | **Did not work.** `App.tsx` wrote the local theme id into settings at startup and the remote merge overwrote local with no timestamp comparison, so the last device to load won. |
| Entitlements | **None server-side.** Pro is sold via Stripe Payment Links (`VITE_PRO_*_URL`); nothing records a purchase against an account. |
| Board | `ChessBoard.tsx` has per-theme styles; the `custom` theme reads `--board-light/dark/border`. Marker colours (last move, selected, legal, check) were fixed per board theme, not tokens. |
| Fonts | Loaded from Google Fonts. The meta CSP allows it; the report-only header in `vercel.json` also allows it. |

## 2. Architecture (built on top, no second token system)

An **identity** = existing `UITheme` colours + typography + shape + elevation + motion + chess board/piece options + a lazy stylesheet.

```
src/themes/
  types.ts         IdentityId, ThemeIdentity, CatalogEntry
  registry.ts      the eight identities (data only)
  engine.ts        identityVars(), ensureFonts(), ensureStylesheet(), applyIdentityLayer()
  identities/*.css one stylesheet per identity, scoped to :root[data-identity='<id>'], loaded on first use
  PixelPiece.tsx   12x12 bitmap pieces, SVG <rect>s, crispEdges
  catalog.ts       remote catalog: validate, merge, cache, offline fallback
  entitlements.ts  server-verified Pro access interface (reports "unavailable" without a backend)
  persistence.ts   last-write-wins resolution across devices
src/components/ThemeStudio.tsx   the Settings UI
```

* `applyThemeToDOM` ends with `applyIdentityLayer(theme.id)`: it sets a few `--ds-*` properties and `data-identity`. No React re-render is involved, so a theme change cannot reset a match.
* Identity ids must not collide with existing preset ids: `aurora` already existed (teal), so the new one is `aurora-night` (display name "Aurora"). A test enforces this.
* Board feedback colours are now tokens (`--ds-board-last/selected/legal/check`) consumed by `THEME_STYLES.custom`.
* Obsidian Blue remains the default; Reset returns to it.

### Still at rest, moving only when used

* Nothing moves by itself, and nothing glows, blurs or fades from colour to colour. Allowed exceptions: real progress (`role="status"`, `aria-busy`), Aurora's flat bands, and photos.
* `src/themes/character.ts` gives each of the 37 themes a corner shape and one of 17 movements (`data-motion`). A new theme must be added there; a test fails otherwise.
* `src/styles/theme-motion.css` is the only place the movements are defined. A movement plays once, for at most 400 ms, when a page or dialog opens, a button is pressed, the current section changes, or a theme is applied or previewed.
* With reduced motion on, none of them play.
* `tests/themes-motion.e2e.cjs` checks this in a browser. `E2E_OUT=dir` also saves a four-frame strip per movement.
* Home takes its colours from the active theme (`--hd-*` from `--ds-*` in `home.css`); do not hardcode a palette there.

## 3. Persistence and sync

Every real theme change is stamped `uiThemeAt`. `resolveTheme()`:

* newer stamp wins, on every device;
* a tie keeps local (a device never flips because of its own write echoing back);
* an unstamped account value only applies to a device that never chose a theme;
* when this device is newer than the account, it writes its settings up so devices converge.

Guests persist locally only. A failed Firestore write keeps the local choice (existing `safeUpdateDoc(...).catch`).

## 4. Pro library: what exists and what does not

* **Exists:** a catalog interface (`VITE_THEME_CATALOG_URL`) in which the server controls availability (`free`/`pro`) and `version`; strict validation; cached last valid catalog; built-in fallback; a bumped version replaces the cached copy. An entitlement interface (`VITE_ENTITLEMENTS_URL`) that sends the Firebase ID token and accepts only `{ "themes": [...] }`.
* **Does not exist:** any server that records purchases or serves Pro assets, and delivery of a *new* identity's stylesheet from the server (remote entries can only change metadata for identities this build can render). All eight shipped themes are **free**, so nothing existing is locked.
* **Integration points** for whoever builds the backend: (1) an endpoint that verifies the ID token and the purchase and returns the theme ids the account owns; (2) a catalog JSON `{ "themes": [{ id, version, name, description, availability }] }`; (3) for downloadable Pro assets, authorise the asset request server-side too, because the client check is convenience, not security.
* No checkout, Pro badge, or entitlement is faked: without a verified server answer a Pro theme shows as unavailable.

## 5. Verification (see the test files for the exact checks)

* `src/themes/themes.test.ts`: all eight identities against the brief's colours, WCAG checks through the existing token engine, board marker visibility on light and dark squares, token output, catalog validation/merge/cache/offline/malformed/503, entitlement handling, last-write-wins.
* Browser pass (Chromium, 1440x900 and 390x844): the Studio in the running page, preview/apply/cancel/reset for all eight, no page reload, the game on the board unchanged after every switch, identity persisting across a reload, no horizontal overflow, no console errors, screenshots of each identity with a piece selected.

## 6. Known limitations

* Web fonts could not be loaded in the test sandbox (no access to Google Fonts), so layout and contrast were verified with fallback faces; the intended faces are untested visually here.
* Preview recolours the interface and the Studio card shows the true board and markers, but the live board is only restyled on Apply (preview does not change the board theme setting).
* Not every screen listed in the brief was inspected in every theme: the board screen, header/navigation, Settings and the Studio were. Other screens inherit tokens and the shared card classes and are not individually verified.
* Pixel Art uses its own bitmap pieces. Other identities use the existing piece sets.
* No real device testing (touch/drag was not exercised on hardware).
