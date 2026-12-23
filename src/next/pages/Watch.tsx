import { Notice } from '../design/states';
import { LiveGame, useLiveGames } from '../match/lists';
import { pathFor } from '../router';
import { Link } from '../shell/Link';

export function Watch() {
  const games = useLiveGames();
  if (!games) return <Notice title="Looking for live games…" />;
  if (!games.length) {
    return (
      <Notice title="No one is playing right now">
        <p>Games appear here as soon as they start.</p>
        <p><Link href={pathFor('play')} className="inline-flex min-h-11 items-center font-semibold text-accent-text">Start a game yourself</Link></p>
      </Notice>
    );
  }
  return (
    <ul aria-label="Live games" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {games.map(m => <li key={m.id}><LiveGame game={m} /></li>)}
    </ul>
  );
}
