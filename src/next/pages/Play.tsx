import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  cancelUserCreatedRoom, createOnlineMatch, joinOnlineMatch, joinWorldwideMatchmaking,
  listenToOnlineMatchSession, listenToPublicOpenMatches,
} from '../../services/onlineMatchService';
import { ensureMe, pgMatchesEnabled } from '../../services/pgApi';
import { friendlyOnlineError } from '../../system/errors';
import type { OnlineMatchSession, TimeControl } from '../../types/chess';
import { TIME_CONTROLS } from '../../utils/chessEngine';
import { copyText } from '../../utils/clipboard';
import { usePlayer } from '../adapters/player';
import { ChooseBot } from '../bots/Choose';
import { Button } from '../design/Button';
import { timeName } from '../format';
import { lastGame } from '../match/lastGame';
import { YourGame } from '../match/lists';
import { matchPath, navigate } from '../router';
import { useOnline } from '../shell/OfflineNotice';

/** Two rows of the time board; the rest are one press away. */
const COMMON = 8;
/** The same key as the current app, so the choice carries over. */
const TIME_KEY = 'cheskys_quick_time';
const card = 'slab p-5 lg:p-7';
const field = 'min-h-11 w-full rounded-md border border-border-strong bg-background px-3 text-base text-text-primary';

function savedTime(): TimeControl {
  let id: string | null = null;
  try { id = localStorage.getItem(TIME_KEY); } catch { /* storage blocked: use the default */ }
  return TIME_CONTROLS.find(t => t.id === id) ?? TIME_CONTROLS.find(t => t.id === 'blitz-5-3')!;
}

/** The server checks a signed-in player's rating against their account record, so it must exist first. */
const accountReady = async () => { if (pgMatchesEnabled()) await ensureMe(); };

/** Remembered before its page opens, so the way back is there even if this page closes at once. */
const openGame = (id: string) => { lastGame.set(id); navigate(matchPath(id)); };

export function Play() {
  const player = usePlayer();
  const online = useOnline();
  const [time, setTime] = useState(savedTime);
  const [allTimes, setAllTimes] = useState(false);
  const [searching, setSearching] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState<'random' | 'w' | 'b'>('random');
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  const [openGames, setOpenGames] = useState<OnlineMatchSession[]>([]);
  const cancel = useRef<(() => void) | null>(null);
  /** Leaving the page, or pressing Cancel, while the search is still being set up. */
  const search = useRef(0);

  useEffect(() => () => { search.current++; cancel.current?.(); }, []);
  useEffect(() => listenToPublicOpenMatches(setOpenGames), []);
  useEffect(() => {
    if (!searching) return;
    setSeconds(0);
    const t = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [searching]);
  useEffect(() => {
    if (!room) return;
    return listenToOnlineMatchSession(room, r => { if (r?.status === 'in_progress') openGame(room); });
  }, [room]);

  const pick = (t: TimeControl) => {
    setTime(t);
    try { localStorage.setItem(TIME_KEY, t.id); } catch { /* storage blocked: kept for this visit */ }
  };
  const stop = () => { search.current++; cancel.current?.(); cancel.current = null; setSearching(false); };
  const find = async () => {
    const mine = ++search.current;
    setProblem(null);
    setSearching(true);
    try {
      await accountReady();
      if (mine !== search.current) return;
      const found = await joinWorldwideMatchmaking(player, time, id => {
        if (mine !== search.current) return;
        cancel.current = null;
        openGame(id);
      }, undefined, 'human_strict');
      if (mine === search.current) cancel.current = found.cancel;
      else found.cancel();
    } catch (e) {
      if (mine !== search.current) return;
      setProblem(friendlyOnlineError(e, 'Could not start the search. Try again.'));
      setSearching(false);
    }
  };
  const attempt = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setProblem(null);
    try { await accountReady(); await action(); }
    catch (e) { setProblem(friendlyOnlineError(e, fallback)); }
    finally { setBusy(false); }
  };
  const enter = (id: string) => attempt(async () => {
    const joined = await joinOnlineMatch(id, player);
    stop();
    openGame(joined.id);
  }, 'Could not join that game.');
  const create = () => attempt(async () => { stop(); setRoom(await createOnlineMatch(player, time, side, undefined, open ? 'public' : 'private')); }, 'Could not create the room.');
  const closeRoom = () => attempt(async () => { if (room) await cancelUserCreatedRoom(room, player.uid); setRoom(null); }, 'Could not close the room.');

  const shown = allTimes ? TIME_CONTROLS : TIME_CONTROLS.filter((t, i) => i < COMMON || t.id === time.id);
  const others = openGames.filter(m => m.hostId !== player.uid);

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-5">
      <YourGame className="lg:col-span-2" />
      {problem && <p role="alert" className="text-sm text-danger lg:col-span-2">{problem}</p>}

      <section aria-labelledby="quick" className={card}>
        <h2 id="quick" className="display text-xl">Quick match</h2>
        <p className="mt-1 text-sm text-text-secondary">Play a person who is also looking now.</p>
        <fieldset disabled={searching || !!room} className="mt-4">
          <legend className="mb-2 text-sm text-text-secondary">Time for each player</legend>
          <div className="grid grid-cols-4 overflow-hidden rounded-lg">
            {shown.map((t, i) => (
              <button key={t.id} type="button" aria-pressed={t.id === time.id} onClick={() => pick(t)}
                className={`flex aspect-square flex-col items-center justify-center gap-1 focus-visible:outline-offset-[-4px] disabled:opacity-45 aria-pressed:!bg-accent-strong aria-pressed:!text-white ${(i + Math.floor(i / 4)) % 2 ? 'bg-board-dark text-white' : 'bg-board-light text-background'}`}>
                <span className="display text-base tabular-nums sm:text-2xl">{timeName(t)}</span>
                <span aria-hidden className="hidden text-sm capitalize sm:block">{t.category}</span>
              </button>
            ))}
          </div>
          {!allTimes && <button type="button" onClick={() => setAllTimes(true)} className="mt-1 inline-flex min-h-11 items-center font-semibold text-accent-text">All times</button>}
        </fieldset>
        {searching ? (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <p role="status" className="text-sm">Looking for an opponent…</p>
            <span className="text-sm tabular-nums text-text-secondary" aria-hidden>{seconds}s</span>
            <Button look="secondary" onClick={stop}>Cancel search</Button>
          </div>
        ) : <Button className="mt-3 min-h-14 w-full !text-lg" disabled={!online || !!room} onClick={find}>Find a match, {timeName(time)}</Button>}
      </section>

      <section aria-labelledby="friend" className={card}>
        <h2 id="friend" className="display text-xl">Play a friend</h2>
        {room ? (
          <div className="mt-2 space-y-4">
            <p className="text-sm text-text-secondary">Give this code to your friend. The game starts when they join.</p>
            <p data-testid="room-code" className="display text-6xl tracking-wide" dir="ltr">{room}</p>
            <p role="status" className="text-sm">Waiting for your opponent…</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={async () => setCopied(await copyText(room))}>{copied ? 'Copied' : 'Copy code'}</Button>
              <Button look="secondary" disabled={busy} onClick={closeRoom}>Close room</Button>
            </div>
          </div>
        ) : (
          <div className="mt-2 space-y-4">
            <label className="block space-y-1 text-sm"><span>Your colour</span>
              <select className={field} value={side} onChange={e => setSide(e.target.value as typeof side)}>
                <option value="random">Random</option><option value="w">White</option><option value="b">Black</option>
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" className="size-5 accent-accent" checked={open} onChange={e => setOpen(e.target.checked)} />
              Let anyone join from the open games list
            </label>
            <Button look="secondary" className="w-full" disabled={!online || busy || searching} onClick={create}>Create a room, {timeName(time)}</Button>
            <form className="flex items-end gap-2 border-t border-border pt-4" onSubmit={(e: FormEvent) => { e.preventDefault(); void enter(code); }}>
              <label className="min-w-0 flex-1 space-y-1 text-sm"><span>Have a code?</span>
                <input className={`${field} uppercase`} dir="ltr" required autoComplete="off" value={code} onChange={e => setCode(e.target.value)} />
              </label>
              <Button type="submit" look="secondary" disabled={!online || busy}>Join</Button>
            </form>
          </div>
        )}
      </section>

      <ChooseBot className="lg:col-span-2" />

      <section aria-labelledby="open" className={`${card} lg:col-span-2`}>
        <h2 id="open" className="display text-xl">Open games</h2>
        {others.length === 0 ? <p className="mt-1 text-sm text-text-secondary">No one is waiting right now.</p> : (
          <ul className="mt-2 divide-y divide-border">{others.map(m => {
            const host = m.whitePlayer ?? m.blackPlayer;
            return (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">{host?.displayName ?? 'Player'} ({host?.elo ?? 800}), {timeName(m.timeControl)}</span>
                <Button look="secondary" disabled={!online || busy || !!room} aria-label={`Join ${host?.displayName ?? 'Player'}`} onClick={() => enter(m.id)}>Join</Button>
              </li>
            );
          })}</ul>
        )}
      </section>
    </div>
  );
}
