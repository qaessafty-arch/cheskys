import { useState } from 'react';
import { loadDailyProgress, streakLabel } from '../../utils/dailyPuzzles';

/** Today's puzzle in one line. Loaded on its own: it brings every puzzle with it. */
export default function Today() {
  const [daily] = useState(() => loadDailyProgress());
  return <>{daily.solved ? "Today's puzzle is solved." : "Today's puzzle is waiting."} {streakLabel(daily.streak)}.</>;
}
