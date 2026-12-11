/**
 * Brings `el` into view inside its nearest scrollable box only. Element.scrollIntoView also
 * scrolls every scrollable ancestor, the page included, so a chat that shows its newest
 * message would drag the whole screen down to it (during a game, away from the board).
 */
export function scrollToEndWithin(el: HTMLElement | null, behavior: ScrollBehavior = 'smooth'): void {
  if (!el) return;
  let box: HTMLElement | null = el.parentElement;
  while (box && box !== document.body) {
    const { overflowY } = getComputedStyle(box);
    if ((overflowY === 'auto' || overflowY === 'scroll') && box.scrollHeight > box.clientHeight) break;
    box = box.parentElement;
  }
  if (!box || box === document.body) return; // nothing scrolls but the page: leave the page alone
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo({ top: box.scrollHeight, behavior: reduce ? 'auto' : behavior });
}
