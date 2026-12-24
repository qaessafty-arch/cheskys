import { MiniBoard, START_FEN } from '../board/MiniBoard';
import { BIG } from '../design/Button';
import { Notice } from '../design/states';
import { LiveGame, useLiveGames } from '../match/lists';
import { pathFor } from '../router';
import { Link } from '../shell/Link';

export function Watch() {
  const games = useLiveGames();
  if (!games) return <Notice title="Looking for live games…" />;
  if (!games.length) {
    return (
      <section className="slab grid max-w-5xl items-center gap-8 overflow-hidden p-6 sm:grid-cols-2 lg:p-10">
        <div>
          <h2 className="display text-3xl lg:text-4xl">No one is playing right now</h2>
          <p className="mt-3 text-text-secondary">Games appear here as soon as they start.</p>
          <p className="mt-6"><Link href={pathFor('play')} className={BIG}>Start a game yourself</Link></p>
        </div>
        <MiniBoard fen={START_FEN} />
      </section>
    );
  }
  return (
    <ul aria-label="Live games" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3 2xl:grid-cols-4">
      {games.map(m => <li key={m.id} className="min-w-0"><LiveGame game={m} /></li>)}
    </ul>
  );
}
