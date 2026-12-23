import { Notice } from '../design/states';
import { DESTINATIONS, pathFor, type PageId } from '../router';
import { Link } from '../shell/Link';

/** A page that is not built yet says so, and leads to where the job can be done today. */
export function Placeholder({ page }: { page: PageId | null }) {
  const d = DESTINATIONS.find(x => x.id === page);
  if (!d) {
    return (
      <Notice title="There is nothing at this address">
        <p><Link href={pathFor('command')} className="inline-flex min-h-11 items-center font-semibold text-accent-text">Go to Command</Link></p>
      </Notice>
    );
  }
  return (
    <Notice title="Not built yet in 2.0">
      <p>This page is still being built. The current Cheskys has it now.</p>
      <p><a href={d.current} className="inline-flex min-h-11 items-center font-semibold text-accent-text">Open it in the current app</a></p>
    </Notice>
  );
}
