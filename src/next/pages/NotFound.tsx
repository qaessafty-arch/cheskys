import { Notice } from '../design/states';
import { pathFor } from '../router';
import { Link } from '../shell/Link';

export function NotFound() {
  return (
    <Notice title="There is nothing at this address">
      <p><Link href={pathFor('command')} className="inline-flex min-h-11 items-center font-semibold text-accent-text">Go to Command</Link></p>
    </Notice>
  );
}
