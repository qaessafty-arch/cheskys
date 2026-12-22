# Owner checklist

Things only the owner can do (accounts, money, secrets, legal facts). Never paste a secret into
chat or into GitHub issues; only into the settings fields named below. Send back the confirmation
asked for in each step.

## 1. Turn on weekly backups (most important)

- **Where:** GitHub → repository `qaessafty-arch/cheskys` → Settings → Secrets and variables → Actions → "New repository secret".
- **What:** add three secrets:
  - `BACKUP_PASSPHRASE`: a long passphrase you make up (5+ random words). Save it in your password manager and on paper. If it is lost, no backup can ever be opened.
  - `FIREBASE_SERVICE_ACCOUNT`: copy the value of `FIREBASE_SERVICE_ACCOUNT_JSON` from Render → cheskys → Environment. (If it already exists for the rules workflow, leave it.)
  - `BACKUP_DATABASE_URL`: Render → cheskys-db → Info → Connections → "External Database URL".
- **Then:** Actions → "Backup" → "Run workflow".
- **Why:** today there is no backup of any player data. Firebase backups need the Blaze plan, which is not available in Iraq.
- **Cost:** $0. **Risk:** each run reads every Firestore document once (fewer than 25,000 reads; the free daily limit is 50,000).
- **Expected:** a green run with an artifact named `cheskys-backup-…`.
- **Send back:** a screenshot of the green run (no secrets visible).

## 2. Make CI a real gate before deploys

- **Where:** Render → cheskys → Settings → Build & Deploy → Auto-Deploy.
- **Setting:** "After CI Checks Pass".
- **Why:** now Render deploys every commit to `main` even if tests fail.
- **Cost:** $0. **Risk:** a deploy waits ~5–10 minutes for the checks.
- **Expected:** the next deploy in Events shows it waited for checks.
- **Send back:** "done".

## 3. Outside uptime alert

- **Where:** https://uptimerobot.com (free account) → Add New Monitor.
- **Setting:** Keyword monitor, URL `https://www.cheskys.online/api/health/deep`, keyword `"status":"ok"`, every 5 minutes, alert to your email/phone.
- Also: Render → cheskys → Settings → Notifications → turn on "Deploy failed" and "Service unhealthy".
- **Why:** you hear about an outage before players tell you. **Cost:** $0. **Risk:** none.
- **Send back:** screenshot of the green monitor.

## 4. Keep the Postgres database alive (before 2027-01-08): the most urgent item

The free Render Postgres `cheskys-db` expires on **2027-01-08**. Since December 2026 the live site
keeps **online games, ratings history, friends, messages and notifications** there. When it expires,
online play and everything social stops. Render keeps an expired free database for 14 more days
(until about 2027-01-22) so that it can still be upgraded; after that the data is deleted.

| Option | Cost | Effect |
|---|---|---|
| A. Upgrade `cheskys-db` to a paid plan in Render | about $6/month (check the price Render shows) | Nothing moves, nothing stops. Recommended. |
| B. Move to another Postgres host with a free plan | $0 | Works, but the data has to be moved, the site pauses while it is, and free plans are small. |
| C. Let it expire | $0 | **Online play, friends and messages stop, and the data is lost.** |

- **Where for A:** Render → `cheskys-db` → Upgrade.
- **Send back:** A or B.

## 5. Remove a finished one-time switch

- **Where:** Render → cheskys → Environment → `COPY_FROM_FIRESTORE` (if present).
- **Why:** it was for a one-time copy into Postgres. Each new label starts a full copy that reads every Firestore document (free-quota cost).
- **Cost:** $0. **Risk:** none; it causes a restart (games in progress are saved and restored).
- **Send back:** "removed" or "not there".

## 6. Legal pages — done

`/privacy/` and `/terms/` are live with Qays Ibrahim / Null-tech, Erbil, Kurdistan Region, Iraq,
contact cheskys.null@gmail.com, minimum age 13 (parent's permission under the local age of digital
consent and for purchases under 18). Check that the mailbox cheskys.null@gmail.com is read. A
lawyer's review is recommended before live payments. If a processor is added or removed (for
example payments switched on), the Privacy Policy must be updated.

## 7. Old Vercel site

Keep `cheskys.vercel.app` until `www.cheskys.online` has run for at least two weeks without
problems. Then you can delete the Vercel project. Search engines now get `www.cheskys.online` as
the main address.

## 8. Payments stay off

Live Stripe payments were not enabled. Refunds and chargebacks are now handled correctly (the
KÛRO of that payment is taken back). Turning on live payments needs the legal pages first and your
explicit decision.
