# Midnight redesign

An Apple-inspired redesign of the existing app. Nothing was rebuilt from
scratch: the chess engine, rules, online play, accounts and data are the same
code as before. This page says what changed, how it works and what is not done.

## What changed

| Area | Change |
| --- | --- |
| Design system | Tokens for colour, type, spacing, radii, shadows and motion in `src/styles/apple.css`. **Midnight** (dark) is the default theme; **Daylight** is its light counterpart. The sun/moon button in the header switches between them. |
| Whole app | Every screen, dialog and menu is restyled through the theme engine: `applyThemeToDOM` sets `data-ui-style="apple"` and `data-color-mode` on `<html>`, and `apple-palette.css` remaps the app's hard-coded colours to system colours. Other themes are untouched. |
| Navigation | Home, Play, Puzzles, Analysis, Learn, Tournaments, Friends and Profile in the header on wide screens; a five-item tab bar on phones and tablets (`src/components/AppNav.tsx`). The side menu still holds everything. |
| Board | Peshmerga is the default board. Five new board themes: Classic Ivory, Midnight, Titanium, Natural Wood and Minimal Silver, with quiet selected, last-move and check highlights. The board is sized to the viewport so both players stay on screen. |
| Live game | Flat player rows with avatar, rating, captured pieces and clock; the side to move has an inverted clock, orange under 30 s, red under 10 s. Segmented Moves/Chat tabs; one filled button (New) and one red one (Resign). |
| Spatial Chess Mode | Optional 3D board on every board in the app: games against the bots, pass-and-play, online games, puzzles, analysis, lessons and the editor (`src/components/SpatialBoard.tsx`). One 2D / 3D switch above each board (`src/components/BoardViewToggle.tsx`); the choice applies everywhere: turned ceramic and graphite pieces, drag to rotate, tap to move, arced moves, set in a room you choose (`src/components/SpatialRoom.ts`, `src/components/room/`): library, grand hall (columns, arches, dome), mountain terrace or photo studio, each in a day or night light that follows the app's mode or is set by hand. The board shows your chosen board theme as a real object (wood, marble or stone squares in a frame); pieces are turned Staunton shapes. 2D stays the default. Without WebGL it falls back to 2D. |
| Game over | Victory / Defeat / Draw from the player's side, with rating change (only when one was recorded), moves and duration; confetti only for a win and never with reduced motion. |
| Reactions | Six reactions in online games (👏 Well played, 🔥 Brilliant, 😮 Wow, 🤝 Respect, 🤔 Thinking, 👑 Good game). They appear as chips in the sender's player row, never over the board. A 2.5 s cooldown and five per 30 s are enforced when sending and again when showing; only the two players' reactions are shown. |
| Accessibility | Focus rings, reduced-motion support throughout the style, ARIA roles on tabs, switches and dialogs, sentence-case labels. |

Real data only: profile ratings, peak, records, rating chart, badges and friends come from the player's own game log and friend list; the fake showcase games, sample spectators, seeded sample games and stock-photo avatars were removed (`src/utils/profileStats.ts`, `src/utils/avatar.ts`).

Text and colour pass: in Daylight, white text on solid blue, green and red
buttons stays white (the palette generator lists those fills); numbers use the
text face with even-width digits instead of a typewriter face; English and
numbers inside Kurdish or Arabic screens keep their own reading order
(`src/styles/rtl-script.css`); the signature is a small chip that expands on
hover; the header shows "Sign in" / "View profile" instead of a ping time; the
profile no longer offers to challenge or befriend yourself or shows an invented
bio, country or rank; puzzle difficulty badges are green, orange, red and
purple; the Play page, the move list, the board aids and the player names are
translated.

Also fixed along the way: the header's "Private Room" button opened the login
page; emotes in online games were shown twice; the signature badge read
backwards in right-to-left languages.

## Themes and readability

Every theme except the outlined Brutalist one is rendered through one pipeline,
so no theme can break the interface's readability.

- **Tokens.** `src/utils/themeTokens.ts` turns a theme's few colours (page,
  card, text, accent) into the full semantic token set (`--ds-*`, with
  `--color-*` aliases): surfaces, three text levels, accent as fill and as text,
  a label colour for every coloured fill, control outlines, focus ring, status
  colours, overlay and board highlights. Main text, muted text, accent text,
  button labels, control outlines and the focus ring each meet WCAG 2.2 AA
  (4.5:1, or 3:1 for outlines and the ring) on every surface they can sit on,
  including the faint tint of other colours. A colour that has to move moves
  the least along lightness, keeps its hue, and is reported.
- **One set of rules.** `scripts/generate-apple-palette.mjs` maps every colour
  utility in the code onto those tokens, so all 22 presets share the same
  styling. Labels on solid fills take that colour's label colour; tints are
  capped at 30%; opacity utilities no longer fade text.
- **Presets** are readable as written (nothing moves): `npm run test:themes`
  checks every preset and every board theme; `npx tsx scripts/theme-audit.ts`
  and `scripts/board-audit.ts` print the details. Fixed along the way: a
  duplicate `midnight` id, accents equal to their own page colour (One Piece,
  UKH), cyan on sky blue (BlueSky), faint secondary text, board coordinates at
  2-3:1, and near-identical squares (Midnight 1.07:1, Premium 1.22:1).
- **Custom themes** get their text from the page colour, so any page colour
  reads. The editor shows a live readability panel with the actual ratios,
  blocks saving when essential text cannot be read, offers "Use suggested
  colours" and "Restore accessible defaults", and says what colour the accent
  will be shown as. Nothing is changed silently. The previews in the picker and
  the editor are rendered with the same tokens the app applies.
- **Settings > Background** (colour, gradient, picture) works under every theme
  and keeps text readable: surfaces and text are re-derived from the chosen
  colour; gradients and pictures sit behind a scrim of the page colour.
- **Visual effects** (Settings > Themes): Subtle (default), Balanced,
  Expressive. One setting scales the page wash, blur behind overlays and bars,
  board watermarks and textures, and the theme's wallpaper. Text always sits on
  solid surfaces, so none of it affects contrast.
- **Accessibility layer** (`src/styles/a11y.css`): 44 px touch targets on phones,
  tablets and touch screens, a 3 px focus ring from the token, reduced motion
  in every theme (and for the animation library).

## Profile

The profile is a dashboard: header (identity, real connection status, rating,
peak, games, actions), then Overview, Games, Statistics, Achievements and
Friends. Every figure is computed from the player's own games on this device
(`src/utils/profileStats.ts`): record, by time control, by colour, openings,
recent form, 14-day activity, average length, accuracy of analysed games. With
no games a section says so instead of showing numbers. Earlier versions showed
fixed openings, accuracy and colour records to every account; those are gone.

## Regenerating the palette

The palette file is generated from the colour utilities used in `src/`. After
adding components with new colour classes:

```bash
npm run theme:apple       # src/styles/apple-palette.css
npm run theme:brutalist   # src/styles/brutalist-palette.css
```

Both generators share `scripts/palette-common.mjs`.

## Not done, or only partly

- **Translations need a native speaker's check.** Everything added in the
  redesign (navigation, board view, game controls and tabs, game-over screen,
  reactions, the 3D board hint) is in Sorani, Kurmanji and Arabic, and so are
  game result reasons ("White resigned", "Draw by stalemate"). Reasons are still
  stored in English and translated when shown (`src/utils/resultReasons.ts`), so
  older games and other players' clients keep working. Some older screens
  (rooms, tournaments, settings, profile details) are still English; they now
  read correctly inside right-to-left layouts.
- **Reactions were not tested end to end** with two live players; the limits
  are unit-tested (`src/utils/reactions.test.ts`). They travel through the
  existing online-match chat channel, so they need the Firestore rules deployed.
- **Spatial Chess Mode** hides the side evaluation bar and the square-control
  and weather overlays, which exist only on the 2D board.
- **Puzzles, analysis and tournaments** use the new style but kept their layouts.
- **Chess960** does not exist in this app, so there was nothing to preserve.
- Tournaments are a tab of the Play lobby; the Tournaments link opens that tab.
- **Profile statistics are kept on the device.** Games played on another device
  are not in this device's log. The rating shown is the account's single rating.
- **The theme tokens were verified in a browser** (text contrast of every
  visible text node, horizontal overflow, control names and sizes) for the main
  screens, the profile, the Settings tabs and the theme editor. The 3D scene
  keeps its own materials; themes do not recolour it.
