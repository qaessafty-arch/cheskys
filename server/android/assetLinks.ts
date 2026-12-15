// Digital Asset Links for the Google Play app (a Trusted Web Activity).
// Android reads https://www.cheskys.online/.well-known/assetlinks.json to confirm the
// app and the site belong together; then the app opens full screen, without a URL bar.
// Certificate fingerprints are public (anyone can read them from the installed app),
// so they live here in the code. Add the Play "app signing key" SHA-256 from Play
// Console, and the upload key's if you install test builds signed with it.

export const ANDROID_PACKAGE = 'online.cheskys.app';

export const ANDROID_CERT_SHA256: string[] = [
  // e.g. 'AB:CD:...:EF' (32 pairs). Empty until the Play app exists.
];

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function assetLinks(fingerprints: string[] = ANDROID_CERT_SHA256, pkg = ANDROID_PACKAGE) {
  const valid = fingerprints.map((f) => f.trim().toUpperCase()).filter((f) => FINGERPRINT.test(f));
  if (valid.length === 0) return [];
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: valid },
  }];
}
