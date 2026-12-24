import { isLookLocked, keepLook, setLookLocked } from './lookLock';
import { commitTheme } from './resolver';
import type { AppSettings } from '../types/chess';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { if (ok) pass++; else { fail++; console.error('FAIL ' + name); } };

const before = { boardTheme: 'ivory', pieceTheme: 'classic', boardView: '3d', spatialRoom: 'salon', sound: true, uiThemeId: 'falcon' } as AppSettings;
const asked = { ...before, boardTheme: 'ocean', pieceTheme: 'neo', spatialRoom: 'ember', uiThemeId: 'midnight', sound: false } as AppSettings;
const kept = keepLook(before, asked);
check('board, pieces, room and theme stay', kept.boardTheme === 'ivory' && kept.pieceTheme === 'classic' && kept.spatialRoom === 'salon' && kept.uiThemeId === 'falcon');
check('other settings still change', kept.sound === false);
check('3D can fall back to 2D', keepLook(before, { ...before, boardView: '2d' }).boardView === '2d');
check('2D cannot become 3D', keepLook({ ...before, boardView: '2d' }, before).boardView === '2d');
check('open by default', !isLookLocked());
setLookLocked(true);
check('a theme is not applied during a game', Object.keys(commitTheme('daylight')).length === 0);
setLookLocked(false);

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
