import { useLayoutEffect, useRef } from 'react';

/** Turning the board moves its squares in the page, which drops the focus. Someone playing with the keyboard gets it back. */
export function useKeptFocus(isFlipped: boolean, focusCursor: () => void) {
  const byKeyboard = useRef(false);
  useLayoutEffect(() => {
    if (byKeyboard.current && (!document.activeElement || document.activeElement === document.body)) focusCursor();
    // Only a turn of the board moves the squares.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlipped]);
  return byKeyboard;
}
