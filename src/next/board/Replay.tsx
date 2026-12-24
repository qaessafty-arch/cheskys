import { useEffect, useMemo, useState } from 'react';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { positionAt, type Line } from '../analysis/line';
import { Button } from '../design/Button';

const STEP_MS = 1300;

/** Steps through a finished game on its own board. Null line: nothing to replay. */
export function useReplay(line: Line | null) {
  const total = line?.uci.length ?? 0;
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const now = at ?? total;
  useEffect(() => { setAt(null); setPlaying(false); }, [line?.start, line?.uci.join()]);
  useEffect(() => {
    if (!playing) return;
    if (now >= total) { setPlaying(false); return; }
    const t = setTimeout(() => setAt(now + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [playing, now, total]);
  const fen = useMemo(() => (line && now < total ? positionAt(line, now).fen() : null), [line, now, total]);
  const uci = line?.uci[now - 1];
  return {
    total, at: now, playing, moves: line?.san.slice(0, now) ?? [],
    /** What to show instead of the final position, which is the game's own. */
    shown: fen && { fen, last: uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null },
    go(n: number) { setPlaying(false); setAt(Math.min(total, Math.max(0, n))); },
    toggle() { if (!playing && now >= total) setAt(0); setPlaying(p => !p); },
  };
}

export function ReplayBar({ replay: r }: { replay: ReturnType<typeof useReplay> }) {
  const b = (name: string, Icon: typeof Play, off: boolean, press: () => void) => <Button look="secondary" className="!px-1" aria-label={name} disabled={off} onClick={press}><Icon aria-hidden /></Button>;
  return (
    <div role="group" aria-label="Replay" className="space-y-2">
      <div className="grid grid-cols-5 gap-2">
        {b('First position', ChevronFirst, r.at === 0, () => r.go(0))}{b('Move back', ChevronLeft, r.at === 0, () => r.go(r.at - 1))}
        <Button className="!px-1" aria-label={r.playing ? 'Pause' : 'Play the game back'} onClick={r.toggle}>{r.playing ? <Pause aria-hidden /> : <Play aria-hidden />}</Button>
        {b('Move forward', ChevronRight, r.at === r.total, () => r.go(r.at + 1))}{b('Last position', ChevronLast, r.at === r.total, () => r.go(r.total))}
      </div>
      <input type="range" aria-label="Move" min={0} max={r.total} value={r.at} aria-valuetext={`Move ${r.at} of ${r.total}`} onChange={e => r.go(Number(e.target.value))} className="h-11 w-full accent-accent" />
    </div>
  );
}
