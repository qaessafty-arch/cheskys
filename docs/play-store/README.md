# CHESKYS on Google Play

The Play app is a Trusted Web Activity: a small Android app that opens
https://www.cheskys.online full screen. Site updates reach the app straight away.

## Ready on the site
- `manifest.webmanifest`: id, start URL, normal and maskable icons.
- `sw.js`: shows `offline.html` when there is no internet. It caches nothing else.
- `/.well-known/assetlinks.json`: built from `server/android/assetLinks.ts`.
  It returns `[]` until the certificate fingerprints are added.
- Package name: `online.cheskys.app`. This is permanent once uploaded.

## Steps
1. Create a Google Play developer account (one-time $25 fee, paid by the owner).
2. Go to pwabuilder.com, enter `https://www.cheskys.online`, choose Package for stores,
   then Android.
   - Package ID: `online.cheskys.app`
   - App name: Cheskys
   - Signing key: let PWABuilder create a new one.
   - Download the zip. Keep the signing key file and passwords somewhere safe.
     They are needed for every update.
3. In Play Console, create the app and upload the `.aab` file from the zip to a closed test.
4. In Play Console, go to Test and release, then App integrity, and copy the SHA-256 of the
   **App signing key certificate**.
5. Add that fingerprint (and the one in the zip's `assetlinks.json`) to
   `ANDROID_CERT_SHA256` in `server/android/assetLinks.ts`, then deploy.
   Without this, the app shows a browser address bar.
6. Fill in the store listing and policies:
   - Privacy policy: https://www.cheskys.online/privacy/
   - Account deletion: in-app (Profile, then Delete account), plus the web page
     https://www.cheskys.online/delete-account/ (Play asks for a web link that works without the app).
   - Target audience: 13+.
   - Contains ads: no.
   - In-app purchases: none for now (paid KÛRO is off).
   - Data safety: say what the app collects.
7. Graphics: `icon-512.png` and `feature-graphic-1024x500.png` are in this folder
   (not in git, because PNGs are ignored here). Phone screenshots: at least 2.
8. New personal accounts must run a closed test with testers for a set period
   before production. Play Console shows the current rule.
