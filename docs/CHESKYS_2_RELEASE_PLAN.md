# Cheskys 2.0: release plan

2.0 is part of every build, at `/next/`. `VITE_NEXT=0` leaves it out. **Each step below needs the owner's approval.** Step 1 was approved on 2026-12-24.

## Step 1: open 2.0 at `/next/`, unlinked

1. Merge the change that makes `VITE_NEXT` on by default; Render and Vercel deploy it. No database, rule or server setting changes.
2. The page asks search engines not to list it, and nothing in the current app links to it. Anyone with the address can open it.
3. Both apps use the same accounts, ratings, games and chat. A player on one can play a player on the other.

**Undo:** set `VITE_NEXT=0` for the build and deploy. If people have already opened 2.0, first deploy once with only `VITE_NEXT_SW=off`: it takes the offline copy off each device the next time 2.0 is opened there.

## Step 2: check on real devices

Nothing here has been tested on real hardware. On at least one iPhone (Safari) and one Android phone (Chrome):

- [ ] Sign in with Google, Apple, phone and email; sign out; play as a guest
- [ ] Find a match, play a full game, resign, draw, rematch; lock the phone for 20 seconds mid-game and come back
- [ ] Private room by code, from the current app to 2.0 and back
- [ ] A tournament game, and its result in the bracket
- [ ] Install, open from the home screen, open in flight mode, take an update
- [ ] The notch, the home bar and turning the phone sideways
- [ ] VoiceOver or TalkBack: open a lesson and make a move
- [ ] Watch the server's memory and error log for a day

## Step 3: 2.0 becomes the main site

Not possible yet. What 2.0 lacks compared with the current app must be built, or accepted as missing:

| Missing | Note |
|---|---|
| Kurdish and Arabic | 2.0 is in English only. Needs a fluent reader. **I advise against switching without it.** |
| Shop, wallet, themes, avatars and frames | Players paid for these. They keep them, but can't see or use them in 2.0. |
| Friends, direct messages, notifications, public profiles, email and Apple sign-up | Reached in the current app |
| Bots and the coach | |
| 3D board, stickers and reactions in games | |
| Past daily puzzles; respect for the daily puzzle | The current reward is written by the browser, so 2.0 does not give it |

The switch itself is one change: serve 2.0 at `/` and the current app at another address, with redirects for shared links (`?room=`, profiles, tournaments) and for installed copies. Going back is the same change in reverse. It should be its own pull request.

## Before any of this

**The Render database must be upgraded before 8 January 2027**, after a backup.
