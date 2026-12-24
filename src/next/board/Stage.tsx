import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Box, Check, Palette, Square, Volume2, VolumeX } from 'lucide-react';
import { setBoardView, useBoardView } from '../arena/settings';
import { WORLDS, type World } from '../arena/worlds';
import { KEY, LOOK } from '../design/Button';
import { Board } from './Board';

/** The board in its place, with the switches for how it looks. `className` gives it its size. */
export function Stage({ className = '', ...board }: ComponentProps<typeof Board> & { className?: string }) {
  const view = useBoardView();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('input:checked')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); opener.current?.focus(); } };
    const away = (e: PointerEvent) => { if (!panel.current?.contains(e.target as Node) && !opener.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', key); window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointerdown', away, true); };
  }, [open]);
  const deep = view.mode === '3d', small = `${KEY} ${LOOK.secondary} gap-2 !px-3 text-sm`;
  return (
    <div className="relative min-w-0">
      <div className={`[container-type:size] ${className}`}><Board stage {...board} /></div>
      {/* A wide 3D board has room in its corner. Elsewhere the board fills its place: below it, or beside it on a phone held sideways. */}
      <div className={`z-10 mt-2 flex justify-end gap-2 short:absolute short:start-full short:top-1/2 short:ms-3 short:mt-0 short:-translate-y-1/2 short:flex-col ${deep ? 'lg:absolute lg:end-2 lg:top-2 lg:mt-0' : ''}`}>
        <button type="button" className={small} aria-label="Sound" aria-pressed={view.sound} onClick={() => setBoardView({ sound: !view.sound })}>{view.sound ? <Volume2 aria-hidden className="size-4" /> : <VolumeX aria-hidden className="size-4" />}</button>
        {deep && <button ref={opener} type="button" className={small} aria-expanded={open} aria-controls="worlds" onClick={() => setOpen(o => !o)}><Palette aria-hidden className="size-4" />World</button>}
        <button type="button" className={small} aria-label={deep ? 'Show the flat board' : 'Show the 3D board'} onClick={() => { setOpen(false); setBoardView({ mode: deep ? '2d' : '3d' }); }}>
          {deep ? <Square aria-hidden className="size-4" /> : <Box aria-hidden className="size-4" />}{deep ? '2D' : '3D'}
        </button>
      </div>
      {deep && open && (
        <div ref={panel} id="worlds" className="absolute end-0 top-2 z-20 max-h-[calc(100%-4rem)] lg:end-2 lg:top-15 lg:max-h-[calc(100%-4.5rem)] short:max-h-[calc(100%-1rem)] w-[min(22rem,calc(100%-1rem))] overflow-y-auto rounded-lg bg-surface p-4 shadow-2xl">
          <fieldset className="space-y-2"><legend className="display mb-3 text-xl">World</legend>
            {WORLDS.map(w => (
              <label key={w.id} className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-md bg-surface-raised p-2 hover:bg-border has-checked:ring-2 has-checked:ring-accent-text has-focus-visible:outline-3 has-focus-visible:outline-accent-text">
                <input type="radio" name="world" className="sr-only" checked={view.world === w.id} onChange={() => setBoardView({ world: w.id })} />
                <Swatch world={w} /><span className="min-w-0 flex-1"><span className="block font-semibold">{w.name}</span><span className="block text-sm text-text-secondary">{w.about}</span></span>
                {view.world === w.id && <Check aria-hidden className="size-5 text-accent-text" />}
              </label>
            ))}
          </fieldset>
          <label className="mt-4 block space-y-1 text-sm"><span>Detail</span>
            <select value={view.quality} onChange={e => setBoardView({ quality: e.target.value as typeof view.quality })} className="min-h-11 w-full rounded-md border border-border-strong bg-background px-3 text-base">
              <option value="auto">Fits this device</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low, saves battery</option>
            </select>
          </label>
          <p className="mt-3 text-sm text-text-secondary">Drag beside the pieces to look around. Double-click to go back.</p>
        </div>
      )}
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
