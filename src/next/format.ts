import type { TimeControl } from '../types/chess';

/** "5 + 3", "10 min", "No limit". */
export const timeName = (tc: Pick<TimeControl, 'initialSeconds' | 'incrementSeconds'> | undefined): string =>
  !tc?.initialSeconds ? 'No limit' : tc.incrementSeconds ? `${tc.initialSeconds / 60} + ${tc.incrementSeconds}` : `${tc.initialSeconds / 60} min`;
