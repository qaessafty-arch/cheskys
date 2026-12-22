# CHESKYS launch report — 2026-12-12

**Verdict: PRIVATE BETA READY.** Not public-launch ready (see blockers).

Live version: commit `7e55bc3` on Render (`cheskys`), www.cheskys.online.

## 1. What changed in this release

| Area | Change | Evidence |
|---|---|---|
| Game safety | Online games are only started when they can be saved. After 3 failed saves in a row, new games are refused with a clear message and a test save runs every 30 s; saves are retried twice. Games already running continue. | 9 new engine checks; 3201 local run without database: health 503, games refused |
| API | Unknown `/api/...` addresses answer a JSON 404 instead of the web page | live: `/api/does-not-exist` → 404 JSON |
| Health | `/api/health/deep`: Firestore read, Postgres, game saving, live commit | live: `status ok`, commit 7e55bc3 |
| Proxy chain | 3 log lines after each start show the forwarded-address shape (counts only) | live logs: 2 forwarded entries, the client is resolved to a public address, not the proxy (the shape is right; per-player limits were not load-tested) |
| Payments (still off) | Refunds and chargebacks take back the KÛRO of that payment; won disputes return it; KÛRO already spent is recorded as "unrecovered" and logged | 19 Stripe + 18 ledger tests |
| CI | Every push and pull request: typecheck, all tests, build; Firestore emulator job; Postgres job | `.github/workflows/ci.yml` |
| Uptime | Every-3-hours outside check of the site, health, deep health and JSON 404 | `.github/workflows/uptime.yml` |
| Backups | Weekly encrypted backup of Firestore and Postgres with automatic restore drills, kept 90 days on GitHub | `.github/workflows/backup.yml`; drills passed locally; **needs owner secrets** |
| SEO | Canonical/OG URLs now www.cheskys.online; robots.txt; sitemap.xml | live |
| Docs | ARCHITECTURE, BACKUP-AND-RESTORE, MONITORING, DEPLOY-AND-ROLLBACK, OWNER-CHECKLIST | `docs/operations/` |

No player data was changed, migrated or deleted. No environment variables, plans, DNS or
payments were changed.

## 2. Tests run (all local, emulators / local Postgres — nothing touched production data)

| Suite | Result |
|---|---|
| `npm test` (all unit and server tests) | pass (exit 0) |
| `tsc --noEmit`, `npm run build` | clean |
| Firestore rules | 385 / 0 |
| Session security integration | 54 / 0 (first run in batch: network reset to emulator, rerun alone passed) |
| KÛRO ledger | 18 / 0 · Stripe 19 / 0 · engine 50 / 0 · backup tool 6 / 0 |
| Postgres suites (`test:db`) | all passed |
| Backup drills | Firestore 228 docs identical hash after restore; Postgres 11 migrations identical counts; encryption round-trip |
| Browser: shop 51/0, academy 28/0, command center 106/0, chain locks 23/0, game chat 10/0, system states 116/0, dialogs 24/0, profile 65/0, home 168/1 → the failing check passes 24/0 against the full server (it needs the game server, not plain Vite) |
| Browser: two-player online game | 24 game checks pass (moves, forged results refused, server restart restores game and clocks, tournaments). 3 "no page errors" checks fail with "WebSocket closed without opened" — **the same 3 fail on the previous live code**, so not caused by this release; noted for follow-up |
| Live checks after deploy | `/`, `/play`, `/api/health`, deep health, JSON 404, robots, sitemap; logs clean |

## 3. Costs

| Item | Monthly |
|---|---|
| Render Starter web service (existing) | existing |
| Render Postgres free (expires 2027-01-08) | $0 |
| Firebase Spark | $0 |
| GitHub Actions (CI, uptime, backup) | $0 (private repo free minutes; about 2,000/month included — CI ~10 min a push, uptime 8 runs/day ≈ 240 min/month, each run counts as a full minute, backup ~40 min/month) |
| **New spending added** | **$0** |

Watch: if pushes are very frequent, GitHub minutes can run out (runs then stop; nothing is charged unless a spending limit is set). Fast 5-minute checks belong to the free UptimeRobot monitor.

## 4. Blockers for a public launch

Done on 2026-12-12 (second release): Privacy Policy and Terms (`/privacy/`, `/terms/`, 13+,
Qays Ibrahim / Null-tech, Erbil, contact cheskys.null@gmail.com), linked from the sign-in screen and
About; full account deletion (server-side, from Profile → Edit profile → Delete account, which
did not exist in the app before); KÛRO shown in the top bar only on the Shop and the Academy.

Still open:
1. **No production backup yet** until the owner adds three GitHub secrets (OWNER-CHECKLIST §1).
2. **Firebase Spark limits**: 50,000 reads / 20,000 writes a day for everything. Fine for a private beta; a public launch spike can hit the limit and stop the site until midnight Pacific time. The way out without Blaze is moving hot data to Postgres (plan in ARCHITECTURE.md), which needs a database decision (OWNER-CHECKLIST §4).
3. **Postgres expires 2027-01-08**. Live games, friends and messages are now kept there, so it must be upgraded or moved before then (OWNER-CHECKLIST §4).
4. The legal pages are written from how the app really works, but were not reviewed by a lawyer; English only.

## 5. Other risks / follow-ups

- CSP is still report-only (by design until reports are reviewed).
- Render auto-deploys even when CI fails until the owner switches Auto-Deploy to "After CI Checks Pass".
- One Render instance: a restart pauses play ~1–2 minutes; games are saved and restored.
- `COPY_FROM_FIRESTORE=catchup4` is still set in Render; harmless now ("nothing to do") but should be removed.
- The "WebSocket closed without opened" browser errors in the two-player test (present before this release).
