import type { ReactNode } from 'react';

/** What there is to do, beside a lit board. */
export function Panel({ children }: { children: ReactNode }) {
  return (
    <section className="slab max-w-4xl overflow-hidden">
      <img src="/home/play-now-1200.webp" srcSet="/home/play-now-700.webp 700w, /home/play-now-1200.webp 1200w" sizes="(min-width: 1024px) 896px, 100vw" alt="" width="1200" height="337" className="block h-auto w-full" />
      <div className="flex flex-col gap-5 p-6 text-text-secondary lg:p-10">{children}</div>
    </section>
  );
}
