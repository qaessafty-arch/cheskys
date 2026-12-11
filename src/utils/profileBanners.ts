/**
 * Profile banners: presets only, all drawn from images and patterns the app already
 * ships, so there is nothing to upload or store. The id is saved on the profile as
 * `bannerId`; firestore.rules accepts exactly these ids (isValidUserProfile).
 */
export const PROFILE_BANNERS = [
  { id: 'default', label: 'Board pattern' },
  { id: 'summit', label: 'Summit' },
  { id: 'board', label: 'Board' },
  { id: 'night', label: 'Night' },
  { id: 'kurdistan', label: 'Kurdistan' },
] as const;

export type ProfileBannerId = typeof PROFILE_BANNERS[number]['id'];

export const DEFAULT_BANNER: ProfileBannerId = 'default';

export const isProfileBannerId = (v: unknown): v is ProfileBannerId =>
  typeof v === 'string' && PROFILE_BANNERS.some(b => b.id === v);

/** A stored value the app does not know (or none) shows the default pattern. */
export const bannerOf = (v: unknown): ProfileBannerId => (isProfileBannerId(v) ? v : DEFAULT_BANNER);
