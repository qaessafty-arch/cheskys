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
- **Profiles, puzzles, analysis and tournaments** use the new style but kept
  their layouts. Peak rating, favourite openings and a performance chart were
  not added to the profile.
- **Chess960** does not exist in this app, so there was nothing to preserve.
- Tournaments are a tab of the Play lobby; the Tournaments link opens that tab.
