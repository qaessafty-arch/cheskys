const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60]];

/** "5 minutes ago" in the player's language (in English where the browser does not know it). */
export function timeAgo(when: string | number | Date, language = 'en', now = Date.now()): string {
  const seconds = (new Date(when).getTime() - now) / 1000;
  if (!Number.isFinite(seconds)) return '';
  const known = Intl.RelativeTimeFormat.supportedLocalesOf(language).length ? language : 'en';
  const format = new Intl.RelativeTimeFormat(known, { numeric: 'auto' });
  const [unit, size] = STEPS.find(([, s]) => Math.abs(seconds) >= s) ?? ['second', 1];
  return format.format(unit === 'second' ? 0 : Math.trunc(seconds / size), unit);
}
