import { useEffect, useState, type FormEvent } from 'react';
import { createTournament, joinTournament, listenToTournaments, startMatch } from '../../services/tournamentService';
import type { Tournament } from '../../types/chess';
import { TIME_CONTROLS } from '../../utils/chessEngine';
import { usePlayer } from '../adapters/player';
import type { Session } from '../adapters/session';
import { Button } from '../design/Button';
import { matchPath, navigate, pathFor, tournamentPath } from '../router';
import { Link } from '../shell/Link';
import { timeName } from '../format';
import { myGame, roundsOf, stateOf } from './rules';

const link = 'inline-flex min-h-11 items-center font-semibold text-accent-text';
const field = 'min-h-11 w-full rounded-md border border-border-strong bg-background px-3 text-base text-text-primary';
const TIMES = TIME_CONTROLS.filter(t => t.initialSeconds > 0);

export function useTournaments(): Tournament[] | null {
  const [list, setList] = useState<Tournament[] | null>(null);
  useEffect(() => listenToTournaments(setList), []);
  return list;
}

/** Join and start go to the game server, which checks the player and builds the bracket. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setProblem(null);
    try { await action(); } catch (e) { setProblem(e instanceof Error && e.message ? e.message : 'That did not work. Try again.'); } finally { setBusy(false); }
  };
  return { busy, run, alert: problem && <p role="alert" className="text-sm text-danger">{problem}</p> };
}

export function TournamentList({ list, session }: { list: Tournament[] | null; session: Session }) {
  const [making, setMaking] = useState(false);
  const member = session.signedIn && !session.isGuest;
  return (
    <section aria-labelledby="events" className="space-y-3">
      <div className="slab relative isolate flex min-h-52 flex-col justify-end overflow-hidden p-6 lg:min-h-64 lg:p-8">
        <img src="/home/tile-tournaments-800.webp" alt="" className="absolute inset-y-0 end-0 -z-10 h-full w-3/4 object-cover object-top opacity-45 grayscale contrast-125 [mask-image:linear-gradient(to_right,transparent,#000_70%)]" />
        <h2 id="events" className="display text-3xl lg:text-4xl">Tournaments</h2>
        {member ? !making && <p className="mt-4"><Button onClick={() => setMaking(true)}>Create a tournament</Button></p>
          : !session.loading && <p className="mt-2 max-w-sm text-text-secondary">You need an account to join or create one. <Link href={pathFor('identity')} className={link}>Sign in</Link></p>}
      </div>
      {making && <Create onClose={() => setMaking(false)} />}
      {!list ? <p role="status" className="text-sm text-text-secondary">Loading tournaments…</p>
        : !list.length ? <p className="px-1 text-text-secondary">There are no tournaments yet.</p>
        : <ul className="divide-y divide-border slab">
          {list.map(t => (
            <li key={t.id}>
              <Link href={tournamentPath(t.id)} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 px-5 py-3 hover:bg-surface-raised">
                <span className="min-w-0 max-w-full truncate text-lg font-semibold">{t.name}</span>
                <span className="text-text-secondary">{timeName(t.timeControl)}, {stateOf(t)}</span>
              </Link>
            </li>
          ))}
        </ul>}
    </section>
  );
}

function Create({ onClose }: { onClose: () => void }) {
  const player = usePlayer();
  const { busy, run, alert } = useAction();
  const [name, setName] = useState('');
  const [size, setSize] = useState(8);
  const [time, setTime] = useState('blitz-5');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const id = await createTournament(name.trim(), { uid: player.uid, displayName: player.displayName, elo: player.elo, ...(player.avatar ? { avatar: player.avatar } : {}), ...(player.rankBadge ? { rankBadge: player.rankBadge } : {}) }, size, TIMES.find(t => t.id === time)!);
      navigate(tournamentPath(id));
    });
  };
  return (
    <form onSubmit={submit} aria-label="Create a tournament" className="space-y-4 slab p-4 text-sm">
      {alert}
      <label className="block space-y-1"><span>Name</span><input autoFocus className={field} required maxLength={100} pattern=".*\S.*" value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1"><span>Players</span><select className={field} value={size} onChange={e => setSize(Number(e.target.value))}>{[2, 4, 8, 16, 32, 64].map(n => <option key={n}>{n}</option>)}</select></label>
        <label className="block space-y-1"><span>Time for each player</span><select className={field} value={time} onChange={e => setTime(e.target.value)}>{TIMES.map(t => <option key={t.id} value={t.id}>{timeName(t)}</option>)}</select></label>
      </div>
      <p className="text-text-secondary">You join it yourself. It starts when every place is taken. Losing a game puts a player out.</p>
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>Create</Button><Button look="secondary" onClick={onClose}>Cancel</Button></div>
    </form>
  );
}

export function TournamentDetail({ t, session }: { t: Tournament; session: Session }) {
  const player = usePlayer();
  const { busy, run, alert } = useAction();
  const member = session.signedIn && !session.isGuest;
  const uid = member ? player.uid : null;
  const joined = !!uid && t.players.some(p => p.uid === uid);
  const game = myGame(t, uid);
  return (
    <div className="space-y-6">
      <section aria-label="Tournament" className="space-y-3">
        <h2 className="break-words display text-4xl">{t.name}</h2>
        <p className="text-sm text-text-secondary">{timeName(t.timeControl)}, {t.maxPlayers} players, made by {t.creatorName}</p>
        <p role="status" className="text-sm font-semibold">{stateOf(t)}</p>
        {alert}
        {game && <Button disabled={busy} onClick={() => run(async () => navigate(matchPath(await startMatch(t.id, game.id))))}>{game.matchSessionId ? 'Go to your game' : 'Start your game'}</Button>}
        {t.status === 'registration' && (joined ? <p className="text-sm">You are in. It starts when every place is taken.</p>
          : member ? <Button disabled={busy} onClick={() => run(() => joinTournament(t.id, { uid: player.uid, displayName: player.displayName, elo: player.elo, avatar: player.avatar, rankBadge: player.rankBadge }))}>Join</Button>
          : !session.loading && <p className="text-sm"><Link href={pathFor('identity')} className={link}>Sign in to join</Link></p>)}
      </section>
      {t.matches.length > 0 ? (
        <section aria-label="Bracket" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {roundsOf(t).map(r => (
            <div key={r.name} className="min-w-0 space-y-2">
              <h3 className="display text-lg">{r.name}</h3>
              <ul className="space-y-2">{r.games.map(g => (
                <li key={g.id} className={`rounded-lg border bg-surface px-3 py-2 text-sm ${g.id === game?.id ? 'border-accent' : 'border-border'}`}>
                  {[g.player1, g.player2].map((p, i) => (
                    <span key={i} className="flex justify-between gap-3 py-0.5">
                      <span className={`truncate ${!p ? 'text-text-secondary' : g.winnerId === p.uid ? 'font-semibold' : ''}`}>{p?.displayName ?? 'To be decided'}</span>
                      {p && g.winnerId === p.uid && <span className="text-success">Won</span>}
                    </span>
                  ))}
                  {g.matchSessionId && !g.winnerId && g.id !== game?.id && <Link href={matchPath(g.matchSessionId, true)} className={link}>Watch</Link>}
                </li>
              ))}</ul>
            </div>
          ))}
        </section>
      ) : (
        <section aria-labelledby="in" className="space-y-2">
          <h3 id="in" className="display text-lg">Players</h3>
          <ul className="divide-y divide-border slab text-sm">{t.players.map(p => <li key={p.uid} className="flex justify-between gap-3 px-4 py-3"><span className="truncate font-semibold">{p.displayName}</span><span className="tabular-nums text-text-secondary">{p.elo}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
