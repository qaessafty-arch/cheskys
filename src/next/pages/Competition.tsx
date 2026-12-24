import type { Session } from '../adapters/session';
import { Leaderboard } from '../competition/Leaderboard';
import { TournamentDetail, TournamentList, useTournaments } from '../competition/Tournaments';
import { Notice } from '../design/states';
import { pathFor } from '../router';
import { Link } from '../shell/Link';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';

export function Competition({ session, tournamentId }: { session: Session; tournamentId: string }) {
  const list = useTournaments();
  if (tournamentId) {
    const t = list?.find(x => x.id === tournamentId);
    return (
      <div className="mx-auto max-w-7xl space-y-3">
        <p><Link href={pathFor('competition')} className={link}>All competition</Link></p>
        {t ? <TournamentDetail t={t} session={session} /> : <Notice title={list ? 'This tournament was not found' : 'Opening the tournament…'} />}
      </div>
    );
  }
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-5">
      <TournamentList list={list} session={session} />
      <Leaderboard session={session} />
    </div>
  );
}
