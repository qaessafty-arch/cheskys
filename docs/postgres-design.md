# Cheskys: move from Firestore to Render Postgres (phase 2 design)

Status: **proposal for review. No code or live data has changed.**

## 1. What stays and what moves

| Part | Stays | Moves |
|---|---|---|
| Sign-in (Firebase Auth: Google, Apple, email, phone) | Yes | |
| Player profiles, settings, ratings | | Postgres |
| Games, live match state, move history | | Postgres |
| Live updates (chat, games, rooms, friends) | | Socket.IO (already on the Render server) |
| Friends, requests, blocks, notifications | | Postgres |
| Rooms and invites, direct messages | | Postgres |
| Tournaments, puzzles, feedback | | Postgres |
| Staff tools: audit, security events, incidents, config | | Postgres (append-only where it is a log) |
| Security rules (`firestore.rules`, 1,070 lines) | | Re-written as server checks, each one tested |

Why this shape: Firestore charges per read and write, and its free cap cannot be lifted on this database. Postgres has no per-read charge; the server plan (a few dollars a month) is the whole cost. The Render server already has the Admin SDK, Socket.IO and a database connection path, so the API lives there too.

## 2. Tables (proposed)

Player data uses the Firebase user id (`uid`, text) as the key, so existing accounts keep their identity.

**Identity and profiles**
- `users`: `uid` (PK), `display_name`, `username` (unique), `photo_url`, `avatar`, `country`, `flag`, `role`, `throne_seat`, `is_public`, `is_guest`, `elo_blitz`, `elo_rapid`, `elo_bullet`, `respect_points`, `games_played`, `wins`, `losses`, `draws`, `presence` (status, last_seen), `settings` (jsonb), `restriction` (jsonb), `created_at`, `updated_at`. Rarely-queried display fields go in a `profile` jsonb column.
- `user_private`: `uid` (PK), `email`, `updated_at`. Only the player and staff can read it.
- `usernames`: `name` (PK), `uid` (unique). The claim and the profile change happen in one transaction.

**Social**
- `friendships`: `(user_id, friend_id)` with `added_at`. Stored in both directions, as now.
- `friend_requests`: `id`, `from_uid`, `to_uid`, `status`, `created_at`, `updated_at`.
- `blocks`: `(user_id, blocked_uid)`.
- `notifications`: `id`, `user_id`, `type`, `data` (jsonb), `is_read`, `created_at`.

**Games**
- `matches`: `id` (PK), `code` (unique), `host_uid`, `guest_uid`, `white_uid`, `black_uid`, `status`, `winner`, `reason`, `fen`, `pgn`, `turn`, `time_control` (jsonb), `white_seconds`, `black_seconds`, `last_move_at`, `fate_deadline`, `draw_offer_from`, `rematch_offer_from`, `tournament_id`, `created_at`, `updated_at`, `ended_at`.
- `match_chat`: `id`, `match_id`, `sender_uid`, `text`, `kind`, `created_at`. Only the last 200 messages are shown.
- `game_logs`: `id`, `user_id`, `date`, `mode`, `opponent_name`, `opponent_elo`, `player_color`, `result`, `reason`, `moves_count`, `time_control_name`, `pgn`, `final_fen`, `respect_change`, `elo_change`, `accuracy`. Indexed on `(user_id, date desc)`.
- Typing indicators are **not stored**. They travel over the live connection only. This removes most of the write cost.
- Matchmaking queue (`matchmaking`): `uid`, `elo`, `last_ping`, `status`. Old rows are cleaned up on a timer.

**Rooms and chat**
- `rooms`: `code` (PK), `creator_uid`, `opponent_uid`, `status`, `settings` (jsonb), `game_id`, `created_at`, `started_at`.
- `room_invites`, `room_chat`: same pattern as above.
- `direct_messages`: one row per chat pair; `dm_messages` for the messages.

**Content**
- `tournaments` (`data` jsonb plus `status`, `start_at`), `tournament_players`.
- `authored_puzzles` (`data` jsonb, `author_uid`, `likes_count`), `puzzle_likes` `(puzzle_id, uid)`. Like counts are kept in step with the likes table.
- `feedbacks`, `announcements`.

**Staff and operations**
- `system_configs` (`key` PK, `value` jsonb), `config_history` (append-only).
- `staff` (`uid`, `role`).
- `admin_audit`, `security_events`, `moderation_events`, `incidents`, `investigations`, `security_reviews`, `export_jobs`, `system_health`. Log-style tables, append-only. `security_events` is kept for 90 days, then deleted (see open questions).

## 3. Live updates

The server already runs Socket.IO. Each screen subscribes to a room such as `match:<id>`, `room:<code>`, `user:<uid>` or `dm:<pair>`. When the database changes, the server pushes the new data to that room.

- Clients connect with their Firebase ID token. The server checks it with the Admin SDK and only allows subscriptions the player is allowed to see.
- The roughly 35 current listeners map to subscriptions one-to-one. Phase 4 will do this in order, most sensitive first (games, then rooms, then chat).

## 4. Security: from rules to server checks

Firestore's rules are enforced by Google on every request. Moving to Postgres means the server must enforce the same rules. The plan:

1. List every rule in `firestore.rules` as a plain statement (for example, "a player cannot set their own role", "a move is accepted only from the side to move, and only if it is legal"). This list is produced in phase 3 and reviewed by you.
2. Each statement gets a test that tries the forbidden action and expects a refusal, the same way `tests/firestore.rules.test.ts` does now.
3. The email address is never written to the public `users` row.
4. Nothing in the client is trusted for ratings, results or roles. The server computes them.

The 306 rules tests are the safety net. Each one must have an equivalent test on the new API before the old one is removed.

## 5. Moving the existing data (phase 6)

- Export every collection with the Admin SDK to JSON, in a fixed order (users first, then games, then the rest).
- Transform into the tables above and load into a staging copy of Postgres.
- Check counts and a sample of records for each table against Firestore.
- Run a full two-player game on the staging copy.
- Switch over only after you approve the check results. Firestore data is kept read-only for a few weeks as a backup.

## 6. Phases and rough effort

| Phase | What | Effort (focused work) |
|---|---|---|
| 1 | Create the database (done) | — |
| 2 | This design, reviewed with you | 1–2 days |
| 3 | Schema, migrations, server API, and rule checks with tests | 1–2 weeks |
| 4 | Live updates over Socket.IO, starting with games | 1 week |
| 5 | Move the app's 48 files to the new service layer | 1–2 weeks |
| 6 | Copy the data, staging test, two-player game check | 2–3 days |
| 7 | Switch over; keep Firestore as a read-only backup | 1 day, then a watch period |

Total: roughly 4–6 weeks of focused work. The live online game is the riskiest part, so it gets its own staging test before any switch.

## 7. Open questions for you

1. **Keep Firebase Auth?** Recommended: yes. It has no daily cap like this one.
2. **Move history:** keep the full PGN only (simple), or also store each move in its own row (lets us show a move list without parsing)? Recommended: PGN only, for now.
3. **Retention:** delete `security_events` after 90 days and matchmaking rows after an hour? Keep audit logs forever?
4. **Guest accounts:** keep them, or leave them out of the new system? Recommended: keep, but they can't save history (as now).
5. **Who can read the Command Center** stays the same as today, with staff roles checked on the server?

## 8. Risks

- **Regressions in online games**: mitigated by the staging test and by switching the game last.
- **Security gaps while rules move to the server**: mitigated by one test per rule and a review before switch-over.
- **Data loss during copy**: mitigated by read-only Firestore backup and count checks.
- **Costs**: Render Postgres is a fixed monthly plan. Check the plan price on Render before each upgrade.
