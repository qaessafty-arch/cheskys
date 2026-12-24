/** The moves in two columns. `at` marks the one on show during a replay. */
export function MoveList({ moves, at }: { moves: string[]; at?: number }) {
  const mark = (i: number, san: string) => <span aria-current={at === i + 1 ? 'step' : undefined} className="rounded-md px-1 aria-[current]:bg-surface-raised aria-[current]:font-semibold aria-[current]:text-accent-text">{san}</span>;
  return (
    <section aria-label="Moves" className="slab p-4">
      <h2 className="display text-xl">Moves</h2>
      {moves.length === 0 ? <p className="mt-1 text-sm text-text-secondary">No moves yet.</p> : (
        <ol dir="ltr" tabIndex={0} aria-label="Move list" className="mt-2 grid max-h-48 grid-cols-[2.5rem_1fr_1fr] gap-y-1 overflow-y-auto text-sm tabular-nums">
          {moves.map((san, i) => <li key={i} className={i % 2 ? '' : 'col-span-2 grid grid-cols-[2.5rem_1fr]'}>{i % 2 ? mark(i, san) : <><span className="text-text-secondary">{i / 2 + 1}.</span><span>{mark(i, san)}</span></>}</li>)}
        </ol>
      )}
    </section>
  );
}
