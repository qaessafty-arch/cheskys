# Falcon identity: Phase 1 audit and integration map

Date: 12 December 2026. Read-only audit. No app code changed.

## 1. What the project already has

| Area | What exists | Files |
|---|---|---|
| Framework | React 19 + Vite 6 single-page app, Tailwind, Express server | `src/main.tsx`, `src/App.tsx`, `server.ts` |
| Routing | One `activeMode` state in App, each screen has its own URL | `src/system/screenRoutes.ts` |
| Animation | `motion` (Framer Motion v12) already installed. `MotionConfig reducedMotion="user"` wraps the app. 22 places respect `prefers-reduced-motion` in CSS | `src/main.tsx:114`, `src/fx/*` |
| 3D | `three` for the 3D board | `src/components/SpatialBoard.tsx` |
| Boot screen | Logo with an orbit ring, before the JS bundle loads. Ring stops with reduced motion | `index.html:42-60` |
| Loading | Skeleton screens per screen type (dashboard, profile, tournament, match...) | `src/system/Skeleton.tsx`, `App.tsx:68` |
| Landing | Signed-in and signed-out players both land on **Home** (`HomeDashboard`): hero with mountain + chess-king photos, Play Now banner, 6 photo tiles, Daily Puzzle / Recent Games / Stats panels. `LandingPage.tsx` exists but nothing imports it (old, unused) | `src/components/home/HomeDashboard.tsx`, `src/styles/home.css` |
| Blue-obsidian look | Home colours: `#050b14` base, `#2789e8` blue, `#36a4ff` electric. Scenery backdrop: obsidian base, kilim diamond pattern, Zagros ridge lines, slight pointer parallax (off on touch and reduced motion) | `src/styles/home.css:3-15`, `src/brand/Scenery.tsx`, `src/styles/brand.css` |
| Kurdish branding | Logo and banner with the Kurdistan flag, flag SVG, Kurdish board and pieces, Kurdistan profile banner, kilim pattern, mountain scenery | `public/brand/*`, `public/kurdish/*`, `src/brand/Brand.tsx`, `src/brand/kurdistanFlag.ts`, `src/components/KurdishFlag.tsx` |
| Photo rules | Every home photo is Unsplash-licensed and listed with its source. Colour grading is done in CSS, not baked in | `public/home/CREDITS.md` |
| Tournaments | A tab of the multiplayer lobby (`initialTab='tournaments'`) | `src/components/MultiplayerLobbyView.tsx` |
| Empty states | Text only, for example "No games yet" | `HomeDashboard.tsx:198` |
| Announcements | System banners (maintenance, degraded mode) | `src/system/SystemBanners.tsx` |

## 2. Screens where the falcon belongs

| Brief item | Where it goes in Cheskys | Change type |
|---|---|---|
| A. Landing | Home hero: falcon photo replaces the mountain + king pair. Greeting, rating and sign-in stay as they are | Improve existing |
| B. Featured challenges | The Play Now banner and the Daily Puzzle panel | Improve existing |
| C. Tournaments | Header artwork on the Tournaments tab, plus the tournament tile on Home | Improve existing |
| D. Loading | Boot screen: a still falcon wing mark behind the logo, fading in. Never waits longer than the app | Improve existing |
| E. Empty states | "No games yet" and similar: a small feather or silhouette image | Improve existing |
| F. Announcements | System banners stay plain (they are warnings). Only promotional notices get artwork; none exist yet | Later |
| G. Dashboard | Profile page: a faint feather texture in the header only | Light touch |

## 3. Protected zone: no falcon here

Any screen with a live board: `ai`, `pass_and_play`, `online_match`, `analysis`, `puzzle`, `daily_puzzle` while solving, `puzzle_practice`, the 2D and 3D boards, clocks, move lists and game controls. The `Scenery` backdrop already uses an allow-list (`SCENERY_MODES`, `App.tsx:93`). The falcon will use the same kind of list, so it can't appear on a board screen by accident.

## 4. Not touched

Database, authentication, chess engine, rules, matchmaking, rooms, game state, server, Kurdistan flag, logo, banner.

## 5. The supplied images

| File | Size | Assessment |
|---|---|---|
| Feather close-up (black) | 1024×1536 | Usable for texture. Source unknown |
| Kite silhouette on grey sky | 1024×1365 | Usable for silhouette. Source unknown |
| Peregrine on white | 1000×1434 | Good subject. Source unknown |
| Wing feathers on black | 640×800 | Too small for anything but a thumbnail |
| Falcon in orange clouds | 1024×1024 | Looks AI-generated. Brief asks for authentic photography |
| Peregrine, wings spread, B&W | 980×613 | Too small for a hero |
| Peregrine flying at camera, dark | 857×1200 | Strongest image, but small |
| Hawk looking down, B&W | 1147×860 | Source unknown |
| Red-tailed hawk in flight, B&W | 1024×1280 | Source unknown |
| 6 phone screenshots of ChatGPT | 1080×2340 | Interface screenshots. Photos inside carry other people's credits (`andrewwegst`, `saturdayeveningpost`). Not usable |

None of the photos has camera data. They look like web downloads, and all are 1147 px wide or less. A desktop hero needs about 1600–2400 px. The brief says not to upscale small images.

**Blocker:** we can't publish photos without the right to use them. The project's own rule (`public/home/CREDITS.md`) is to use only licensed photos with a recorded source.

## 6. Proposed path

1. Get falcon photos we are allowed to use: either the owner's own photos, or free-licence Unsplash photos at full resolution (the same rule as the current Home photos). Record each one in `CREDITS.md`.
2. Phase 2: crop and grade them (B&W, obsidian, restrained blue) into WebP sizes for desktop and mobile, each with its own focal point.
3. Phase 3: new Home hero.
4. Phases 4–6: the other screens, motion (fade, reveal, gentle parallax with `motion`, which is already installed; no fake wing flapping), tests, screenshots, report. No production deploy without approval.
