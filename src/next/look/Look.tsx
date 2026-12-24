import { WorldPicker } from './WorldPicker';

/** On Identity, for everyone: how the whole app looks on this device. */
export default function Look() {
  return (
    <section aria-label="Look" className="mx-auto mt-8 max-w-7xl">
      <h2 className="display text-2xl">Look</h2>
      <p className="mb-4 mt-1 text-sm text-text-secondary">A world changes the board, the pieces, the sounds and the colours of the app, on this device.</p>
      <div className="slab p-5 lg:p-7"><WorldPicker wide /></div>
    </section>
  );
}
