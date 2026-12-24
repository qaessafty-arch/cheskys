import { Check } from 'lucide-react';
import { useThemeEntitlements } from '../../themes/useThemeEntitlements';
import { PIECES, setBoardView, useBoardView } from '../arena/settings';
import { WORLDS, type World } from '../arena/worlds';
import { OWNED_WORLDS } from './owned';

/** Worlds for everyone, then those the player bought. The server says what is owned. */
export function WorldPicker({ wide = false }: { wide?: boolean }) {
  const view = useBoardView();
  const { status, themes } = useThemeEntitlements();
  const mine = OWNED_WORLDS.filter(w => themes.includes(w.id.slice(4)) || (status !== 'verified' && w.id === view.world));
  const list = (worlds: World[]) => (
    <div className={wide ? 'grid gap-2 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2'}>{worlds.map(w => (
      <label key={w.id} className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-md bg-surface-raised p-2 hover:bg-border has-checked:ring-2 has-checked:ring-accent-text has-focus-visible:outline-3 has-focus-visible:outline-accent-text">
        <input type="radio" name="world" className="sr-only" checked={view.world === w.id} onChange={() => setBoardView({ world: w.id })} />
        <Swatch world={w} /><span className="min-w-0 flex-1"><span className="block font-semibold">{w.name}</span><span className={`block text-sm text-text-secondary ${wide ? '' : 'max-sm:hidden'}`}>{w.about}</span></span>
        {view.world === w.id && <Check aria-hidden className="size-5 shrink-0 text-accent-text" />}
      </label>))}</div>
  );
  const pick = 'min-h-11 w-full rounded-md border border-border-strong bg-background px-3 text-base';
  return (
    <div className="space-y-4">
      <fieldset><legend className="display mb-3 text-xl">World</legend>{list(WORLDS)}</fieldset>
      {mine.length > 0 && <fieldset><legend className="mb-3 font-semibold">Yours, from the shop</legend>{list(mine)}</fieldset>}
      <div className={wide ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-4'}>
        <label className="block space-y-1 text-sm"><span>Pieces on the 2D board</span>
          <select value={view.pieces} onChange={e => setBoardView({ pieces: e.target.value as typeof view.pieces })} className={pick}>{PIECES.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <label className="block space-y-1 text-sm"><span>Detail of the 3D board</span>
          <select value={view.quality} onChange={e => setBoardView({ quality: e.target.value as typeof view.quality })} className={pick}>
            <option value="auto">Fits this device</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low, saves battery</option>
          </select>
        </label>
      </div>
    </div>
  );
}

/** The world's own colours, as four squares under its sky. */
function Swatch({ world: w }: { world: World }) {
  return (
    <span aria-hidden className="grid size-12 shrink-0 grid-cols-2 overflow-hidden rounded-md p-2" style={{ background: `linear-gradient(${w.sky.glow}, ${w.sky.low})`, boxShadow: `inset 0 0 0 2px ${w.edge}` }}>
      {[w.light, w.dark, w.dark, w.light].map((f, i) => <span key={i} style={{ background: f.color }} />)}
    </span>
  );
}
