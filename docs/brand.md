# Cheskys brand

**Cheskys**: a futuristic, competitive, royal chess platform, proudly carrying the flag of Kurdistan.

## The flag of Kurdistan (mandatory in the logo and the banner)

One definition, `src/brand/kurdistanFlag.ts`, draws the flag everywhere:

| Element | Specification |
|---|---|
| Proportions | 2 : 3 (height : width) |
| Stripes | three equal horizontal stripes: red, white, green (top to bottom) |
| Red | `#ED1C24` |
| White | `#FFFFFF` |
| Green | `#00A651` |
| Sun | golden `#FFD700`, **21 rays**, centred on the white stripe and kept inside it |

Rules:

- Never recolour, tint, blur, crop or simplify the flag, and never replace it with a generic sun.
- Lighting on top of the flag is limited to a very soft shading: rendered colours stay within 7/255 of the official values (measured).
- Themes do not restyle it (`data-ds-keep`).
- When space is tight, use the simplified mark (`favicon.svg`), whose flag is drawn larger. Do not crop the full banner.

`src/brand/brand.test.ts` (part of `npm test`) checks every published asset for:

- the three stripe colours in order;
- 2:3 proportions and equal stripes;
- a golden sun with 21 rays, centred and inside the white stripe;
- no filter or opacity on the flag.

It also confirms that the logo and the banner both contain the flag.

## Assets (`public/brand`)

| File | Use |
|---|---|
| `logo.svg`, `logo-512.png` | Official logo / app icon: crowned silver knight, violet energy ribbon, flag of Kurdistan |
| `favicon.svg` (also `public/favicon.svg`), `favicon-32.png`, `favicon-16.png` | Browser tab; any logo shown below 56 px |
| `apple-touch-icon.png`, `icon-192.png` | Home-screen icons (also in `public/manifest.webmanifest`) |
| `banner.svg`, `banner-1500x500.png` | Official banner / social header: the knight before the flag, wordmark, "Play · Challenge · Improve" |
| `og.svg`, `og-1200x630.png` | Link previews (Open Graph / Twitter) |
| `flag-kurdistan.svg` | The flag on its own |

All artwork is original vector art. The wordmark is Inter Display Black Italic (SIL Open Font License), converted to outlines so it looks identical everywhere.

To change the artwork, edit `scripts/brand/art.ts`, then run:

```
npx tsx scripts/brand/build-brand.ts   # writes the SVGs and renders the PNGs
npx tsx src/brand/brand.test.ts        # verifies the flag in every asset
```

`scripts/brand/outline_text.py` re-creates the wordmark outlines; it needs `fonttools` and Inter Display installed.

## In the app

| Place | What it shows |
|---|---|
| Browser tab, home screen, link previews | Favicon, app icons, share image (`index.html`, `manifest.webmanifest`) |
| Loading screen | Logo, wordmark, tagline (`index.html`) |
| Header | Logo mark and the "Cheskys" wordmark with the violet "ys" (`Header.tsx`) |
| Sign-in and registration | The banner and wordmark (`LoginPage.tsx`) |
| Profile | The real flag beside "Kurdistan" (`profile/ProfileHeader.tsx`) |
| Tournaments | Arena header with the full flag and the logo (`MultiplayerLobbyView.tsx`) |
| Victory | The logo on the win screen (`GameOverModal.tsx`) |
| Shared game card | "CHESKYS" with the flag, and the correct address `cheskys.vercel.app` (`utils/shareCard.ts`) |
| Developer command center | Logo in the sidebar |

React helpers: `BrandLogo`, `BrandBanner`, `Wordmark` and `brandUrl` in `src/brand/Brand.tsx`; `KurdishFlag` in `src/components/KurdishFlag.tsx`.

## Palette

| Token | Hex |
|---|---|
| Night | `#07040F` |
| Deep violet | `#120A24` / `#2B1258` |
| Electric violet | `#8B5CF6` (accent), `#A78BFA` (light), `#6D28D9` (on light backgrounds) |
| Silver | `#E9E9F2` to `#66647E` (gradients) |
