import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Box, Palette, Square, Volume2, VolumeX } from 'lucide-react';
import { setBoardView, useBoardView } from '../arena/settings';
import { KEY, LOOK } from '../design/Button';
import { WorldPicker } from '../look/WorldPicker';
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
        <button ref={opener} type="button" className={small} aria-expanded={open} aria-controls="worlds" onClick={() => setOpen(o => !o)}><Palette aria-hidden className="size-4" />World</button>
        <button type="button" className={small} aria-label={deep ? '2D board' : '3D board'} onClick={() => { setOpen(false); setBoardView({ mode: deep ? '2d' : '3d' }); }}>
          {deep ? <Square aria-hidden className="size-4" /> : <Box aria-hidden className="size-4" />}{deep ? '2D' : '3D'}
        </button>
      </div>
      {open && (
        <div ref={panel} id="worlds" className="absolute end-0 top-2 z-20 max-h-[calc(100%-4rem)] w-88 overflow-y-auto rounded-lg bg-surface p-4 shadow-2xl max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:z-50 max-md:max-h-[48dvh] max-md:w-auto max-md:rounded-b-none max-md:pb-[calc(1rem+env(safe-area-inset-bottom))] lg:end-2 lg:top-15 lg:max-h-[calc(100%-4.5rem)] short:!fixed short:!inset-y-0 short:!start-auto short:!end-0 short:z-50 short:!max-h-none short:!w-80 short:!rounded-none">
          {/* A sheet at the edge of a phone, so the board shows each choice. */}
          <button type="button" className={`${small} absolute end-3 top-2.5 md:hidden short:flex`} onClick={() => { setOpen(false); opener.current?.focus(); }}>Done</button>
          <WorldPicker />
          {deep && <p className="mt-3 text-sm text-text-secondary">Drag beside the pieces to look around. Double-click to go back.</p>}
        </div>
      )}
    </div>
  );
}
