# Cheskys 2.0: application architecture

Phase 0, 2026-12-23, against `main` at `7e661e9`. **For your approval. No application code has been written.**
Companions: `CHESKYS_2_API_INTEGRATION_MAP.md`, `CHESKYS_2_IMPLEMENTATION_PLAN.md`, `CHESKYS_2_PROGRESS.md`.

## 1. What exists today

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind 4, one entry (`src/main.tsx` → `App.tsx`, 1,773 lines). Screens are one-segment paths (`system/screenRoutes.ts`). Providers: Auth, Settings, Notification, Room, Platform, Lock.
- **Server:** one Express + Socket.IO process (`server.ts`, 1,913 lines) on Render, which also serves the built app.
- **Hosting (corrected 2026-12-23):** cheskys.online is served by Render: its DNS points there and its replies carry Render's headers. Vercel also builds every merge, but the domain does not point at it, so `vercel.json` rewrites and headers do not apply to the live site. `config/gameServer.ts` still treats the domain as Vercel's and connects the socket to cheskys.onrender.com. A merge to `main` deploys both.
- **Data:** Firebase Authentication; Firestore (profiles, rules); PostgreSQL on Render (live matches, matchmaking and rooms, social, stats, content; 14 migrations).
- **PWA today:** a manifest and a service worker that caches only an offline page.
- **Tests:** `tsx` unit suites (`npm test`), Postgres repository tests, rules tests, and about 30 Playwright suites. CI runs the unit, build, Postgres and rules checks, not the browser suites.

## 2. What already works and is reused

Sign-in and guests; matchmaking; online games with server-checked moves and clocks; private rooms; live games list and spectating; ratings and leaderboards; tournaments; friends, direct messages and notifications; academy and its ledger; shop and payments; profiles; authored and daily puzzles; client-side engine (`src/engine`, a web worker) and AI coach endpoints; locks, restrictions, maintenance and crash states (`src/system`).

**Reusable as they are (no visual code):** `services/*`, `utils/socket.ts`, `context/*`, `engine/*`, `academy/*`, `system/` state logic, translations.
**Reusable with restyling:** `ChessBoard.tsx`, `MiniBoard.tsx`, `multiplayer/LiveGamesList.tsx`, `ConnectionStatus.tsx`, dialog focus handling (`useDialogRef`), the colour table in `styles/colours.css`.
**Not reusable without extraction:** `OnlineMatchView.tsx` (1,829 lines) and `MultiplayerLobbyView.tsx` (1,758 lines) hold socket handlers and game logic inside the screen. This is the largest risk of the project.

## 3. Missing capabilities

| Wanted | State | Needs |
|---|---|---|
| Spectator count | No data source (a component has an unused prop for it) | A server addition, or leave it out |
| Friends online | Presence is stored | Client work only |
| Recently played opponents | Derivable from game logs | Client work only |
| "Current challenges" | Direct-message challenges exist; no list of open ones | Check before Phase 3; may need an endpoint |
| Server-side game review | None; analysis runs in the browser | Stays in the browser |
| Error monitoring | None (audit OPS-04) | A separate decision |

PGN import and export must be checked screen by screen before Analysis is designed.

## 4. Recommended structure: a second entry in this repository, on the same site

| Option | Assessment |
|---|---|
| **A. New shell in this repository, served at `/next/`** (recommended) | Same origin, so the same session cookie, CSP, `/api` forwarding and socket rules. Imports the existing services directly. One CI, one set of tests. The old app is untouched until you approve the switch. |
| B. Separate package in this repository | Cleaner boundary, but the shared code must first be moved into a shared package: a large change to the working app before anything new exists. |
| C. Separate repository | A second origin: the SameSite=Strict cookie does not work across sites, the server must allow a new origin, and contracts get copied and drift. Not recommended. |

At the switch, `/next/` moves to `/` and the old entry is removed only after your approval.

### Proposed directories

```
next/index.html              second Vite entry
next/manifest.webmanifest    (in public/next/)
src/next/
  main.tsx  App.tsx  router.ts
  design/      tokens.css, Button, Field, Dialog, Tabs, Panel, states
  shell/       Shell, Rail, BottomNav, PageHeader, OfflineNotice
  adapters/    session, liveMatch, profile: thin layers over src/services
  pages/       command/ play/ watch/ analysis/ academy/ competition/ identity/
tests/next/                  browser suites for the new app
```

## 5. PWA approach

- Its own manifest (`id` and `scope` `/next/`) and its own service worker at `/next/sw.js`, so the current app's worker and installs are not disturbed.
- Cache only the versioned shell and static files of the new app. Never `/api`, the socket, account data or game state. No queued moves.
- A new version shows "Update available"; the player chooses when to reload, never during a live game.
- Offline: a clear notice, online actions disabled, no old match shown as live.
- Written by hand with a small build step for the file list, so no new dependency. A kill switch removes the worker if it misbehaves.

## 6. Design system: two problems in the locked palette

Measured contrast (WCAG AA needs 4.5 for normal text):

| Colour | on `#080D17` | on `#111821` | on `#1B2530` |
|---|---|---|---|
| main `#F2F5F9` | 17.8 | 16.3 | 14.2 |
| secondary `#A0AAB6` | 8.3 | 7.6 | 6.6 |
| muted `#778391` | 5.0 | 4.6 | **4.0** |
| accent `#2878DB` as text | **4.4** | **4.1** | **3.6** |

White on an accent button is **4.4**. The accent cannot pass AA as small text or as a filled button with white text. Proposed, keeping `#2878DB` for borders, focus and large graphics: button fill `#2470C9` (white on it: 5.0), accent text `#4C95E8` (5.0 to 5.8), and no muted text on raised surfaces. **This changes a locked decision, so it needs your yes.**

## 7. Security and data-preservation risks

1. **The live database expires on 2027-01-08, 16 days from today** (audit OPS-01). Upgrade it, with a backup just before, whatever happens with 2.0.
2. Security rules are still not published by the deploy workflow (OPS-02).
3. A Vercel preview of `/next/` would use the **production** `/api`, so testing there touches real data. The socket would also not connect on a preview host without `VITE_GAME_SERVER_URL` and an allowed origin. Test with emulators and a throwaway database.
4. Merging to `main` publishes. Until launch, `/next/` would be reachable by anyone who types it: unlinked and `noindex`, or kept on a branch.
5. Two shells on one origin share storage and sign-in. Sign-in logic must come from `AuthContext`, not a rewrite.
6. "No Kurdish cultural branding" conflicts with the current brand: the flag artwork, the description "Proudly Kurdish", Kurdish board and pieces, and theme art. I take it to mean the **new interface only**, keeping the Kurdish language, and never removing anything a player has bought or chosen. **Please confirm.**
7. Free Firestore daily limits can stop sign-in (OPS-03); avoid duplicate reads when both shells exist.
