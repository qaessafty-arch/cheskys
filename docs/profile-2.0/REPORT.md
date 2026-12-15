# Profile 2.0: delivery report

Branch `claude/optimistic-allen-ufndaa`. **Not deployed.** Production needs the owner's approval.

## 1. What was built
- **Any player's profile**: `/profile?player=@username` or `?player=<uid>`. Opens from leaderboard names
  and from player rows (friends, search).
- **Server-built public profile** (`GET /api/profile/:key`). Shows:
  - name, username, avatar, banner, country, bio, join date, online yes/no
  - identity, rating, W/D/L, win rate, respect, best verified rating
  - recent rated online games
- **Viewer actions**:
  - friends: Add, Accept, Decline, Cancel, Remove
  - Block (asks first) and Unblock
  - Challenge and Message (friends)
  - Share link
  - Report
  - signed-out visitors get a Sign in button
- **Report a player** (`POST /api/profile/:uid/report`). Reasons come from a fixed list, with an optional note.
  Reports land in the staff's existing moderation list.
- **Achievements 2.0**:
  - SVG shield badges in place of emoji
  - fixed difficulty tiers (Common to Legendary)
  - other players' profiles show only achievements the server's numbers prove
- **Your own profile page is unchanged**, apart from the new badges. The Profile tab always opens it.

## 2. Where the numbers come from
| Shown | Source | Can a player fake it? |
|---|---|---|
| Rating, W/D/L, games, respect | `users/{uid}` fields that only the server's rating writer changes | No (firestore.rules lock them) |
| Recent games, rating chart, best verified rating | `rated_games` (server-written) + `online_matches` (moves) | No |
| Identity (Founder, Designer, Developer, Admin, Moderator, levels) | Worked out on the server: verified email, `staff/{uid}`, games and rating | No |
| Your own Statistics and Chess DNA tabs | This device's history, labelled as such (unchanged) | Only on their own screen |

## 3. Owner and staff accounts
- Founder and Designer (Sky) keep their identity and powers. Nothing about their access changed.
- On public profiles their frozen numbers show as **"Not rated"**, never ∞ or a fake rating.
- A note explains that their games never count towards ratings or leaderboards.
- The identity label is display only: no code reads it to grant access.

## 4. Privacy
- Fields are copied through an allowlist, so email, restriction, settings and match ids can never leave.
  A test checks this.
- A private profile shows only the name and avatar to others. The player and staff see it in full.
- A private opponent appears as "Private player" in other people's game lists.
- Presence is online yes/no only, with no timestamps and no current match.
- Reports: staff see the reporter. The reported player never does.

## 5. Security
- No Firestore rules were changed, and no rule was weakened.
- Both endpoints are rate-limited (profiles 60/min, reports 10/hour). Ids are validated.
- Reports need a signed-in, non-guest account. Self-reports are refused. One report per player pair per day.
- Avatar URLs must be https.

## 6. Tests run (all on this branch, against local emulators)
| Suite | Result |
|---|---|
| `npm test` (all unit suites, including the new publicProfile 14 and reports 10) | exit 0 |
| `npm run build` | exit 0 |
| `tests/publicProfile.e2e.cjs` (new) | 26 passed, 0 failed |
| `tests/profile.e2e.cjs` (own profile) | 65 passed, 0 failed |
| `tests/profile-banner.e2e.cjs` | 26 passed, 0 failed |
| `src/system/screenRoutes.test.ts` (new route cases) | 110 passed |
| Visual checks: 360, 390 light mode, 768 tablet, 1280/1440 desktop | No sideways scroll; last item clears the tab bar |

## 7. Known issues found (not caused by this work)
- `tests/account.e2e.cjs` fails at the deletion step **with or without these changes**.
  - Cause: the sign-in limiter allows 5 sign-ins a minute per IP, and the test signs in several times from one IP.
  - The same limit could affect real players who share a mobile carrier IP. It needs its own decision.
- Back-to-back e2e runs inside one minute can hit the same limit.

## 8. Not done, stated rather than faked
- **Clubs**: no club data exists. No club section is shown.
- **Image uploads** (avatar, banner): need paid storage. The presets stay.
- **Per-time-control ratings**: only one rating exists. Splitting it changes everyone's rating maths.
- **Bot games on public profiles**: bot games are written by the player's own device, so they are left off
  public profiles.

## 9. Before or after deploy (needs approval)
- Optional: a Firestore composite index on `rated_games` (`white.uid` + `savedAt`, `black.uid` + `savedAt`).
  - Without it the server falls back to an unordered query. That works, but for players with more than
    12 games as one colour the list may not hold their very newest games.
  - Adding the index is a production change: free, additive, no data touched.
- No environment variables or rules changes are needed.

## 10. Commits
`1c3d690` audit and plan · `03a19f2` endpoint · `be08e90` view any profile · `11b0e70` report ·
`f96c540` badges and tiers · `24009c9` private opponents and fewer reads ·
(plus `05b3176` login page fix from before).
