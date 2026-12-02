# Cheskys brand: OBSIDIAN BLUE

**Intelligent. Powerful. Competitive. Precise.** The symbol is the crowned knight; the philosophy is *More than a game*.

Obsidian Blue is the Cheskys identity: deep volcanic obsidian, electric blue energy, chrome silver, crystalline light and the flag of Kurdistan. The artwork it comes from is `scripts/brand/source/cheskys-obsidian-blue.jpg`.

## Colour system

| Role | Colour |
|---|---|
| Obsidian Black (page) | `#05070D` |
| Deep Obsidian (panels) | `#090E19` |
| Midnight Blue (cards) | `#0B1426` |
| Elevated Surface | `#101B30` |
| Electric Blue | `#087CFF` |
| Neon Cyan | `#00C8FF` |
| Ice Blue | `#72D5FF` |
| Royal Blue | `#174BFF` |
| Chrome Silver | `#DDE5F0` |
| Muted Silver | `#8796AA` |
| Dark Steel | `#26354A` |
| Pure White | `#F5F8FF` |
| Success / Warning / Danger | `#22C98B` / `#FFB547` / `#FF4D65` |

Readability comes first (WCAG 2.2 AA everywhere). Where an official colour is too dark to read as text on obsidian, the interface uses the nearest readable step of the same hue:

- **Electric Blue**: as text and on controls it is `#4A9FFF`. `#087CFF` stays for light and glow.
- **Muted Silver**: body text uses `#B8C3D2`.
- **White-label buttons**: in the developer console they use Royal Blue, which gives 6:1 contrast.

Purple and violet are no longer brand colours. In Obsidian Blue (and its light mode, Daylight) the purple and indigo colour classes resolve to Ice Blue and Electric Blue.

## How it is built

- **The theme** (`src/utils/themePresets.ts`, `obsidian-blue`):
  - It is the default. Browsers still on the previous default (Midnight) move to it once; a theme a player picked is kept.
  - Its colours reach every component through the design tokens (`--ds-*`, `src/utils/themeTokens.ts`), which check contrast. `categoryColors` maps the colour classes onto the brand's blues and functional colours.
- **The materials** (`src/styles/brand.css`, active while `html[data-brand="obsidian-blue"]`):
  - an obsidian page lit by a cold blue light from above, over a faint precision grid
  - obsidian cards with a chrome sheen and ice-blue hairlines
  - a chrome-to-blue hairline under the header
  - machined primary buttons
  - a cyan focus ring
  - a chrome frame around the board
- **Typography:**
  - Space Grotesk for titles and the CHESKYS wordmark (chrome lettering, like the logo).
  - Inter for the interface.
  - Tabular figures for clocks, ratings and statistics.
- **The board** (`obsidian-blue`): Chrome Silver and steel-blue squares.
  - Selected square: Electric Blue with a Neon Cyan edge.
  - Last move: Neon Cyan.
  - Check: Danger red.
  - Legal-move dots: dark ink.
- **The pieces** (`obsidian`): the classic silhouettes, so they stay recognisable at every board size. White is polished chrome; black is obsidian edged in Ice Blue. They are the defaults, and saved settings still on the old defaults move to them once.
- **Motion** (CSS only, no extra libraries):
  - blue energy circling the crowned knight on the loading screen and the victory screen
  - a short glint when hovering a piece

  Everything stays still for people who ask for reduced motion; nothing animates during play beyond the board's own moves.

## The flag of Kurdistan

One definition, `src/brand/kurdistanFlag.ts`, draws the flag in the app:

- 2:3 proportions
- three equal stripes: red `#ED1C24`, white `#FFFFFF`, green `#00A651`
- a golden `#FFD700` sun with 21 rays, centred on the white stripe and kept inside it

Never recolour, crop or simplify it; themes never restyle it (`data-ds-keep`). It appears where it means something:

- the brand artwork (logo, banner, share image)
- the About page ("Kurdistan plays stronger")
- the tournament arena
- the profile of a player from Kurdistan
- the shared game card

## Images (`public/brand`)

`scripts/brand/photo_brand.py` (`npm run brand:photo`) builds them from the artwork:

1. upscales it 4x with Real-ESRGAN;
2. corrects both flags:
   - **waving flag:** the drawn sun's rays spilled out of the white stripe. It now has the official 21-ray sun inside the stripe, under the cloth's own light. Its stripes are traced fold by fold where old rays are filled.
   - **pedestal flag:** replaced by the exact flag in perspective.
3. cuts the family out of it and records where each sun is (`scripts/brand/photo-flags.json`).

It needs `pip install spandrel opencv-python-headless scipy pillow` (spandrel installs PyTorch) and downloads the model weights once. A run takes about a minute after the first upscale.

| File | Use |
|---|---|
| `logo-128/256/512.webp`, `logo-512.png` | Main logo: the crowned knight before the flag on an obsidian tile (loading, victory, sign-in) |
| `icon-192.png`, `apple-touch-icon.png` | App icons (`public/manifest.webmanifest`) |
| `emblem-128/256.webp`, `emblem-512.png` | Compact emblem: the crowned C with the knight (header, side menu, console) |
| `favicon-16/32/48.png` | Browser tab: the emblem on an obsidian tile |
| `banner-1200/2400.webp` | Banner (16:9): sign-in, About, tournament arena |
| `banner-1500x500.png` | Social header |
| `og-1200x630.jpg` | Link previews |
| `favicon.svg`, `flag-kurdistan.svg` | Vector knight-and-flag mark, and the flag (`npm run brand:build`) |

`src/brand/brand.test.ts` (part of `npm test`) reads the logo, icon and banner PNGs and checks each sun:

- golden centre
- 21 rays
- nothing golden outside the white stripe
- red above, green below

It also checks the vector files' flags (stripes, 2:3, colours, 21 rays).

React helpers live in `src/brand/Brand.tsx`:

- `BrandLogo`, `BrandEmblem`, `BrandBanner`, `Wordmark`, `brandUrl`
- `KurdishFlag` (`src/components/KurdishFlag.tsx`)
