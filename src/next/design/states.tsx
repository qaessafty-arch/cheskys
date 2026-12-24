import type { ReactNode } from 'react';

/** One shape for "nothing here", "loading" and "that failed". */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="slab max-w-2xl p-6 lg:p-8">
      <h2 className="display text-2xl">{title}</h2>
      {children && <div className="mt-3 space-y-4 text-base text-text-secondary">{children}</div>}
    </section>
  );
}
