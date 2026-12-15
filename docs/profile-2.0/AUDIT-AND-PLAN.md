# Profile 2.0: audit and implementation plan

Written before any Profile 2.0 code change. Everything below was read from the code on branch
`claude/optimistic-allen-ufndaa` at commit 05b3176.

## 1. Audit: what exists today

| Area | Where | State |
|---|---|---|
| Profile page | `src/components/UserProfilePage.tsx` (287 lines), `src/components/profile/*` | Your own profile only. Hero, stat bar, 5 tabs (Overview, Games, Statistics, Achievements, Friends). Keyboard tabs. Mobile layout and the bottom-nav padding (`pb-24`) are already handled. |
| Other players' profiles | none | **Missing.** There is no page for another player's profile. Leaderboard, friends and opponents can't open one. |
| Profile editor | `src/components/ProfileModal.tsx` (1303 lines) | Name, country, status (bio), privacy (`isPublic`), staff badge tools. |
| Avatar | `ChessAvatarModal.tsx` | Chess-piece avatar or the Google photo. No image uploads: Firebase Storage needs Blaze, which is out. |
| Banner | `src/utils/profileBanners.ts` | Preset banners (picker in the hero). No uploads, for the same reason. |
| Auth and identity | `src/context/AuthContext.tsx`, `src/config/privilegedAccounts.ts` | Founder = verified email in `DEVELOPER_EMAILS`; Sky = `SKY_EMAILS`. The owner's identity is applied in memory on the client only. Staff roles (developer/admin/moderator) live in the `staff` collection, written server-side. `firestore.rules isFounder()` mirrors the email list. |
| Badges | `UserProfilePage.tsx` `badges` | Title (GM/IM/FM/NM from the leaderboard API), Founder, Celestial, staff `customBadge`. Display only; no badge grants a permission. |
| Ratings | `server/ratings/firestoreRatings.ts`, `onlineResult.ts` | **Server-authoritative** for online games. One `elo` field in Firestore. Postgres has `elo_blitz/rapid/bullet` columns, but only one rating is really kept. The owner's and Sky's stats are frozen (`keepsOwnStats`), so their games never change anyone's rating through them. Practice rating for bot games is separate. |
| Server game record | Firestore `rated_games/{matchId}` | Written in the rating transaction: both uids, rating deltas, new ratings, winner, ending, `savedAt`. The default rule denies all reads, so it is server-only. The moves live in `online_matches/{id}` (players and developers only). |
| Game history on the profile | `services/loggingService.ts` → `game_logs` | **Client-written.** The rules let a player create their own logs with any content. Fine for a private diary, not proof for a public profile. |
| Statistics | `src/utils/profileStats.ts` | Computed in the browser from those client logs. |
| Chess DNA | `src/utils/chessDna.ts` | Already honest: measured areas only, sample sizes, and "needs N more" instead of a score. Data comes from the client logs and the coach memory on the device. |
| Achievements | `src/utils/milestones.ts` | Computed in the browser each time; nothing stored. Categories exist; emoji icons; no rarity and no earned date. |
| Friends and blocking | `services/friendService.ts`, `users/{uid}/friends`, `users/{uid}/blocked`, Postgres `friendships`/`blocks` (PG_SOCIAL is on) | Working. |
| Reporting a player | none | **Missing.** Only general feedback (`feedbacks`) exists. |
| Clubs | none | **Missing.** No club data model exists. |
| Guests and bots | `profile.isGuest`; bot games logged with `mode: 'ai'` | Guests get "Guest", rating 800 and no username. |
| Privacy | `isPublic` | Enforced only in the client view. The Firestore `users` doc is readable by every signed-in account, but it carries no email (that lives in `private/contact`). |

### Risks found

1. A public profile built on `game_logs` would show history a player can forge. Public numbers
   must come from `users/{uid}` (server-written rating fields) and `rated_games`.
2. The owner's ∞ stats are in memory on the owner's own device only. A public view must show
   the owner's identity without ∞ numbers posing as real ratings, and leaderboards must stay
   unaffected (they already pin thrones separately).
3. `isPublic: false` hides only the client page. A new server endpoint must honour it as well.
4. Spark plan limits: 50k Firestore reads a day. A profile endpoint must be bounded (≤ ~25 reads)
   and cached.

## 2. Plan (small commits, nothing deployed without approval)

**A. Server: public profile API** (`server/profile/publicProfile.ts`, plus tests)
- `GET /api/profile/:uidOrUsername`, signed-in callers (session or ID token) and guests. Returns an
  **allowlisted** public shape: name, username, avatar, banner, country/flag, bio, join date,
  rating, peak (if stored), W/D/L, games, respect, honour rank, presence (online yes/no only).
- `identity` worked out **on the server**: founder/designer from the verified email via Admin
  Auth, staff role from `staff/{uid}`, guest, otherwise a level from games and rating
  (Beginner < 10 games, Regular, Experienced ≥ 100, Expert ≥ 1800). It is display only;
  nothing reads it to grant access.
- `isPublic: false` → returns only name, avatar and "private" to anyone but the player and staff.
- Recent **server-verified** online games from `rated_games` (two queries, white and black, limit 20),
  joined with `online_matches` for moves, time control and opening when the doc still exists.
  Missing data stays missing; it is never filled in.
- 60-second in-memory cache per uid, and rate-limited.
- The owner and Sky: identity shown, and their frozen numbers flagged `exempt: true`, so the UI shows
  "Not rated: staff account" instead of ∞.

**B. Client: viewing any profile**
- `UserProfilePage` takes an optional `uid`. Own profile = current behaviour (nothing removed).
  Another player = data from the API, plus viewer actions: Add / Accept / Remove friend, Block,
  Challenge, Share, Report. Guests see a sign-up prompt in place of social actions.
- Open profiles from the leaderboard, friends list and online opponents.

**C. Overview and analytics on real data**
- "Verified" badge on stats from the server; the device stats stay labelled "this device".
- Rating progression from `rated_games` (new rating per game). Empty states when there is too little.

**D. Achievements 2.0**
- An SVG icon set in place of emoji, rarity tiers, and progress bars. Earned dates where the source
  has one. Server-verified achievements (online games, wins, rating) are computed from server data
  in the API; device-only ones stay labelled.

**E. Report a player**
- `POST /api/profile/:uid/report`, signed-in only, rate-limited, stored in `moderation_events` (already
  staff-readable) with a reason from a fixed list.

**F. Tests and verification**
- Unit tests for the identity rules, allowlist shape, privacy, owner exemption and the report endpoint.
- e2e against the emulator: own profile unchanged; another player's profile; private profile; guest view.
- Responsive checks at 360, 390, Pixel 7, tablet and desktop; bottom nav never covers content.

**Not in this release (stated, not hidden)**
- Clubs: no data model exists. Building one is a feature of its own; the profile shows no club
  section rather than a fake one.
- Avatar and banner image uploads: they need Firebase Storage (Blaze) or a paid store. Presets stay.
- Per-time-control ratings: only one rating is computed today. Splitting it changes rating maths
  for every player and needs its own approval.
- Firestore composite indexes, if the rated_games queries need them, are a production change and
  go in the deploy step that needs approval.
