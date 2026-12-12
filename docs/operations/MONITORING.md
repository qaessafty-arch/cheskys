# Monitoring

| What | How | Alert | Status |
|---|---|---|---|
| Site, API, databases, game saving | `GET /api/health/deep` (Firestore read, Postgres `SELECT 1`, match-store state; cached 60 s; 503 when players are affected) | — | implemented, verified locally |
| Outside check, every 3 hours | `.github/workflows/uptime.yml` | GitHub emails the owner when a run fails | runs after merge to main |
| Outside check, every 5 min | Free external monitor (owner sets up, below) | email / phone app | owner action |
| Render health | `healthCheckPath: /api/health` (liveness only, never databases, so a database outage cannot cause restart loops) | Render restarts the instance | live |
| Failed deploys | Render → cheskys → Settings → Notifications | email | owner action |
| Game saving failures | log lines `[Matches] Could not save …` and `[Matches] DEGRADED …` | deep health 503 → uptime alert | implemented, tested |
| Payments | `[Payments] ACTION NEEDED …` when refunded KÛRO was already spent | Render logs | implemented, payments off |
| CSP reports | `[csp]` log lines | Render logs | live (report-only) |
| Proxy chain | `[client-ip shape]` 3 lines after every start (counts and flags, no addresses) | Render logs | implemented |
| Backups | `.github/workflows/backup.yml` fails when a part is skipped or a drill fails | GitHub email | needs owner secrets |

No player data, addresses, tokens or secrets are sent to any monitor.

## External monitor (owner, free)

1. Open https://uptimerobot.com and create a free account (no card).
2. Add New Monitor → type **Keyword** → URL `https://www.cheskys.online/api/health/deep`
   → keyword `"status":"ok"` → "alert when keyword not exists" → interval 5 minutes.
3. Alert contact: your email (and the phone app if you want push alerts).
4. Expected: the monitor turns green within 5 minutes. Send a screenshot of the green monitor.

Cost: $0. Risk: none (it only reads a public endpoint, at most one Firestore read a minute).

## Render notifications (owner, free)

Render → cheskys → Settings → Notifications → "Deploy failed" and "Service unhealthy" → email.
