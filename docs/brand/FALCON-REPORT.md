# Falcon identity: report (Phases 2–6)

Date: 12 December 2026. Branch `claude/optimistic-allen-ufndaa`. **Not deployed.**

## What changed

| Where | Change |
|---|---|
| Home hero | Monochrome peregrine falcon on obsidian on the right, fading into the text side. Its gaze leads to the player's name. New line "The art of precision" in electric blue above the greeting. A thin electric-blue light along the base. Mobile uses its own column width and crop height. In right-to-left languages the bird is mirrored to the other side |
| Play Now | Falcon wing silhouette behind the arrow. Glides 8 px forward on hover |
| Tournaments tile (Home) | Trophies photo replaced by a monochrome soaring falcon |
| Tournaments empty state | Trophy icon replaced by the wing mark, faint feather texture behind the card |
| Loading screen | Faint electric-blue wing silhouette behind the logo, fades in. Logo, flag and wordmark unchanged |
| Backup script (separate fix) | Restore now splits batches by size. See the last section |

Not changed: the logo, the Kurdistan flag, the Tournament Arena banner, the Kurdish board and pieces, the scenery, other screens, the server, the database, game logic.

## Assets

- Unsplash-licensed photos (free licence, not Unsplash+), sources in `public/brand/falcon/CREDITS.md`. 2400 px source files are in `design/falcon/source/`; `design/falcon/grade.py` rebuilds the web files.
- Graded to monochrome with cool obsidian shadows. Blue comes only from CSS. Nothing upscaled.
- Web files: hero 10 / 23 / 44 KB (480 / 800 / 1200 px, chosen by screen size), wings mark 3 and 9 KB, feather texture 26 KB, tournaments tile 6 and 16 KB.
- Removed: the chess-king hero photo (no longer used). The trophies tile was replaced.

## Motion

- Hero: one 1.4 s fade-and-settle when Home opens, then still. No fake wing flapping. The photos are stills, so the brief's rule applies.
- Play Now wings: 8 px glide on hover.
- Loading: 0.9 s fade-in. Never delays the app.
- With reduced motion turned on, nothing moves.
- Only opacity, scale and translate are animated (GPU-friendly, no layout shift). No new libraries.

## Game protection

The falcon only appears on Home, the Tournaments lobby and the loading screen. Checked in the browser that no falcon art exists on `/ai`, `/local`, `/puzzles`, `/practice`, `/analysis`, `/daily`. The board, pieces, clocks and controls weren't touched.

## Tests run (all local, emulators, synthetic data)

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | clean |
| Lint | clean |
| Production build | OK; falcon files and the loading-screen wings are in `dist` |
| `npm test` (server, rules, units, fx, theme palettes) | exit 0 |
| Falcon checks (new, browser): hero loads and settles; name stays clear of the bird; wings drawn; no falcon on 6 board screens; tournaments mark; reduced motion (no entrance, no hover move); falcon images blocked (hero text and Sign in still shown, no broken-image box, no page errors); no sideways scroll on mobile; loading-screen wings | 17 passed, 0 failed |
| Home suite | 168 passed, 1 failed (see below) |
| 3D board suite | 35 passed, 0 failed |
| Dialogs | 24 passed, 0 failed |
| System states | 116 passed, 0 failed |
| Profile banner | 26 passed, 0 failed |
| Backup restore drill (emulator) | 7 passed, including a new large-document test |

### Failures that already existed before this work

Both were run against the code from before this work (commit `d8ec2ab`, built separately) and fail there in the same way:

- Home "match" suite: "the move that arrived meanwhile is on the board". Before this work: 22 passed, 2 failed. With the falcon changes: 23 passed, 1 failed.
- Themes suite: stops waiting for an "Apply" button that the theme picker no longer has. The test is out of date.

Console errors seen in local runs come from the dev setup (Vercel analytics script, emulator hosts blocked by the page's security policy). There were fewer errors after the change than before: 10 vs 18 on desktop.

## Screenshots

`home-desktop-before-after.jpg`, `home-mobile-before-after.jpg`, `tournaments-before-after.jpg` in this folder.

## Not done / open

- Slow-network behaviour was reasoned, not measured. The hero is 10–44 KB and loads with high priority. If it is slow or fails, the hero is plain obsidian with readable text.
- Featured challenges, notifications and the profile dashboard didn't get falcon art. There are no promo notices yet, and the profile has its own player banners. The brief says not to force the falcon everywhere.
- Kurdish heritage: kept as it is (flag, kilim pattern, mountains). No new patterns added.

## Backup fix

The first real backup run on GitHub exported Firestore correctly, which means the 3 secrets work. Its restore drill then failed: `gRPC message exceeds maximum size 4194304: 26456358`. The restore wrote 400 documents per batch, and with large documents one batch came to 26 MB. It now closes a batch before about 3 MB.

The local emulator doesn't enforce that limit, so the old code also passes locally. The exact failure wasn't reproduced here; a run of the older emulator version that GitHub uses timed out in this environment. The fix will be proven by the next GitHub backup run.
