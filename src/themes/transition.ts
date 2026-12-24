import { flushSync } from 'react-dom';

/**
 * Changes the look in one soft cross-fade of the whole page, so colours, board and pieces turn
 * together instead of one after another. Without browser support, or with reduced motion, the
 * change is immediate.
 */
export function withLookFade(change: () => void): void {
  const doc = document as Document & { startViewTransition?: (run: () => void) => { finished: Promise<void>; ready: Promise<void> } };
  if (!doc.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  const root = document.documentElement;
  root.setAttribute('data-look-fade', '');
  const turn = doc.startViewTransition(() => flushSync(change));
  turn.ready.catch(() => { /* skipped: the change itself has still been made */ });
  void turn.finished.catch(() => {}).then(() => root.removeAttribute('data-look-fade'));
}
