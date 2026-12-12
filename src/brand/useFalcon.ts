import { useEffect, useState } from 'react';

/**
 * True while the Falcon theme is applied (html[data-brand="falcon"], set in themePresets.ts).
 * The falcon photography is part of that theme only: every other theme keeps its own look.
 */
export function useFalcon(): boolean {
  const read = () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-brand') === 'falcon';
  const [on, setOn] = useState(read);
  useEffect(() => {
    const root = document.documentElement;
    const obs = new MutationObserver(() => setOn(read()));
    obs.observe(root, { attributes: true, attributeFilter: ['data-brand'] });
    setOn(read());
    return () => obs.disconnect();
  }, []);
  return on;
}
