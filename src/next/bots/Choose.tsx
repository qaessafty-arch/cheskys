import { useState } from 'react';
import type { PieceColor } from '../../types/chess';
import { Button } from '../design/Button';
import { botPath, navigate } from '../router';
import { Link } from '../shell/Link';
import { BOTS, botById } from './cast';
import { newGame, outcomeOf, savedBotGame } from './game';
import { Portrait } from './Portrait';

const KEY = 'cheskys_next_bot';
interface Choice { bot: string; side: PieceColor | 'random'; coach: boolean }
function saved(): Choice {
  const first: Choice = { bot: 'bot-knight', side: 'random', coach: true };
  try { const c = { ...first, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; return botById(c.bot) ? c : first; } catch { return first; }
}

/** Pick a bot, your colour and whether the coach helps. */
export function ChooseBot({ className = '' }: { className?: string }) {
  const [choice, setChoice] = useState(saved);
  const [open] = useState(() => { const g = savedBotGame.get(); return g && g.uci.length && !outcomeOf(g) ? botById(g.bot) : null; });
  const bot = botById(choice.bot)!;
  const set = (c: Partial<Choice>) => { const next = { ...choice, ...c }; setChoice(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* kept for this visit */ } };
  const start = () => { savedBotGame.set(newGame(bot.id, choice.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice.side, choice.coach)); navigate(botPath); };
  return (
    <section aria-labelledby="bots" className={`slab p-5 lg:p-7 ${className}`}>
      <h2 id="bots" className="display text-xl">Play a bot</h2>
      <p className="mt-1 text-sm text-text-secondary">No clock, and your rating does not change. Works offline.</p>
      {open && <Link href={botPath} className="mt-2 inline-flex min-h-11 items-center font-semibold text-accent-text">Return to your game against {open.name}</Link>}
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <fieldset><legend className="sr-only">Opponent</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {BOTS.map(b => (
              <label key={b.id} className="relative flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-md bg-surface-raised px-1 py-3 text-center hover:bg-border has-checked:ring-2 has-checked:ring-accent-text has-focus-visible:outline-3 has-focus-visible:outline-accent-text">
                <input type="radio" name="bot" className="sr-only" checked={b.id === bot.id} onChange={() => set({ bot: b.id })} />
                <Portrait bot={b} /><span className="max-w-full truncate text-sm font-semibold">{b.name}</span><span className="text-sm tabular-nums">{b.elo}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-4">
          <div className="flex items-start gap-4"><Portrait bot={bot} className="size-20" />
            <div className="min-w-0"><h3 className="display text-2xl">{bot.name}</h3><p className="text-sm text-text-secondary">About {bot.elo}</p></div></div>
          <p className="min-h-12 text-sm">{bot.about}</p>
          <fieldset><legend className="mb-2 text-sm">Your colour against the bot</legend>
            <div className="grid grid-cols-3 gap-2">{([['w', 'White'], ['random', 'Random'], ['b', 'Black']] as const).map(([v, t]) => (
              <label key={v} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md bg-surface-raised text-sm font-semibold hover:bg-border has-checked:bg-accent-strong has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-accent-text">
                <input type="radio" name="bot-side" className="sr-only" checked={choice.side === v} onChange={() => set({ side: v })} />{t}
              </label>
            ))}</div>
          </fieldset>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-accent" checked={choice.coach} onChange={e => set({ coach: e.target.checked })} />
            Coach: stops you after a costly move and explains it
          </label>
          <Button className="min-h-14 w-full !text-lg" onClick={start}>Play {bot.name}</Button>
        </div>
      </div>
    </section>
  );
}
