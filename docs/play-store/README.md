# CHESKYS on Google Play

The Play app is a Trusted Web Activity: a small Android app that opens
https://www.cheskys.online full screen. Site updates reach the app straight away.
Package name: `online.cheskys.app`. It is permanent once uploaded.

## What exists
- `android/twa-manifest.json`: the settings the app is generated from (Bubblewrap core).
- Version 1.0.0 (code 1), target API 36, no special permissions, signed with the upload key.
- The upload key and its password are with the owner, never in git. If they are lost,
  Play Console can reset the upload key.
- `manifest.webmanifest`, `sw.js` and `offline.html` on the site.
- `/.well-known/assetlinks.json`, built from `server/android/assetLinks.ts`.

## Steps for the owner
1. Open a Google Play developer account (one-time $25) and finish the identity check.
2. Create the app: name Cheskys, type Game, free, English.
3. Test and release, Closed testing: upload `cheskys-1.0.0.aab`. Accept Play App Signing.
4. App integrity: copy the SHA-256 of the **App signing key certificate**. Add it to
   `ANDROID_CERT_SHA256` and deploy. Until then the Play copy shows an address bar.
5. Fill in the store listing and the forms below.
6. New personal accounts: at least 12 testers must stay in the closed test for 14 days in a
   row before asking for production. Invite 15 or more, in case some leave.
   https://support.google.com/googleplay/android-developer/answer/14151465
7. Apply for production. Google usually answers within a week.

## Store listing
- **App name:** Cheskys
- **Short description:** Play chess online, solve puzzles and learn, level by level.
- **Full description:**

  > Cheskys is a chess app for people who like a good game.
  >
  > Play people online. Pick a time, press Find Match, and play. Want to play a friend? Make a
  > private room and send the code. No account is needed to start.
  >
  > Play the computer. Choose an opponent at your level, ask for a hint, or take a move back.
  >
  > Solve puzzles. There is a new puzzle every day, a library to practise with, and a
  > three-minute puzzle race.
  >
  > Learn step by step. The Academy has eleven levels, from the names of the squares to
  > master combinations. Watch, practise on the board, then take the quiz.
  >
  > Make it yours. Choose from many themes, boards and piece sets, in 2D or 3D.
  >
  > Cheskys speaks English, Kurdish (Sorani and Kurmanji) and Arabic. It needs an internet
  > connection. There are no ads.

- **Category:** Board. **Website:** https://www.cheskys.online
- **Privacy policy:** https://www.cheskys.online/privacy/

## Forms
- **App access:** everything can be used as a guest. Friends, voice messages and earning KÛRO need an account.
- **Ads:** no.
- **Target audience:** 13 and over.
- **Content rating:** board game. Players can talk to each other: yes. Shares location: no.
  Digital purchases: no, while paid KÛRO is off.
- **Account deletion:** https://www.cheskys.online/delete-account/

### Data safety
Based on the privacy policy. Check it again whenever that page changes.
- Encrypted in transit: yes. People can ask for deletion: yes.
- Collected, linked to the account:
  - Name, email address, phone number, user IDs, country (account and app functionality)
  - Photos: only a profile picture someone uploads (optional)
  - Messages: match chat and direct messages. Voice recordings: voice messages (optional)
  - App activity: games, puzzles, lessons, feedback
  - Security logs and errors, with IP address (security)
- Shared: user IDs (a random player ID goes to DiceBear to draw default pictures). Hosting providers are not sharing.
- Not collected: location, contacts, files, health data, advertising ID.

## Before turning on paid KÛRO
Google Play has its own billing rules for digital goods. Stripe checkout must stay off inside
the Android app until that is settled, or the app can be removed.
