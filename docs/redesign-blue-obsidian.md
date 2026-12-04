# Blue Obsidian redesign

The plan and the record of the Cheskys redesign. Blue Obsidian is the default theme
(`obsidian-blue` in `src/utils/themePresets.ts`); other themes a player picks are untouched.

## Audit (before)

Screens checked in a browser at 1440×900, 834×1112 and 390×844: Home (game vs bot), Play
(online lobby), Puzzles, Analysis, Learn, Tournaments, Friends, Profile, modals, and the
system pages (/404, /500, maintenance, restricted).

What made it feel generic:

1. **Boxes inside boxes.** Every screen sits in `PanelContainer`, a blurred, bordered
   `rounded-3xl` box. Inside it, `glass-panel` cards hold more bordered cards (time controls,
   stat tiles, settings rows). Three levels of borders and rounded corners on one screen.
2. **One radius everywhere.** 84 `rounded-3xl`, 294 `rounded-2xl`, 479 `rounded-xl`. Large
   soft corners on everything read as a template, not as precise equipment.
3. **Glow as decoration.** Blue glows on primary buttons, board, panels and badges. When
   everything glows, nothing is emphasised.
4. **The same header on every screen.** An icon in a rounded tile, a title, a coloured pill.
5. **Board glare.** Light squares (#DDE5F0) are almost white on a near-black page; the board
   reads as a bright rectangle instead of the centrepiece of an obsidian table. A gloss
   gradient sits on every square. Coordinates are 11px bold and collide with pieces on phones.
6. **Emoji as interface icons.** Bot avatar (🛡️), toast icons (🔊 🏳️ ♟️), hint (💡).
7. **Typography.** Display and text faces are set, but labels, numbers and headings share
   weights and tracking, so hierarchy comes from colour and boxes rather than type.
8. **Floating credit chip** ("null-tech") sits over content on every screen.

Working well and kept: the token engine (`themeTokens.ts`, contrast-checked), the app shell
(header, phone tab bar), skeletons, system pages, reduced-motion support (`MotionConfig`),
piece movement animation, the 3D board.

## Direction

Polished obsidian table, machined steel, one electric-blue light source.

- **Surfaces:** two levels only. The page (obsidian) and the panel (midnight, a single chrome
  hairline on top). Anything inside a panel is an inset plate: darker, no shadow, hairline.
- **Radius scale:** 14px panels, 10px controls and plates, 6px chips, full for avatars and
  pills. Square corners on the board frame edge.
- **Light:** blue is reserved for the current action, focus, the selected square and the
  active clock. No ambient glows.
- **Type:** Space Grotesk for display and numbers (ratings, clocks, scores; tabular figures),
  Inter for text, uppercase micro-labels with wide tracking for section names.
- **Board:** muted silver and deep steel squares (lower glare, same legibility), no gloss,
  precise last-move tint, cyan selection ring, coordinates in small display type.
- **Motion:** short, physical, interruptible: modals rise 8px and fade, panels fade, pieces
  keep their spring. Nothing animates on the board except pieces. `prefers-reduced-motion`
  removes movement.

## Implementation

The app has 134 components written with inline utility classes. Rewriting each by hand would
risk the features this pass must keep, so the redesign works in two layers:

1. **System layer** (`src/styles/brand.css`, scoped to `html[data-brand='obsidian-blue']`):
   surfaces, nesting, radius scale, typography, buttons, inputs, tabs, modals, toasts,
   scrollbars, focus, motion. Every screen picks it up.
2. **Component changes** where CSS cannot do the job: `PanelContainer` (no outer box),
   the board palette and coordinates, clocks, player bars (icons instead of emoji), toasts,
   the credit chip.

Rules followed: no feature removed, no chess or multiplayer logic changed, no new dependency
(motion/react is already used for animation), token contrast checks still pass.

## Verification

Production build, type check, all test suites, palette check, and browser screenshots of
every main screen at three sizes plus the system pages, with a game played on the board.
