# Obsidian Cobalt

The default look of Cheskys. This page records what the audit found, the rules of the look, and
what changed where.

## 1. Audit

What was already good and stays: one token system (`--ds-*`, `src/utils/themeTokens.ts`) feeds every
screen, every theme is contrast-checked by tests, and games, rules, clocks, ratings, rooms and the
Academy are separate from the way they look. So this is a change of look and layout; no game logic,
route, database structure or server contract changed.

| Found | Cause | Answer |
|---|---|---|
| Buttons look washed out, all alike | The theme engine lightened every accent until it also read as text, which turned blue buttons pale with dark labels | A theme can now name its surfaces and its button colour (`UITheme.exact`). The fill stays a full blue under a white label; blue words use a separate lighter blue |
| Everything equally dark | Surfaces were worked out as small steps from one grey | Named steps: page, panel, plate, raised |
| Home has no character | Six equal photo tiles | One picture, one main action, then a ruled list, two features, real data |
| Many equal boxes in Play | Panels in panels, tab chips that looked like buttons | A title, text tabs, four times, one button |
| Academy looks like another site | Its own fixed palette | Same surfaces, gold kept for progress and the one action |
| Match controls cramped | Every tool shown at the same weight | Four main controls, the rest under More |

## 2. Rules

- **Blue fill**: the one main action on a screen. **Light blue**: where you are, and links.
- **Gold**: learning, mastery, prizes. **Green and red**: only good and bad.
- Depth comes from the surface steps. No glow, no blur, no see-through panels.
- Headlines over pictures use Marcellus; everything else is Inter. Clocks and ratings use even-width figures.
- Cards 12 to 14 px, controls 8 to 10 px. Touch targets at least 44 px.
- Motion: 150 ms for a press, 220 ms for a panel, 280 ms for a page. Off when the system asks for less motion.

| Role | Colour |
|---|---|
| Page, deep | `#080D17`, `#050A12` |
| Panel, plate, raised, elevated | `#0D1625`, `#111C2E`, `#17263B`, `#1D2D45` |
| Main action, pressed | `#2775D7`, `#1766C9` |
| Links and position | `#77AFFF` |
| Text, second, faint | `#EAF2FF`, `#A5B5CB`, `#8696AD` |
| Lines | `#1B2940`, `#23334A` |
| Good, warning, bad, learning | `#3CCF91`, `#F2B84B`, `#F06470`, `#D6AF61` |
| Board | `#DCE5EF`, `#52749A` |

Two colours moved from the brief so the words on them can be read (WCAG AA, 4.5:1): the main blue
from `#2878DB` to `#2775D7` (white on it was 4.38:1), and the faint text from `#71839B` to `#8696AD`
(it was 3.6:1 on raised panels).

## 3. Where it lives

- Colours: `src/utils/themePresets.ts` (`obsidian-cobalt`). Type, materials, motion: `src/styles/cobalt.css`.
- Board: `cobalt` in `src/components/ChessBoard.tsx`, `src/utils/boardPalette.ts`, `src/themes/chessLooks.ts`.
- Pictures: the owner's own art in its own colours (`public/home/scene-*`, `banner-kurdistan-*`, `public/brand/scenery/night-*`). Not tinted, not mirrored (`public/home/CREDITS.md`).
- Every earlier theme and board is still in Themes. Someone who picked a theme keeps it.
