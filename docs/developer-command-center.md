# Developer Command Center

The staff console at **`/developer/command-center`**. It controls, monitors and moderates Chesskys.
Every action is enforced by `firestore.rules` on Google's servers and recorded in an append-only audit log.
The browser only decides what to show; a modified client gets refusals.

## Architecture

| Layer | What it is |
|---|---|
| Route | `src/system/routes.ts` resolves `/developer/command-center`; `src/main.tsx` renders `src/admin/ui/CommandCenterRoute.tsx` with only the auth provider. Lazy-loaded: nothing of it is in the app's startup code. |
| Access check (display) | `src/admin/roles.ts` mirrors the rules' roles; `CommandCenterRoute` shows sign-in, a 403 page (and reports the attempt), or the console. |
| Enforcement | `firestore.rules`. Roles, the audit link, platform switches, restrictions and session revocation. |
| Services | `src/admin/*.ts`: `audit`, `platformConfig` (read) and `platformConfigWrite`, `moderation`, `staff`, `exports`, `detectors`, `incidents`, `probes`, `securityEvents`, `reauth`. |
| UI | `src/admin/ui/` (shell, command palette, confirmation dialog, toasts) and `src/admin/ui/sections/*` (14 sections). Styles in `src/styles/command-center.css`, scoped under `.cc`. |
| App wiring | `src/system/PlatformProvider.tsx` (one live listener on the platform config), banners in `src/system/SystemBanners.tsx`, panel/mode gating in `src/App.tsx`, forced sign-out in `src/system/AccountGate.tsx`. |

There is no backend server on the Vercel deployment, so Firestore security rules are the server-side
enforcement. Everything that needs the Firebase Admin SDK, server logs or cloud monitoring is shown in the UI as
**Not connected**, with what it needs. No control pretends to work.

## Roles

| Role | Who | Can |
|---|---|---|
| Developer (super admin) | Founder emails in `firestore.rules` (verified), the `custom_role: developer` token claim, or `staff/{uid}.role == 'developer'` | Everything: platform switches, maintenance, emergency, configuration and rollback, staff roles, session revocation, exports and backups, full audit log |
| Administrator | Admin emails in the rules (verified), the `role: admin` claim, or `staff/{uid}.role == 'admin'` | Warnings, limits, suspensions, bans, unbans, appeals, notes, investigations, incidents. Own audit entries only. |
| Moderator | `staff/{uid}.role == 'moderator'` | Reports, warnings, chat limits, notes. Own audit entries only. |
| Player | everyone else | Nothing in the console (403 page; the attempt is reported) |

Only a super admin can write `staff/{uid}`, and only within 15 minutes of signing in. Founders cannot be demoted from the app.

**Change from before:** the admin email used to have full developer rights in the rules (it could rewrite system
configuration and any profile). It is now an Administrator. To give it developer rights, a founder grants
`developer` in Users → Staff roles.

## Security model

- **Audit link.** Every privileged write carries `auditId`. The same atomic batch must create `admin_audit/{auditId}`, which must be new, written by the same user, and name the same target. Without it the write is refused, so no privileged change exists without a record.
- **Append-only audit.** `admin_audit`, `moderation_events`, `config_history` and `export_jobs` allow `create` only. No role can update or delete them through Chesskys. (Firebase console and Admin SDK access are outside the rules; restrict those IAM roles.)
- **Platform switches** (`system_configs/platform.switches`) are checked by the rules on every guarded write: matchmaking, online games and rooms, chat (games, rooms, private messages), friend requests, tournaments, registration (new profiles), guest writes and notifications. Staff are exempt. Running games, existing data and offline features are untouched.
- **Versioned configuration.** Each save must be version `current + 1` and must create `config_history/{version}` in the same batch. Concurrent saves cannot overwrite each other. Rollback saves an old version as a new one.
- **Restrictions.** `warning`, `suspension`, `ban` (with optional end time; ends automatically), and `limit` with scopes (`chat`, `matchmaking`, `tournaments`, `friends`). The shape is validated by the rules. Reasons are shown to the player; internal notes live only in `moderation_events` (staff-only).
- **Session revocation.** `users/{uid}.sessionsRevokedAt` (super admin, recent sign-in, audited). The rules refuse writes from any token whose `auth_time` is earlier, and the app signs that player out on its next check (sign-in, tab focus, or every 10 minutes). Firebase refresh tokens themselves can be revoked only with the Admin SDK (not set up).
- **Re-authentication.** Entering or leaving emergency mode, granting roles and ending sessions require a sign-in within 15 minutes, checked by the rules through `auth_time`. The UI asks the user to confirm their Google account again when needed.
- **Exports** run in the developer's browser with their own rule-checked access. Keys matching password/secret/token/key/session/credential/audio are removed, email addresses are masked, and CSV cells that would run as spreadsheet formulas are defused. Each export records row count, size and SHA-256 in `export_jobs` and the audit log. Files are never stored on a server.
- **Detections never act on their own.** Findings (win trading, impossible ratings, sign-up bursts, repeated refused actions) carry severity, confidence, evidence and a recommendation. A person marks them investigating, false positive or resolved (audited). Thresholds are in the configuration.
- **Fixed during this work:** `system_health` accepted writes from anyone (now read-only); founders could not switch maintenance mode (they were missing from the rules' developer check); the admin email held developer powers.

### Remaining security findings (not changed here)

- `user_invites` allows any read and write (`allow read, write: if true`). It is used for room invites; tightening it needs the invite flow reviewed first.
- `src/context/AuthContext.tsx` ships "developer passkeys" (for example `qaessafty`, `founder#0`) to every browser. They only unlock developer screens on the client (the rules ignore them, and so does the command center), but they should be removed.
- `users/{uid}` is readable by every signed-in player, which includes the restriction reason. Consider moving restriction details to a staff-and-owner-only document.

## Cost

Rules `get()` calls are billed reads:

- one extra read on each guarded write while `system_configs/platform` exists (switch check);
- one read of `staff/{uid}` when a non-founder's staff status must be checked (only on staff paths, or when a player writes someone else's data);
- one platform listener per visitor (1 read per visit plus 1 per change);
- the restriction re-check on tab focus (1 read).

Console actions are small, except exports (one read per document, capped at 50,000) and the security scan (up to about 2,000 reads).

## Deployment

1. **Rules and indexes.** Merging to `main` runs the "Deploy Firestore rules" workflow (`firebase deploy --only firestore`). It needs the repository secret `FIREBASE_SERVICE_ACCOUNT`; without it the deploy is skipped with a warning and the rules are **not** live (publish them with `npm run deploy:rules`). The workflow, which publishes `firestore.rules` and the composite indexes in `firestore.indexes.json` (audit log filters and player history). Index builds take a few minutes; until then those queries show "Firestore needs an index".
2. **Hosting.** No rewrite is needed: an unknown deep path is served `404.html`, which hands it to the app (`boot.js`), so `/developer/command-center` works on Vercel and on GitHub Pages. `vercel.json` adds `no-store`, `X-Frame-Options: DENY`, `no-referrer` and `noindex` for `/developer/*`.
3. **First use.** Sign in with a founder account, open Global Controls and save any change. That creates `system_configs/platform` v1; until then everything is on (defaults).
4. **Staff.** Grant roles in Users → Staff roles (needs a recent sign-in).

### Optional infrastructure (each unlocks marked "Not connected" panels)

| Needs | Unlocks |
|---|---|
| Firebase Admin SDK on a server (Cloud Functions, or Vercel functions with a service-account secret) | Revoking refresh tokens, disabling sign-in for banned accounts, custom-claim roles, max-concurrent-user caps, alert notifications |
| Blaze plan + Cloud Storage bucket + scheduled job | Scheduled full Firestore exports (managed backups), restore into a separate database for recovery tests |
| Google Cloud Monitoring / Logging (Blaze) | Database connections, slow queries, failed sign-ins, refused-write logs |
| Vercel Firewall / Observability | Request-pattern blocking, stricter rate limits, traffic and latency metrics |
| Identity Platform (billing) | Multi-factor authentication for developer accounts |

## Testing

| Test | Command | Covers |
|---|---|---|
| Rules | `FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npx tsx tests/firestore.rules.test.ts` | 142 checks: roles, audit link and immutability, moderator limits, switches on/off, versioning, emergency re-auth, session revocation, staff roles, exports, security events |
| Unit | `npm run test:admin` (part of `npm test`) | 69 checks: role mapping, config parsing/validation/diff/lockdown, redaction, CSV safety, checksums, sanction input, detectors |
| Browser | `npm run test:e2e:command-center` | 88 checks against the emulators: unauthorized access, admin vs developer, every section on desktop and phone, palette and shortcuts, switches enforced and rolled back, ban/unban/history, session revocation and sign-out, export redaction and checksum, panels and announcements in the app, emergency lockdown and exact restore, reduced motion |

The browser tests need the Firebase emulators (auth 9099, firestore 8085) started with this `firestore.rules`.
Restart them after changing the rules: a hot reload does not reach the named database the app uses.
Also needed is `VITE_USE_FIREBASE_EMULATORS=true npx vite --host 127.0.0.1 --port 5174`. Live Firebase hosts are blocked in the test browsers.
