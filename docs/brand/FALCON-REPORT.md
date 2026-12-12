# Falcon identity: report

Date: 12 December 2026. Branch `claude/optimistic-allen-ufndaa`. **Not deployed.**

## What it is

The falcon is a **theme** called "Falcon". Players pick it in Themes, next to Midnight Industrial, Night Summit and the others. **The default look (Midnight Industrial) is exactly as it was before this work.** Nobody sees the falcon unless they choose it.

The choice is saved on the device (same as the other themes), and the header's light/dark button returns to Falcon after Daylight.

## What the Falcon theme changes

| Where | Default theme | Falcon theme |
|---|---|---|
| Colours | unchanged | Deep obsidian, graphite cards, one electric blue (#4EA8FF). Board squares from Obsidian Blue |
| Home hero | Chess king photo (unchanged) | Monochrome peregrine falcon on the right, fading into the text side, its gaze leading to the player's name. "The art of precision" in blue above the greeting. A thin blue light along the base. Own crop on mobile. Mirrored in right-to-left languages |
| Play Now | unchanged | Wing silhouette behind the arrow; glides 8 px on hover |
| Tournaments tile (Home) | Trophies photo (unchanged) | Monochrome soaring falcon |
| Tournaments empty state | Trophy icon (unchanged) | Wing mark, faint feather texture behind the card |
| Loading screen | unchanged | Faint blue wing silhouette behind the logo. Shown when Falcon was the saved theme |
| Background | Flag and Zagros night (unchanged) | Same flag and Zagros night |

Never changed in either theme: the logo, the Kurdistan flag, the Tournament Arena banner, the Kurdish board and pieces, game screens, the server, the database, game logic.

## How it works (for developers)

- `src/utils/themePresets.ts`: the `falcon` preset. It sets `html[data-brand="falcon"]`.
- `src/brand/useFalcon.ts`: a small hook that is true while that attribute is set, and updates when the theme changes.
- `HomeDashboard.tsx` and `MultiplayerLobbyView.tsx` show the falcon pieces only when the hook is true; otherwise they render the original markup.
- Falcon CSS in `src/styles/home.css` only targets `--falcon` modifier classes, so it can't affect the default look.
- Loading screen: `public/boot.js` reads the saved theme id before the app starts and sets `data-boot-brand="falcon"`; the wings are hidden otherwise.

## Assets

- Unsplash-licensed photos (free licence, not Unsplash+). Sources are in `public/brand/falcon/CREDITS.md`. 2400 px source files are in `design/falcon/source/`; `design/falcon/grade.py` rebuilds the web files.
- Graded to monochrome with cool obsidian shadows. Blue comes only from CSS. Nothing upscaled.
- Web files: hero 10 / 23 / 44 KB (480 / 800 / 1200 px, chosen by screen size), wing mark 3 and 9 KB, feather texture 26 KB, tournaments tile 6 and 16 KB. They load only when the Falcon theme is on.
- All falcon files are in `public/brand/falcon/`. The default Home photos in `public/home/` are the originals.

## Motion

- Hero: one 1.4 s fade-and-settle when Home opens, then still. No fake wing flapping; the photos are stills, as the brief requires.
- Play Now wings: 8 px glide on hover.
- Loading: 0.9 s fade-in. Never delays the app.
- With reduced motion turned on, nothing moves.
- Only opacity, scale and translate are animated. No new libraries.

## Game protection

The falcon only appears on Home, the Tournaments lobby and the loading screen. With the Falcon theme on, I checked in the browser that no falcon art exists on `/ai`, `/local`, `/puzzles`, `/practice`, `/analysis`, `/daily`.

## Tests run (all local, emulators, synthetic data)

| Check | Result |
|---|---|
| TypeScript, lint | clean |
| Production build | OK |
| `npm test` (server, rules, units, fx, theme palettes) | exit 0 |
| Theme checks (new, browser), default theme: no falcon brand, original king hero, original trophies tile, no blue line, no falcon art on Home, Trophy icon in the tournaments empty state, no wings on the loading screen | 7 passed |
| Theme checks, Falcon theme: theme applied, hero loads and settles, name clear of the bird, king replaced, blue line, soaring tile, wings drawn, no falcon on 6 game screens, tournaments wing mark, reduced motion (no entrance, no hover move), falcon images blocked (text and Sign in still shown, no page errors), no sideways scroll on mobile, loading-screen wings | 21 passed |
| Picking Falcon in the Themes window | switches at once and is saved |
| Home suite | 168 passed, 1 failed (the old failure below). A first run also failed "vs AI opens the New Game dialog" on timing; rechecked 3 times (dialog opens in about 0.5 s) and passed on the rerun |
| 3D board suite | 35 passed, 0 failed |
| Dialogs | 24 passed, 0 failed |
| System states | 116 passed, 0 failed |
| Profile banner | 26 passed, 0 failed |
| Backup restore drill (emulator) | 7 passed, including a new large-document test |

### Failures that already existed before this work

Both were run against the code from before this work (commit `d8ec2ab`) and fail there in the same way:

- Home "match" test: "the move that arrived meanwhile is on the board".
- Themes suite: stops waiting for an "Apply" button that the theme picker no longer has. The test is out of date.

## Screenshots

`home-desktop-default-vs-falcon.jpg` and `home-mobile-default-vs-falcon.jpg` in this folder: default theme on the left, Falcon on the right.

## Not done / open

- Slow-network behaviour was reasoned, not measured. If the hero photo is slow or fails, the hero is plain obsidian with readable text.
- The theme is free and available to everyone, like Night Summit. It is not sold in the Shop. That can be added later if you want.
- Featured challenges, notifications and the profile didn't get falcon art; the brief says not to force the falcon everywhere.

## Backup fix

The first real backup run on GitHub exported Firestore correctly, which means the 3 secrets work. Its restore drill then failed: `gRPC message exceeds maximum size 4194304: 26456358`. The restore wrote 400 documents per batch, and with large documents one batch came to 26 MB. It now closes a batch before about 3 MB.

The local emulator doesn't enforce that limit, so the old code also passes locally. The exact failure wasn't reproduced here; a run of the older emulator version that GitHub uses timed out in this environment. The fix will be proven by the next GitHub backup run.
