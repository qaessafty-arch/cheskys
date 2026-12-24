import { useEffect, useState } from 'react';
import type { Chess, Move, Square } from 'chess.js';

export interface PlannedMove { from: string; to: string }

/**
 * One move planned while the other side thinks. When the turn comes it is played at once if it is
 * legal then, and dropped if it is not. The board's owner still checks and sends it like any move.
 */
export function usePlannedMove({ game, planFor, disabled, onMove }: {
  game: Chess;
  /** The side that may plan, or null when nothing may be planned. */
  planFor: 'w' | 'b' | null;
  disabled: boolean;
  onMove: (from: Square, to: Square) => unknown;
}) {
  const [planned, setPlanned] = useState<PlannedMove | null>(null);
  const planning = !!planFor && game.turn() !== planFor;
  const ready = !!planFor && !disabled && game.turn() === planFor;
  useEffect(() => { if (!planFor) setPlanned(null); }, [planFor]);
  useEffect(() => {
    if (!ready || !planned) return;
    setPlanned(null);
    const legal = (game.moves({ square: planned.from as Square, verbose: true }) as Move[]).some(m => m.to === planned.to);
    if (legal) onMove(planned.from as Square, planned.to as Square);
    // Runs when the turn comes; onMove is a new function on most renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, planned, game]);
  return { planned, planning, plan: setPlanned as (m: PlannedMove) => void, unplan: () => setPlanned(null) };
}
