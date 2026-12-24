import { useEffect } from 'react';
import { useThemeEntitlements } from '../../themes/useThemeEntitlements';
import { setBoardView, useBoardView } from '../arena/settings';

/** A bought world stays only with the account that owns it: another account on this device goes back to the first world. */
function Check() {
  const { world } = useBoardView(), { status, themes } = useThemeEntitlements();
  useEffect(() => { if (status === 'verified' && !themes.includes(world.slice(4))) setBoardView({ world: 'arena' }); }, [status, themes, world]);
  return null;
}
export default function Kept() { return useBoardView().world.startsWith('own-') ? <Check /> : null; }
