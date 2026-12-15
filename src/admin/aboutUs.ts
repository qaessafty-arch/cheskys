/**
 * The About Us page content (system_configs/aboutUs): load and save.
 *
 * Saving writes straight to Firestore and throws when it fails, so the editor can say what went
 * wrong. The shared safeSetDoc helper is not used here: it swallows errors (and skips writes for
 * the rest of the day after a quota error), which made a refused save look like a success.
 * Who may save, and the limits below, are enforced by firestore.rules (isValidAboutUs).
 */
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { fetchConfig } from '../system/configFeed';
import { db } from '../utils/firebase';
import { sanitizeChatText } from '../utils/security';
import { AboutUsConfig } from '../types/chess';

export const ABOUT_US_LIMITS = {
  appName: 60,
  tagline: 120,
  announcementBanner: 200,
  founderNote: 2000,
  visionParagraphs: 4000,
  credits: 1000,
  link: 300,
} as const;

export const SOCIAL_KEYS = ['discord', 'github', 'twitter', 'telegram', 'youtube'] as const;

const ref = () => doc(db, 'system_configs', 'aboutUs');

export async function loadAboutUs(): Promise<AboutUsConfig | null> {
  // From the game server when it can answer (no read of our own); otherwise from Firestore.
  const relayed = await fetchConfig('aboutUs');
  if (relayed !== undefined) return relayed as unknown as AboutUsConfig | null;
  const snap = await getDoc(ref());
  return snap.exists() ? (snap.data() as AboutUsConfig) : null;
}

/** Cleans the text (no markup) and trims each field to the length the rules accept. */
export function cleanAboutUs(c: AboutUsConfig): AboutUsConfig {
  const t = (s: unknown, max: number) => sanitizeChatText(String(s ?? '')).slice(0, max);
  const links: AboutUsConfig['socialLinks'] = {};
  for (const k of SOCIAL_KEYS) {
    const v = t(c.socialLinks?.[k], ABOUT_US_LIMITS.link).trim();
    if (v) links[k] = v;
  }
  return {
    appName: t(c.appName, ABOUT_US_LIMITS.appName),
    tagline: t(c.tagline, ABOUT_US_LIMITS.tagline),
    announcementBanner: t(c.announcementBanner, ABOUT_US_LIMITS.announcementBanner),
    founderNote: t(c.founderNote, ABOUT_US_LIMITS.founderNote),
    visionParagraphs: t(c.visionParagraphs, ABOUT_US_LIMITS.visionParagraphs),
    credits: t(c.credits, ABOUT_US_LIMITS.credits),
    socialLinks: links,
  };
}

/** Saves the page. Throws an Error with a message a person can act on. */
export async function saveAboutUs(c: AboutUsConfig, uid: string): Promise<AboutUsConfig> {
  const clean = cleanAboutUs(c);
  try {
    await setDoc(ref(), { ...clean, lastUpdated: new Date().toISOString(), updatedBy: uid });
  } catch (e: any) {
    const code = String(e?.code || '');
    if (code.includes('permission-denied')) {
      throw new Error('Your account is not allowed to change this page. Ask a developer to make you an admin (Developer console, Users).');
    }
    if (code.includes('unavailable') || code.includes('deadline')) {
      throw new Error('Could not reach the server. Check your connection and try again.');
    }
    if (code.includes('resource-exhausted')) {
      throw new Error('The database is over its daily limit. Try again later.');
    }
    throw new Error(`Could not save the page (${code || e?.message || 'unknown error'}).`);
  }
  return clean;
}
