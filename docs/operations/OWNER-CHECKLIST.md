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

## 4. Decide the future of the Postgres database (before 2027-01-08)

The free Render Postgres `cheskys-db` expires on **2027-01-08**. Players do not use it today
(Firestore holds all live data; Postgres only holds a copy, behind switches that are off).

| Option | Cost | Effect |
|---|---|---|
| A. Let it expire | $0 | No player impact. Afterwards remove `DATABASE_URL` in Render → cheskys → Environment so the logs stay clean. |
| B. Neon free Postgres | $0 | Keeps a Postgres for the later move off Firestore limits. I can do the move with your approval. |
| C. Render Basic Postgres | ~$6/month | Over the $5 budget; needs your explicit approval. |

**Recommendation:** B if you want to grow past the free Firestore limits this year, otherwise A.
**Send back:** A, B or C.

## 5. Remove a finished one-time switch

- **Where:** Render → cheskys → Environment → `COPY_FROM_FIRESTORE` (if present).
- **Why:** it was for a one-time copy into Postgres. Each new label starts a full copy that reads every Firestore document (free-quota cost).
- **Cost:** $0. **Risk:** none; it causes a restart (games in progress are saved and restored).
- **Send back:** "removed" or "not there".

## 6. Legal pages (needed before a public launch)

There are no privacy policy or terms pages yet. I will not invent them. Send:
- the owner or company name, and country/city for the legal address;
- a contact email for privacy requests;
- minimum age for players (13? 16?);
- whether you sell KÛRO for real money at launch.

Services that receive player data (to list in the policy): Google Firebase (accounts, database), Render (hosting, logs), Stripe (only if payments are on), Google Gemini (only if AI coach features are used).

## 7. Old Vercel site

Keep `cheskys.vercel.app` until `www.cheskys.online` has run for at least two weeks without
problems. Then you can delete the Vercel project. Search engines now get `www.cheskys.online` as
the main address.

## 8. Payments stay off

Live Stripe payments were not enabled. Refunds and chargebacks are now handled correctly (the
KÛRO of that payment is taken back). Turning on live payments needs the legal pages first and your
explicit decision.
