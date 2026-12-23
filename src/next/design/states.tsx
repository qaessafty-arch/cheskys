import type { ReactNode } from 'react';

/** One shape for "nothing here", "loading" and "that failed". */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="max-w-xl rounded-lg border border-border bg-surface p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <div className="mt-2 space-y-4 text-sm text-text-secondary">{children}</div>}
    </section>
  );
}
