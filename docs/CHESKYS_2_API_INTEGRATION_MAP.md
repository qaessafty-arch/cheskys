# Cheskys 2.0: API integration map

Phase 0, 2026-12-23. Read from `main` at `7e661e9` (the audit was made at `b3d6650`). Nothing here is assumed or proposed: where a schema has not been read yet, it says so.

## Identity on a request

| Caller | HTTP | Socket.IO |
|---|---|---|
| Signed in | Signed, HttpOnly, SameSite=Strict session cookie, made by `POST /api/auth/session-login` | Firebase ID token in `handshake.auth.idToken` (the cookie does not reach Render from cheskys.online) |
| Guest | Guest token from `POST /api/guest/token` (`services/guestSession.ts`) | `guestToken` in `handshake.auth` |

The `/api` gate checks every session cookie for revocation and disabled accounts. `server/db/api/router.ts` turns it into a caller; routes marked `requireCaller` answer 401 without one. "none on the route" means no guard is named on that line: the gate, a router-wide `app.use` (locks and rate limits) or checks inside the handler may still apply. Read the handler before using it.

## Core contracts (read in full)

| Integration | Input | Output | Errors |
|---|---|---|---|
| `POST /api/auth/session-login` | `{ idToken }` | `{ success, session }` (no `sid`); sets the cookie, 7 days | 400 no token, 401 invalid or revoked, 503 cannot verify |
| `GET /api/auth/session-verify` | cookie | `{ authenticated, session }` | 401 |
| `GET /api/v2/live/doc?path=` | path | `{ exists, data, version }` | from `apiErrorStatus` |
| `POST /api/v2/live/query` | `{ collection, where, orderBy?, limit? }` | matching documents; public lists cached about 1 s | private rooms hidden from non-staff |
| `POST /api/v2/live/write` | `{ ops: [...] }` | `{ results: [{ path, version }] }`; publishes change notices | 64 KB body limit; ownership checked in `repo/liveDocs.ts` |
| socket `db:subscribe` | room name, ack | `{ ok }` or `{ ok:false, error }` | `not allowed`, `too many`, `try again` |
| socket `join_match` | `{ matchId, uid, session? }` | `match_joined` / `roomJoined` | schema of the reply: read before Phase 2 |
| socket `make_move` | `{ matchId, gameId, from, to, promotion, clientTimestamp }` | `move_made`, `clock_sync` | `move_rejected { error }`; 5 moves a second |

**How the live site runs online chess:** the build sets `VITE_MATCH_STORE=postgres`. Matchmaking is done by `services/onlineMatchService.ts` over live documents (`matchmaking_queue`), rooms and match records are live documents, and moves go over the socket. The server also handles `join_queue`, but no frontend code calls it: **do not build on it**.

**Frontend modules to reuse, unchanged:** `services/liveDb.ts`, `services/pgApi.ts`, `services/onlineMatchService.ts`, `services/matchRules.ts`, `services/guestSession.ts`, `utils/socket.ts`, `config/gameServer.ts`, `context/AuthContext.tsx`.

**Schemas still to document:** every other row below, each before the batch that first uses it.

## What 2.0 uses

2.0 calls no endpoint by its address: everything goes through the current app's modules, so both apps send the same requests under the same guards. Nothing was added to the API or the socket.

| Page | Modules | Browser suite (`tests/next/`) |
|---|---|---|
| Shell, sign-in | `AuthContext`, `utils/socket` | `shell` |
| Command | `onlineMatchService`, `loggingService`, `dailyPuzzles`, `tournamentService` | `command` |
| Play, game, Watch | `onlineMatchService`, `chatService`, `pgApi`, `utils/seat`, `utils/liveGames`; socket `join_match`, `make_move` and the game's own events | `play` |
| Analysis | `engine/client` (in the browser) | `analysis` |
| Academy | `academy/client` (`/api/academy/*`), `dailyPuzzles`, `puzzleDatabase` | `academy` |
| Competition | `leaderboardService`, `tournamentService` (`/api/tournaments/*`) | `competition` |
| Identity | `AuthContext`, `loggingService`, `leaderboardService` | `identity` |
| Installing, offline | none; server answers are never kept | `pwa` |

## HTTP endpoints (generated from the source)

Consumers and tests are found by text search for the path, so `—` means no literal match, not proof that nothing calls it.

| Endpoint | Server | Route guard | Frontend consumers | Tests |
|---|---|---|---|---|
| POST `/api/stripe/webhook` | `server.ts:408` | none on the route (see note) | — | — |
| POST `/api/v2/feedback` | `server.ts:449` | none on the route (see note) | — | — |
| POST `/api/feedback` | `server.ts:459` | none on the route (see note) | AuthContext.tsx, reportIssue.ts | — |
| GET `/api/system-config/:name` | `server.ts:517` | none on the route (see note) | configFeed.ts | config-relay.e2e.cjs |
| GET `/.well-known/assetlinks.json` | `server.ts:527` | none on the route (see note) | — | — |
| GET `/api/health` | `server.ts:535` | none on the route (see note) | Systems.tsx, probes.ts | config-relay.e2e.cjs, guest-rooms-pg.e2e.cjs +4 |
| GET `/api/health/deep` | `server.ts:605` | none on the route (see note) | — | — |
| POST `/api/chess/validate-move` | `server.ts:617` | none on the route (see note) | Systems.tsx, security.ts | — |
| POST `/api/auth/session-login` | `server.ts:702` | none on the route (see note) | Systems.tsx, security.ts | session-security.integration.ts |
| POST `/api/auth/session-logout` | `server.ts:804` | none on the route (see note) | AuthContext.tsx, security.ts | session-security.integration.ts |
| POST `/api/auth/sign-out-everywhere` | `server.ts:816` | none on the route (see note) | security.ts | session-security.integration.ts |
| GET `/api/auth/session-verify` | `server.ts:832` | none on the route (see note) | — | session-security.integration.ts |
| GET `/api/academy/me` | `server.ts:929` | requireLearner | — | account.e2e.cjs |
| GET `/api/academy/balance` | `server.ts:931` | requireLearner | useKuroBalance.ts | — |
| POST `/api/academy/quiz/answer` | `server.ts:932` | requireLearner | — | — |
| POST `/api/academy/lesson/complete` | `server.ts:934` | requireLearner | — | — |
| POST `/api/academy/level/claim` | `server.ts:936` | requireLearner | — | — |
| POST `/api/academy/shop/buy` | `server.ts:938` | requireLearner | — | — |
| POST `/api/academy/shop/equip` | `server.ts:945` | requireLearner | — | — |
| GET `/api/academy/entitlements` | `server.ts:947` | requireLearner | entitlements.ts | — |
| GET `/api/academy/topup/status` | `server.ts:949` | none on the route (see note) | — | — |
| POST `/api/academy/topup/checkout` | `server.ts:950` | requireLearner | — | — |
| GET `/api/shop/catalog` | `server.ts:1036` | none on the route (see note) | — | session-security.integration.ts |
| GET `/api/shop/me` | `server.ts:1037` | requireLearner | — | session-security.integration.ts |
| POST `/api/shop/buy` | `server.ts:1038` | requireLearner | — | — |
| POST `/api/shop/equip` | `server.ts:1042` | requireLearner | — | — |
| GET `/api/shop/history` | `server.ts:1044` | requireLearner | — | — |
| GET `/api/shop/admin/overview` | `server.ts:1046` | none on the route (see note) | — | — |
| POST `/api/tournaments/join` | `server.ts:1063` | requireOpen | — | — |
| POST `/api/tournaments/start-match` | `server.ts:1078` | requireOpen | — | — |
| POST `/api/account/delete` | `server.ts:1098` | freshAuth | AuthContext.tsx | — |
| POST `/api/shop/admin/product` | `server.ts:1122` | freshAuth | — | session-security.integration.ts |
| POST `/api/shop/admin/grant` | `server.ts:1130` | freshAuth | — | session-security.integration.ts |
| POST `/api/security/telemetry-report` | `server.ts:1143` | none on the route (see note) | security.ts | — |
| GET `/api/fairplay/review` | `server.ts:1181` | requireReviewer | FairPlay.tsx, Systems.tsx | — |
| GET `/api/fairplay/player/:uid` | `server.ts:1192` | requireReviewer | — | — |
| POST `/api/chat/sanitize` | `server.ts:1204` | none on the route (see note) | Systems.tsx | — |
| POST `/api/friends/rate-limit-check` | `server.ts:1228` | none on the route (see note) | security.ts | — |
| GET `/api/leaderboard` | `server.ts:1255` | none on the route (see note) | Systems.tsx, WorldwideLeaderboardView.tsx | online-match-pg.e2e.cjs |
| GET `/api/leaderboard/rank/:userId` | `server.ts:1292` | none on the route (see note) | UserProfilePage.tsx, WorldwideLeaderboardView.tsx | — |
| GET `/api/profile/:key` | `server.ts:1330` | none on the route (see note) | PublicProfilePage.tsx | publicProfile.e2e.cjs |
| POST `/api/profile/:uid/report` | `server.ts:1353` | none on the route (see note) | PublicProfilePage.tsx | publicProfile.e2e.cjs |
| POST `/api/guest/token` | `server.ts:1386` | none on the route (see note) | guestSession.ts | session-security.integration.ts |
| POST `/api/avatar` | `server.ts:1400` | none on the route (see note) | ProfileModal.tsx | — |
| GET `/api/avatar/:uid` | `server.ts:1420` | none on the route (see note) | — | avatarImage.test.ts |
| GET `/api/leaderboard/distribution` | `server.ts:1440` | none on the route (see note) | WorldwideLeaderboardView.tsx | — |
| GET `/api/games/available` | `server.ts:1613` | none on the route (see note) | — | — |
| GET `/api/games/live` | `server.ts:1623` | none on the route (see note) | onlineMatchService.ts | guest-rooms-pg.e2e.cjs |
| POST `/api/games` | `server.ts:1633` | none on the route (see note) | onlineMatchService.ts | — |
| POST `/api/games/:id/cancel` | `server.ts:1689` | none on the route (see note) | — | — |
| POST `/api/games/:id/join` | `server.ts:1716` | none on the route (see note) | onlineMatchService.ts | guest-rooms-pg.e2e.cjs |
| GET `/api/rooms/join/:code` | `server.ts:1742` | none on the route (see note) | roomResolver.ts | — |
| POST `/api/rooms/join/:code` | `server.ts:1763` | none on the route (see note) | roomResolver.ts | — |
| GET `/api/games/:id/state` | `server.ts:1799` | none on the route (see note) | — | — |
| GET `/api/games/:id/pgn` | `server.ts:1806` | none on the route (see note) | — | — |
| GET `/api/games/:id/fen` | `server.ts:1817` | none on the route (see note) | — | — |
| GET `/api/games/:id/moves` | `server.ts:1824` | none on the route (see note) | — | — |
| POST `/api/ai/coach` | `server.ts:1831` | requireAiSession | Systems.tsx | — |
| POST `/api/gemini/recap` | `server.ts:1848` | requireAiSession | AiMangaRecap.tsx, Systems.tsx | — |
| GET `*` | `server.ts:1902` | none on the route (see note) | App.tsx, ModernWaitingRoom.tsx, ProfileModal.tsx +7 | brand.test.ts, command-center.e2e.cjs +9 |
| PUT `/api/v2/me` | `server/db/api/router.ts:107` | requireCaller | pgApi.ts | router.test.ts |
| PUT `/api/v2/me/presence` | `server/db/api/router.ts:113` | requireCaller | usePresence.ts | — |
| POST `/api/v2/me/presence-offline` | `server/db/api/router.ts:119` | requireCaller | — | — |
| GET `/api/v2/live/doc` | `server/db/api/router.ts:125` | none on the route (see note) | liveDb.ts | router.test.ts |
| POST `/api/v2/live/query` | `server/db/api/router.ts:143` | none on the route (see note) | liveDb.ts | router.test.ts |
| POST `/api/v2/live/count` | `server/db/api/router.ts:155` | none on the route (see note) | liveDb.ts | — |
| POST `/api/v2/live/write` | `server/db/api/router.ts:158` | none on the route (see note) | liveDb.ts | router.test.ts |
| GET `/api/v2/me/stats` | `server/db/api/router.ts:170` | requireCaller | AuthContext.tsx | router.test.ts |
| POST `/api/v2/me/stats` | `server/db/api/router.ts:173` | requireCaller | AuthContext.tsx | router.test.ts |
| GET `/api/v2/leaderboard` | `server/db/api/router.ts:180` | requireCaller | leaderboardService.ts | emoji.e2e.cjs, home.e2e.cjs +1 |
| GET `/api/v2/leaderboard/rank` | `server/db/api/router.ts:183` | requireCaller | leaderboardService.ts | router.test.ts |
| GET `/api/v2/friend-requests` | `server/db/api/router.ts:188` | requireCaller | friendService.ts | realtime.test.ts, router.test.ts |
| POST `/api/v2/friend-requests` | `server/db/api/router.ts:191` | requireCaller | friendService.ts | realtime.test.ts, router.test.ts |
| POST `/api/v2/friend-requests/:id/answer` | `server/db/api/router.ts:199` | requireCaller | friendService.ts | router.test.ts |
| DELETE `/api/v2/friend-requests/:id` | `server/db/api/router.ts:206` | requireCaller | friendService.ts | realtime.test.ts, router.test.ts |
| GET `/api/v2/users/directory` | `server/db/api/router.ts:213` | requireCaller | friendService.ts | — |
| GET `/api/v2/users/:uid/friends` | `server/db/api/router.ts:218` | requireCaller | friendService.ts | router.test.ts |
| DELETE `/api/v2/friends/:friendUid` | `server/db/api/router.ts:221` | requireCaller | friendService.ts | — |
| GET `/api/v2/users/:uid/blocks` | `server/db/api/router.ts:228` | requireCaller | friendService.ts | — |
| POST `/api/v2/blocks` | `server/db/api/router.ts:231` | requireCaller | friendService.ts | router.test.ts |
| DELETE `/api/v2/blocks/:uid` | `server/db/api/router.ts:238` | requireCaller | friendService.ts | — |
| GET `/api/v2/users/:uid/notifications` | `server/db/api/router.ts:245` | requireCaller | NotificationContext.tsx | — |
| POST `/api/v2/notifications` | `server/db/api/router.ts:248` | requireCaller | NotificationContext.tsx, RoomContext.tsx | router.test.ts |
| PATCH `/api/v2/users/:uid/notifications/:id/read` | `server/db/api/router.ts:260` | requireCaller | NotificationContext.tsx, RoomContext.tsx | — |
| POST `/api/v2/users/:uid/notifications/:id/answer` | `server/db/api/router.ts:264` | requireCaller | NotificationContext.tsx | — |
| DELETE `/api/v2/users/:uid/notifications/:id` | `server/db/api/router.ts:272` | requireCaller | NotificationContext.tsx, RoomContext.tsx | — |
| GET `/api/v2/users/:uid/game-logs` | `server/db/api/router.ts:278` | requireCaller | loggingService.ts | — |
| POST `/api/v2/users/:uid/game-logs` | `server/db/api/router.ts:281` | requireCaller | loggingService.ts | — |
| DELETE `/api/v2/users/:uid/game-logs/:logId` | `server/db/api/router.ts:290` | requireCaller | — | — |
| GET `/api/v2/matches/:id/chat` | `server/db/api/router.ts:296` | requireCaller | — | — |
| POST `/api/v2/matches/:id/chat` | `server/db/api/router.ts:299` | requireCaller | — | — |
| DELETE `/api/v2/match-chat/:id` | `server/db/api/router.ts:309` | requireCaller | — | router.test.ts |
| GET `/api/v2/direct-chats/:chatId/messages` | `server/db/api/router.ts:315` | requireCaller | chatService.ts | router.test.ts |
| POST `/api/v2/direct-messages` | `server/db/api/router.ts:318` | requireCaller | chatService.ts | realtime.test.ts, router.test.ts |
| POST `/api/v2/direct-chats/:chatId/typing` | `server/db/api/router.ts:335` | requireCaller | chatService.ts | — |
| GET `/api/v2/direct-chats` | `server/db/api/router.ts:343` | requireCaller | chatService.ts | — |
| POST `/api/v2/direct-chats/:chatId/read` | `server/db/api/router.ts:346` | requireCaller | chatService.ts | — |
| POST `/api/v2/direct-chats/:chatId/messages/:messageId/challenge` | `server/db/api/router.ts:350` | requireCaller | chatService.ts | — |
| POST `/api/v2/tournaments` | `server/db/api/router.ts:358` | requireCaller | — | home.e2e.cjs, router.test.ts |
| POST `/api/v2/tournaments/:id/join` | `server/db/api/router.ts:368` | requireCaller | — | router.test.ts |
| DELETE `/api/v2/tournaments/:id` | `server/db/api/router.ts:372` | requireCaller | — | router.test.ts |
| POST `/api/v2/puzzles` | `server/db/api/router.ts:378` | requireCaller | — | account.e2e.cjs, home.e2e.cjs +1 |
| PUT `/api/v2/puzzles/:id` | `server/db/api/router.ts:382` | requireCaller | — | router.test.ts |
| POST `/api/v2/puzzles/:id/like` | `server/db/api/router.ts:386` | requireCaller | — | router.test.ts |
| POST `/api/v2/puzzles/:id/solve` | `server/db/api/router.ts:389` | requireCaller | — | — |
| DELETE `/api/v2/puzzles/:id` | `server/db/api/router.ts:393` | requireCaller | — | router.test.ts |
| POST `/api/v2/feedback` | `server/db/api/router.ts:399` | none on the route (see note) | — | httpRateLimit.test.ts, router.test.ts |
| GET `/api/v2/feedback` | `server/db/api/router.ts:417` | requireCaller | — | httpRateLimit.test.ts, router.test.ts |
| PATCH `/api/v2/feedback/:id` | `server/db/api/router.ts:420` | requireCaller | — | router.test.ts |
| DELETE `/api/v2/feedback/:id` | `server/db/api/router.ts:424` | requireCaller | — | router.test.ts |
| GET `/api/v2/announcements` | `server/db/api/router.ts:430` | none on the route (see note) | — | router.test.ts |
| POST `/api/v2/announcements` | `server/db/api/router.ts:433` | requireCaller | — | router.test.ts |

## Socket.IO: browser to server

| Event | Server handler | Sent by |
|---|---|---|
| `ping` | `server/matchmaking/engine.ts:158` | socket.ts |
| `createGame` | `server/matchmaking/engine.ts:162` | — |
| `cancelGame` | `server/matchmaking/engine.ts:165` | — |
| `cancel_game` | `server/matchmaking/engine.ts:168` | — |
| `cancelWaiting` | `server/matchmaking/engine.ts:171` | — |
| `joinGame` | `server/matchmaking/engine.ts:175` | — |
| `join_match` | `server/matchmaking/engine.ts:179` | OnlineMatchView.tsx |
| `join_room` | `server/matchmaking/engine.ts:180` | — |
| `joinRoom` | `server/matchmaking/engine.ts:181` | — |
| `makeMove` | `server/matchmaking/engine.ts:183` | — |
| `make_move` | `server/matchmaking/engine.ts:192` | OnlineMatchView.tsx |
| `resume_match` | `server/matchmaking/engine.ts:202` | — |
| `resumeMatch` | `server/matchmaking/engine.ts:203` | — |
| `resign` | `server/matchmaking/engine.ts:205` | OnlineMatchView.tsx |
| `resolve_fate` | `server/matchmaking/engine.ts:206` | OnlineMatchView.tsx |
| `claim_draw` | `server/matchmaking/engine.ts:207` | OnlineMatchView.tsx |
| `offerDraw` | `server/matchmaking/engine.ts:208` | — |
| `offer_draw` | `server/matchmaking/engine.ts:209` | OnlineMatchView.tsx |
| `acceptDraw` | `server/matchmaking/engine.ts:210` | — |
| `accept_draw` | `server/matchmaking/engine.ts:211` | OnlineMatchView.tsx |
| `declineDraw` | `server/matchmaking/engine.ts:212` | — |
| `decline_draw` | `server/matchmaking/engine.ts:213` | — |
| `offerRematch` | `server/matchmaking/engine.ts:215` | — |
| `offer_rematch` | `server/matchmaking/engine.ts:216` | OnlineMatchView.tsx |
| `acceptRematch` | `server/matchmaking/engine.ts:217` | — |
| `accept_rematch` | `server/matchmaking/engine.ts:218` | OnlineMatchView.tsx |
| `declineRematch` | `server/matchmaking/engine.ts:219` | — |
| `decline_rematch` | `server/matchmaking/engine.ts:220` | — |
| `getBoardState` | `server/matchmaking/engine.ts:222` | — |
| `join_queue` | `server/matchmaking/engine.ts:226` | socket.ts |
| `leave_queue` | `server/matchmaking/engine.ts:227` | socket.ts |
| `tab_blur` | `server/matchmaking/engine.ts:228` | socket.ts |
| `abort_match` | `server/matchmaking/engine.ts:229` | — |
| `db:subscribe` | `server/db/realtime.ts:123` | pgApi.ts |
| `db:unsubscribe` | `server/db/realtime.ts:138` | pgApi.ts |

## Socket.IO: server to browser

| Event | First emitted at | Listened by |
|---|---|---|
| `system:config` | `server.ts:1485` | configFeed.ts |
| `roomListUpdate` | `server.ts:1646` | MultiplayerLobbyView.tsx |
| `gameCancelled` | `server.ts:1704` | — |
| `error_notice` | `server/matchmaking/engine.ts:188` | — |
| `playerReconnected` | `server/matchmaking/engine.ts:260` | OnlineMatchView.tsx |
| `opponentReconnected` | `server/matchmaking/engine.ts:264` | OnlineMatchView.tsx |
| `reconnect_success` | `server/matchmaking/engine.ts:266` | OnlineMatchView.tsx |
| `reconnect_failed` | `server/matchmaking/engine.ts:291` | — |
| `gameCreated` | `server/matchmaking/engine.ts:393` | — |
| `waitingForOpponent` | `server/matchmaking/engine.ts:397` | — |
| `createError` | `server/matchmaking/engine.ts:408` | — |
| `gameJoined` | `server/matchmaking/engine.ts:460` | OnlineMatchView.tsx |
| `joinError` | `server/matchmaking/engine.ts:474` | — |
| `match_joined` | `server/matchmaking/engine.ts:585` | OnlineMatchView.tsx |
| `roomJoined` | `server/matchmaking/engine.ts:586` | OnlineMatchView.tsx |
| `timerUpdate` | `server/matchmaking/engine.ts:766` | OnlineMatchView.tsx |
| `clock_sync` | `server/matchmaking/engine.ts:767` | OnlineMatchView.tsx |
| `move_rejected` | `server/matchmaking/engine.ts:840` | OnlineMatchView.tsx |
| `moveRejected` | `server/matchmaking/engine.ts:864` | OnlineMatchView.tsx |
| `drawDeclined` | `server/matchmaking/engine.ts:968` | OnlineMatchView.tsx |
| `draw_declined` | `server/matchmaking/engine.ts:969` | OnlineMatchView.tsx |
| `drawOffered` | `server/matchmaking/engine.ts:975` | OnlineMatchView.tsx |
| `draw_offered` | `server/matchmaking/engine.ts:979` | OnlineMatchView.tsx |
| `drawAccepted` | `server/matchmaking/engine.ts:994` | OnlineMatchView.tsx |
| `draw_accepted` | `server/matchmaking/engine.ts:995` | OnlineMatchView.tsx |
| `rematch_offered` | `server/matchmaking/engine.ts:1028` | OnlineMatchView.tsx |
| `rematchOffered` | `server/matchmaking/engine.ts:1032` | OnlineMatchView.tsx |
| `rematch_started` | `server/matchmaking/engine.ts:1134` | OnlineMatchView.tsx |
| `rematchStarted` | `server/matchmaking/engine.ts:1135` | OnlineMatchView.tsx |
| `game_reset` | `server/matchmaking/engine.ts:1136` | OnlineMatchView.tsx |
| `rematch_declined` | `server/matchmaking/engine.ts:1146` | OnlineMatchView.tsx |
| `rematchDeclined` | `server/matchmaking/engine.ts:1147` | OnlineMatchView.tsx |
| `boardState` | `server/matchmaking/engine.ts:1162` | OnlineMatchView.tsx |
| `queue_error` | `server/matchmaking/engine.ts:1178` | — |
| `queue_joined` | `server/matchmaking/engine.ts:1204` | — |
| `opponentDisconnected` | `server/matchmaking/engine.ts:1253` | OnlineMatchView.tsx |
| `playerDisconnected` | `server/matchmaking/engine.ts:1257` | OnlineMatchView.tsx |
| `playerAbandoned` | `server/matchmaking/engine.ts:1271` | — |
| `move_made` | `server/matchmaking/engine.ts:1514` | OnlineMatchView.tsx |
| `gameOver` | `server/matchmaking/engine.ts:1549` | OnlineMatchView.tsx |
| `game_over` | `server/matchmaking/engine.ts:1550` | OnlineMatchView.tsx |
| `rating_saved` | `server/matchmaking/engine.ts:1653` | OnlineMatchView.tsx |
| `match_aborted` | `server/matchmaking/engine.ts:1675` | OnlineMatchView.tsx |
| `gameExpired` | `server/matchmaking/engine.ts:1962` | — |
| `gameStarted` | `server/matchmaking/engine.ts:2083` | — |
| `match_found` | `server/matchmaking/engine.ts:2084` | — |
