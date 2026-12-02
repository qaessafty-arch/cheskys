# Developer Super Admin Command Center: inspection and implementation plan

Status: **plan only. No command-center code has been written yet.** Several items below change production infrastructure, cost money or cannot be built from the browser, so they need a decision first.

## 1. What the codebase is today

| Area | Current state |
|---|---|
| Frontend | React 18 + Vite single-page app, no router (`activeMode` state in `src/App.tsx`). Theme tokens in `src/utils/themePresets.ts`. |
| Hosting | `vercel.json` serves static `dist/` only. There is **no `api/` directory** and no Vercel functions. A GitHub Pages workflow also exists (`.github/workflows/deploy.yml`, currently failing: Pages not enabled). |
| Express server | `server.ts` has the `/api/*` routes (fair-play review, leaderboard, games, rate limits, session cookie). It runs only in the Docker setup (`docker-compose.yml`, `npm start`). |
| Backend data | Firebase Auth + Firestore (named database `ai-studio-remixchesskys-6c088f58-…`). No SQL database. No Firebase Admin SDK in `package.json`. |
| Authorization | Firestore rules decide what each signed-in user may write. Developer rights come from `isDeveloper()` in `firestore.rules`: a `role` or `custom_role` token claim, or the hard-coded admin email list. Founder emails are hard-coded in the rules and in `src/context/AuthContext.tsx`. |
| Existing admin UI | `src/components/DeveloperSettingsModal.tsx` (1,109 lines): users and roles, About-Us CMS, tools (feedback, database check, switcher, stickers, site status). Restriction editor and maintenance control were added in PR #38. |
| Existing audit trail | `src/services/loggingService.ts` and `LoggingView.tsx` are **player game logs**, not an audit trail. There is no audit collection. |
| Monitoring | `system_health` is read by the database check only. No metrics pipeline exists. |
| Sessions | `/api/auth/session-login` checks the Firebase ID token, then sets a **signed cookie** with a 7-day expiry. Nothing is stored server-side, so a session cannot be revoked. |
| Realtime | Firestore listeners. No WebSocket server exists. |

## 2. Security findings (fix regardless of the command center)

1. **Anyone can write to `system_health`.** `firestore.rules` has `allow write: if true` on `system_health/{docId}`. Verified on the emulator: an unauthenticated POST returns HTTP 200. The app only *reads* that collection, so the fix is `allow write: if false`. This is a one-line change to production rules and needs your approval to deploy.
2. **The admin account has developer rights.** `isDeveloper()` includes `isAdminAccount()`, so the admin email can write `system_configs`, edit users and read everything developers can. The spec requires that administrators cannot perform developer-only actions. The rules need separate `isAdmin()` and `isDeveloper()` functions.
3. **Developer status is decided by email in source code.** The list is in `firestore.rules` and `AuthContext.tsx`. Moving to custom claims requires the Admin SDK.
4. **Server endpoints may not be live.** If production is Vercel only, every `/api/*` call (leaderboard API, games API, Gemini recap, fair-play review, session cookie) fails there. Please confirm where production runs.
5. **Sessions cannot be revoked.** The signed cookie cannot be invalidated before it expires.

## 3. Spec items that cannot be built as written

| Requirement | Why not, and what is possible |
|---|---|
| Server CPU, memory, storage, DB connections | Not visible from the browser or from Firestore. Needs Google Cloud Monitoring (Blaze plan) or Vercel observability. |
| "Use real infrastructure metrics" for WebSocket connections | The app has no WebSocket server; it uses Firestore listeners. Listener counts can only be estimated from client heartbeats. |
| SQL injection detection, SQL backup, unrestricted SQL | Firestore is not SQL. Injection attempts can only be logged at the edge (Vercel Firewall/WAF), not detected inside the database. Restricted export/backup via the Firestore export API is possible. |
| Suspicious login locations | Needs IP geolocation at login. Only available server-side, and the IP is personal data. |
| Brute-force / credential stuffing detection | Firebase Auth sign-in failures are visible in Cloud Logging, not in Firestore. Requires log export. |
| MFA for developer accounts | Firebase Auth multi-factor needs **Identity Platform** (billing enabled). |
| Revoke sessions / force logout | Firebase `revokeRefreshTokens` needs the Admin SDK. Cookie sessions need a server-side session store. |
| Ban that blocks sign-in | Firebase Auth `disabled` flag needs the Admin SDK. Today a restriction only blocks writes (PR #38), which is correct but weaker. |
| Browser-side authorization | Not acceptable under the spec. All privileged actions must be enforced by Firestore rules or by a server with the Admin SDK. |

## 4. Proposed architecture

**Backend: Vercel Functions with `firebase-admin`** (`api/admin/*.ts`).
- Every endpoint verifies the Firebase ID token with the Admin SDK, then checks the caller's role from a custom claim (`role: developer | admin | moderator`).
- Requires one secret: a service-account key stored as a Vercel environment variable. **You need to create this key and approve storing it.**
- Alternative: Cloud Functions for Firebase. Needs the Blaze plan and a Firebase CLI deploy. Both options cost money at scale; Vercel functions are the simpler fit because the site is already on Vercel.

**Data (Firestore):**
- `admin_audit/{id}`: append-only. Rules allow `create` only, and no one (including developers) can update or delete. Each entry has actor, action, target, before, after, reason, result, timestamp, correlation ID.
- `platform_config/{version}` + `platform_config_current`: versioned feature switches and limits. Every switch change writes a new version, so rollback is re-applying an older version.
- `security_events/{id}`: written only by the server, read by developers.
- `user_moderation/{uid}` and `moderation_events/{id}`: sanctions history, notes, appeal status. Extends the restriction model from PR #38.
- `export_jobs/{id}`: export requests, status, file location, expiry, checksum.

**Enforcement of global switches:** the app reads `platform_config_current` and the rules check it on sensitive writes (matchmaking, chat, friend requests, registration). The rules read costs one billed read per guarded write, the same trade-off already accepted for restrictions.

**Live monitoring:** Firestore listeners on a small status document, updated by a scheduled function. No polling from the browser.

## 5. Phases

| Phase | Scope | Needs from you |
|---|---|---|
| 0 | Fix the two rules holes (`system_health` write, admin = developer). Add `isAdmin()` / `isDeveloper()` split. | Approve the rules deploy. |
| 1 | Command-center shell at `/developer/command-center` (lazy chunk, protected by the rules and the server). Platform switches with confirm, rollback and audit entries. Audit log viewer (read-only). User search and moderation (suspend, ban with expiry, unban, restrict chat/matchmaking/tournaments, notes, appeal status, history). | Service-account key for Vercel; confirm hosting. |
| 2 | Security event feed from the signals the app already has (restriction and rule-denied writes, rate-limit hits, telemetry endpoint), with severity, evidence, review status and false-positive marking. Human review only; no automatic bans. | Decide the retention period for security events. |
| 3 | Session revocation and forced logout (Admin SDK `revokeRefreshTokens`). Reauthentication before critical actions (Firebase recent sign-in). | None beyond phase 1. |
| 4 | Exports (CSV/JSON) with date ranges, redaction of personal and secret fields, audit records, expiring download links, SHA-256 checksum. | Retention and privacy review. |
| 5 | Backups via Firestore export to a Cloud Storage bucket, scheduled. Restore only into a staging database; production restore stays a manual, audited step. | Blaze plan and a bucket; cost approval. |
| 6 | Infrastructure monitoring (Vercel and Cloud Monitoring metrics), database health, error and performance views. | Blaze plan. |
| 7 | MFA for developer accounts (Identity Platform). Emergency controls. | Identity Platform (billing). |

Phases 0 and 1 can be built and tested on the emulators without any production change, apart from the rules deploy in phase 0.

## 6. Decisions needed

1. Approve the fix to the `system_health` rule and the admin/developer split (phase 0).
2. Where does production run: Vercel only, Docker, or both?
3. Approve a Vercel service-account secret for the admin API (phase 1).
4. Approve the Blaze plan (phases 5-6) and Identity Platform for MFA (phase 7), or choose to skip them.
5. Retention periods: security events, audit log, exports.
6. Who the developer roles belong to: confirm the founder emails and whether the admin account should lose developer rights.

## 7. Testing plan

- Rules tests (`tests/firestore.rules.test.ts`): anonymous, player, moderator, admin and developer each attempt every privileged write; audit log create-only.
- Admin API tests: missing token, wrong role, expired token, revoked session, invalid input, transaction rollback.
- Browser end-to-end (extends `tests/system-states.e2e.cjs`): a non-developer cannot open the route; an admin cannot perform developer actions; every switch shows its impact, requires confirmation and writes an audit entry.
- Performance: measure before and after on the production build.
