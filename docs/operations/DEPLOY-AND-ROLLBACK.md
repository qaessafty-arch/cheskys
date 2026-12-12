# Deploy and rollback

## How a release reaches production

1. Work happens on a branch. Locally: `npx tsc --noEmit`, `npm test`, `npm run build`, and the
   emulator / browser suites for the parts touched (see `docs/operations/TEST-REPORT.md`).
2. Merge to `main`. GitHub Actions **CI** runs: typecheck, all unit and server tests, production
   build (Node 22); Firestore emulator job (rules, KÛRO ledger, shop, ratings, backup drill);
   Postgres job (repository tests).
3. Render auto-deploys `main`. **Owner setting to make CI a real gate:** Render → cheskys →
   Settings → Build & Deploy → Auto-Deploy → **After CI Checks Pass**. Until then Render deploys
   on every commit even if CI fails.
4. Firestore rules changes are published separately (workflow "Deploy Firestore rules" with the
   `FIREBASE_SERVICE_ACCOUNT` secret, or `firebase deploy --only firestore:rules`), only with owner approval.

## Which commit is live

- Render → cheskys → Events shows each deploy with its commit.
- `GET https://www.cheskys.online/api/health/deep` → `"commit"` (from Render's `RENDER_GIT_COMMIT`).

## Checks right after a deploy

```bash
curl -s https://www.cheskys.online/api/health/deep
```

Expected: `"status":"ok"`, `"acceptingNewGames":true`, the new commit.
Then in Render logs: `[Matches] Restored … game(s) in progress`, `[db] migrations up to date`,
three `[client-ip shape]` lines, and no `DEGRADED` or `Could not save` lines.

## Rollback

- **Code:** Render → cheskys → Events → the last good deploy → **Rollback**. Takes about 2
  minutes; games in progress are saved and restored after the restart. Then revert the bad commit
  on `main` (`git revert <sha>`) so the next auto-deploy does not bring it back.
- **Firestore rules:** republish the previous `firestore.rules` from git history.
- **Data:** see `BACKUP-AND-RESTORE.md`. No release in this stage changes stored data formats
  except two additive fields on new `academy_topups` records (`paymentIntent`, refund state), which
  older code ignores, so a code rollback is always safe.

## Never without the owner's explicit approval

Production data changes or migrations, environment variables, Render plans, DNS, deleting the old
Vercel deployment, switching payments on.
