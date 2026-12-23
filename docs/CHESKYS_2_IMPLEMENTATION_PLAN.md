# Cheskys 2.0: implementation plan

Each batch is one reviewable draft pull request. Nothing is deployed or merged without your approval.

| Phase | Contents | Main risk | Done when |
|---|---|---|---|
| 0 Discovery | These four documents | — | You approve the architecture |
| 1 Foundation | Entry, tokens, shell, navigation, sign-in and guests, socket lifecycle, offline notice | Build or routing change affects the old app | Old suites pass; shell passes at seven sizes |
| 2 Core chess | Play, matchmaking, online game, rooms, Watch Live, phone board | Extracting game logic from `OnlineMatchView` | The existing online suites pass against both shells |
| 3 Platform | Command, Analysis, Academy, Competition, Identity (one PR each) | Missing data (see architecture, section 3) | Each page shows real data only |
| 4 PWA | Manifest, worker, install, update, offline | A stale cache that is hard to undo | Install, update and kill switch tested |
| 5 Quality | Performance, accessibility, security, regression | — | Targets measured before and after |
| 6 Release | Full QA, real devices, transition and rollback plan | Real phones are untested so far | You approve the switch |

**Performance targets** (from the audit): Academy no task over 200 ms; Home under 3.5 s on the slow-phone emulation; startup CSS under 40 KB compressed; Shop layout shift under 0.05. Phase 1 records the starting numbers.

## Phase 1: exact files

**Created**

```
next/index.html
src/next/main.tsx  src/next/App.tsx  src/next/router.ts
src/next/design/tokens.css  Button.tsx  states.tsx
src/next/shell/Shell.tsx  Rail.tsx  BottomNav.tsx  PageHeader.tsx  OfflineNotice.tsx
src/next/adapters/session.ts  src/next/adapters/socket.ts
src/next/pages/Placeholder.tsx
src/next/router.test.ts
tests/next/shell.e2e.cjs
```

**Modified**

| File | Change |
|---|---|
| `vite.config.ts` | add `next/index.html` as a second build input |
| `server.ts` | serve `dist/next/index.html` for `/next/*`, before the catch-all |
| `vercel.json` | rewrite `/next/:path*` to `/next/index.html` |
| `package.json` | add `test:next` |
| `docs/CHESKYS_2_PROGRESS.md` | progress |

No existing screen, service, database, rule or environment setting changes. No new dependency.

**Tests for Phase 1:** router unit tests; type check; build; browser suite (seven sizes, keyboard, skip link, sign-in as guest, one socket only, offline notice); existing Home, Themes and online suites to show the old app is unchanged.

**Security:** reuses the existing session code; no secrets; same CSP.

## Decisions needed before Phase 1

1. Approve option A (second entry at `/next/`).
2. Approve the two accent shades (architecture, section 6).
3. Confirm the meaning of "no Kurdish cultural branding" (section 7, point 6).
4. Unlinked at `/next/` on the live site, or branch only until launch.
