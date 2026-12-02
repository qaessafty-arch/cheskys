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

- Never recolour, crop or simplify the flag, and never replace it with a generic sun.
- On the artwork the flag is cloth: it keeps its folds and light, but the stripes, the sun's 21 rays, its gold colour and its place inside the white stripe are exact.
- Themes do not restyle it (`data-ds-keep`).

## Logo and banner

They are made from the Cheskys concept artwork (`scripts/brand/source/cheskys-concept.jpeg`): the crowned silver knight before the waving flag, with the violet ribbon. `scripts/brand/photo_brand.py` (`npm run brand:photo`):

1. cuts the logo tile and the banner out of the concept image;
2. upscales both 4x with Real-ESRGAN, which removes the blur and JPEG blocks;
3. corrects every flag. The drawn suns had the wrong number of rays and spilled out of the white stripe, so each is replaced by the official sun (21 rays, `#FFD700`, inside the white stripe), drawn under the original light. The small flags on the pedestal become the exact flag in perspective;
4. replaces the banner's garbled floor reflection with a true mirror image of the pedestal flag;
5. exports the web sizes and records where each sun is (`scripts/brand/photo-flags.json`).

It needs `pip install spandrel opencv-python-headless scipy pillow` (spandrel installs PyTorch) and downloads the model weights once. A full run takes about 8 minutes on 4 CPU cores.

`src/brand/brand.test.ts` (part of `npm test`) reads the exported PNGs and checks at each recorded sun:

- a golden centre;
- exactly 21 rays (logo and banner);
- nothing golden beyond the ray tips;
- red above, green below.

It also checks the vector flag file and the 16 px mark (stripes, 2:3, colours, 21 rays). On the original, uncorrected artwork the check fails: its sun is orange and its rays leave the white stripe.

## Files (`public/brand`)

| File | Use |
|---|---|
| `logo-128.webp`, `logo-256.webp`, `logo-512.webp` | The logo in the app (header, loading screen, victory, tournaments, command center) |
| `logo-512.png`, `icon-192.png`, `apple-touch-icon.png` | App and home-screen icons (`public/manifest.webmanifest`) |
| `favicon-48.png`, `favicon-32.png` | Browser tab (the logo) |
| `favicon-16.png`, `favicon.svg` | Browser tab at 16 px, where the full logo is too detailed: knight and flag mark |
| `banner-1200.webp`, `banner-2400.webp` | The banner in the app (sign-in) |
| `banner-1500x500.png` | Social header (X/Twitter size) |
| `og-1200x630.jpg` | Link previews (Open Graph / Twitter card) |
| `flag-kurdistan.svg` | The flag on its own |

`npm run brand:build` regenerates the vector files (`favicon.svg`, `favicon-16.png`, `flag-kurdistan.svg`).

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
