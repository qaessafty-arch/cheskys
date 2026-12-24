/**
 * Stands in for `re2js` in the website (see vite.config.ts). Firestore uses that library, a fifth
 * of its size, only to match patterns inside its Pipeline queries, which this app does not use.
 */
export const RE2JS = {
  compile(): never { throw new Error('Firestore pipeline patterns are left out of this build (vite.config.ts, re2js).'); },
};
