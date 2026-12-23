# Backup and restore

## What exists

| | Firestore (profiles, KÛRO, shop, settings) | Render Postgres (live games, ratings history, friends, messages) |
|---|---|---|
| Provider backups | None. Managed backups and point-in-time recovery need Blaze (not available in Iraq). | None on the free plan. The database expires on 2027-01-08. |
| Our backup | `.github/workflows/backup.yml`: weekly export of every document through the Admin SDK (`scripts/backup/firestore-backup.ts`) | Same workflow: `pg_dump --format=custom` with the Postgres 18 client |
| Restore drill | Every run restores the export into a fresh Firestore emulator, re-exports it and compares the content hash | Every run restores the dump into a fresh Postgres 18 and checks the migrations table |
| Storage | One AES-256 encrypted file (gpg, passphrase secret) per run, kept 90 days as a GitHub Actions artifact, outside Render and Firebase | same file |
| Schedule | Sundays 02:17 UTC, plus "Run workflow" by hand | same |
| Cost | $0 (GitHub Actions free minutes; about 5–10 minutes a run) | $0 |

**Recovery point:** up to 7 days of data loss with the weekly schedule. Run the workflow by hand
before any risky change. Daily is possible later, but each Firestore export reads every document,
and Spark allows 50,000 reads a day for the whole app. The export stops at 25,000 documents so it
can never use up the quota players need. When the database grows past that, the export fails
loudly; raise `--max-docs` on a quiet day, or move data to Postgres.

**Recovery time:** about 30–60 minutes to decrypt and inspect a backup, longer to put data back
(see below).

**Verified so far:** the tooling and both drills ran locally against the emulator and a local
Postgres (228 documents, identical hash after restore; 29 tables, identical row counts; encryption
round trip; wrong passphrase refused; damaged and cut-off files refused). The backup of **production**
is not verified until the owner adds the three secrets and the first run is green.

## Owner setup (once)

GitHub → repository `cheskys` → Settings → Secrets and variables → Actions → New repository secret:

1. `BACKUP_PASSPHRASE` — make up a long passphrase (5+ random words). Store it in your password
   manager **and** on paper. Without it no backup can be opened, and nobody can recover it.
2. `FIREBASE_SERVICE_ACCOUNT` — the same JSON as Render's `FIREBASE_SERVICE_ACCOUNT_JSON`
   (Render → cheskys → Environment → reveal → copy). The rules-deploy workflow uses this name too.
3. `BACKUP_DATABASE_URL` — Render → cheskys-db → Info → Connections → **External Database URL**.

Then: Actions → Backup → Run workflow. Expected: a green run with an artifact named
`cheskys-backup-<date>`. Send a screenshot of the green run (not of any secret).

Keep a second copy: once a month download the newest artifact (Actions → Backup → the run →
Artifacts) to your own storage. Artifacts are deleted after 90 days.

## Opening a backup (any computer with gpg)

```bash
gpg --decrypt cheskys-backup-<stamp>.tar.gpg > backup.tar
```

```bash
tar -xf backup.tar
```

Inside: `firestore.ndjson.gz` (one JSON line per document; Firestore types are kept as
`{"__t":"ts"|"geo"|"ref"|"bytes",…}`), `postgres.dump` (pg_restore format) and
`postgres.counts.txt`.

Check a Firestore file:

```bash
npx tsx scripts/backup/firestore-backup.ts digest firestore.ndjson.gz
```

## Restoring

Restoring production is a deliberate decision by the owner, never automatic.

- **Firestore:** `firestore-backup.ts restore` writes only to the emulator. To recover specific
  documents in production (for example one player's wallet), restore into the emulator, read the
  needed documents there, and write them back with a reviewed one-off script run by the owner.
  A full overwrite of production is not supported on purpose: it would erase everything since the
  backup.
- **Postgres:** create an empty database, then
  `pg_restore --no-owner --no-privileges -d <new database url> postgres.dump`, and point
  `DATABASE_URL` at it (owner action in Render).
