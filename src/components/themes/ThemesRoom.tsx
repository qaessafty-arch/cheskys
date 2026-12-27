import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Copy, Loader2, Lock, Pencil, Plus, RotateCcw, Swords, Trash2, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CURRENCY, themeItemFor } from '../../academy/economy';
import { useSettings } from '../../context/SettingsContext';
import { BOARD_THEMES, PIECE_THEMES } from '../../themes/chessLooks';
import { canApply, themeIdAccess } from '../../themes/entitlements';
import { IDENTITIES } from '../../themes/registry';
import { commitTheme, previewTheme, restoreTheme, themeById } from '../../themes/resolver';
import { withLookFade } from '../../themes/transition';
import { useThemeEntitlements } from '../../themes/useThemeEntitlements';
import type { AppSettings } from '../../types/chess';
import type { UITheme } from '../../types/theme';
import { luminance, parseColor } from '../../utils/colorMath';
import { DEFAULT_THEME_ID, PRESET_THEMES, deleteCustomTheme, getActiveThemeId, getSavedCustomThemes, saveCustomTheme } from '../../utils/themePresets';
import { BoardViewToggle, preloadSpatialBoard } from '../BoardViewToggle';
import { ChessBoard } from '../ChessBoard';
import { CustomThemeModal } from '../CustomThemeModal';
import { defaultRoom, isWorldRoom, type SpatialRoomId } from '../spatial/worldRooms';
import { BackgroundPicker } from './BackgroundPicker';
import { BoardArt, Choice, cleanName, LookCard, PiecesArt, ThemeArt } from './LookCards';
import '../../styles/themes-room.css';

const SpatialBoard = React.lazy(() => preloadSpatialBoard().then(m => ({ default: m.SpatialBoard })));

type Tab = 'themes' | 'boards' | 'pieces' | 'rooms' | 'background';
type Look = Pick<AppSettings, 'uiThemeId' | 'boardTheme' | 'pieceTheme' | 'boardView' | 'spatialRoom' | 'spatialSet' | 'spatialLight'>;

/** Shown first; the rest follow by light and dark. */
const FIRST = ['obsidian-cobalt', 'midnight-industrial', 'falcon', 'night-summit', 'obsidian-blue', 'daylight', 'minimalism', 'peshmerga', 'high-contrast-dark'];
const ALL: UITheme[] = [...PRESET_THEMES, ...IDENTITIES.map(i => i.ui).filter(ui => !PRESET_THEMES.some(p => p.id === ui.id))];
const isLight = (theme: UITheme) => luminance(parseColor(theme.colors.appBg) ?? { r: 0, g: 0, b: 0, a: 1 }) > 0.3;
const nameOf = (theme: UITheme) => cleanName(IDENTITIES.find(i => i.id === theme.id)?.name ?? theme.name);

const ROOMS: [SpatialRoomId, string, string][] = [
  ['arena', 'board.worldArena', 'Obsidian Arena'], ['circuit', 'board.worldCircuit', 'Circuit'], ['frost', 'board.worldFrost', 'Frost Hall'],
  ['ember', 'board.worldEmber', 'Ember Forge'], ['salon', 'board.worldSalon', 'The Salon'], ['terrace', 'board.roomTerrace', 'Terrace'],
  ['library', 'board.roomLibrary', 'Library'], ['hall', 'board.roomHall', 'Grand hall'], ['studio', 'board.roomStudio', 'Studio'],
];

/** A game in its best moment: every kind of piece can be seen, and a move has just been made. */
const SHOWN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 0 8';

/**
 * The Themes room: the one place where the look is chosen, with the player's real board beside
 * the choices. During a game it only shows the look and the way back.
 */
export const ThemesRoom: React.FC<{
  /** Set while a game is being played: goes back to it. */
  onBackToGame?: () => void;
  /** Ends an unfinished game against a bot or a friend on this device. */
  onEndGame?: () => void;
  onPlay: () => void;
  onOpenShop: () => void;
}> = ({ onBackToGame, onEndGame, onPlay, onOpenShop }) => {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const ent = useThemeEntitlements();
  const [tab, setTab] = useState<Tab>('themes');
  const [notice, setNotice] = useState('');
  const [before, setBefore] = useState<Look | null>(null);
  const [trying, setTrying] = useState<UITheme | null>(null);
  const [mine, setMine] = useState<UITheme[]>(() => getSavedCustomThemes());
  const [editor, setEditor] = useState<{ theme: UITheme | null } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const game = useMemo(() => new Chess(SHOWN), []);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const themeId = settings.uiThemeId ?? getActiveThemeId();
  const theme = themeById(themeId);
  const board = settings.boardTheme, pieces = settings.pieceTheme;
  const room = settings.spatialRoom ?? defaultRoom(pieces, board);
  const in3d = settings.boardView === '3d';
  const locked = !!onBackToGame;

  // A theme that is only being tried never outlives the page.
  const tryingRef = useRef(false);
  tryingRef.current = !!trying;
  useEffect(() => () => { if (tryingRef.current) restoreTheme(); }, []);

  /** Every choice goes through here: it is saved at once, fades in, and can be taken back. */
  const choose = useCallback((name: string, patch: () => Partial<AppSettings>) => {
    const { uiThemeId, boardTheme, pieceTheme, boardView, spatialRoom, spatialSet, spatialLight } = settings;
    setBefore({ uiThemeId: uiThemeId ?? getActiveThemeId(), boardTheme, pieceTheme, boardView, spatialRoom, spatialSet, spatialLight });
    withLookFade(() => { updateSettings(patch()); setTrying(null); setNotice(t('look.on', '{{name}} is on.', { name })); });
  }, [settings, updateSettings, t]);

  const undo = () => {
    if (!before) return;
    withLookFade(() => { commitTheme(before.uiThemeId!); updateSettings(before); setBefore(null); setNotice(t('look.undone', 'Your last look is back.')); });
  };
  const priceOf = (id: string) => (canApply(themeIdAccess(id, x => !!themeItemFor(x), ent)) ? undefined : themeItemFor(id)?.price);
  const pickTheme = (next: UITheme) => {
    if (!next.isCustom && priceOf(next.id) !== undefined) {
      withLookFade(() => { previewTheme(next); setTrying(next); setNotice(''); });
      return;
    }
    choose(nameOf(next), () => commitTheme(next));
  };
  const stopTrying = () => withLookFade(() => { restoreTheme(); setTrying(null); });
  const removeMine = (id: string) => {
    setMine(deleteCustomTheme(id));
    setDeleting(null);
    if (themeId === id) choose(nameOf(themeById(DEFAULT_THEME_ID)), () => commitTheme(DEFAULT_THEME_ID));
  };

  const groups = useMemo(() => {
    const rest = ALL.filter(x => !FIRST.includes(x.id));
    return [
      [t('look.first', 'Good to start with'), FIRST.map(id => ALL.find(x => x.id === id)!)],
      [t('look.dark', 'Dark'), rest.filter(x => !isLight(x))],
      [t('look.light', 'Light'), rest.filter(isLight)],
    ] as [string, UITheme[]][];
  }, [t]);
  const themeCard = (x: UITheme) => {
    const price = x.isCustom ? undefined : priceOf(x.id);
    return <LookCard key={x.id} id={x.id} name={nameOf(x)} on={trying ? trying.id === x.id : themeId === x.id} price={price === undefined ? undefined : `${price} ${CURRENCY}`} onPick={() => pickTheme(x)}><ThemeArt theme={x} /></LookCard>;
  };

  const tabs: [Tab, string][] = [
    ['themes', t('look.tabThemes', 'Themes')], ['boards', t('look.tabBoards', 'Boards')], ['pieces', t('look.tabPieces', 'Pieces')],
    ['rooms', t('look.tabRooms', '3D rooms')], ['background', t('look.tabBackground', 'Background')],
  ];
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const rtl = document.documentElement.dir === 'rtl' ? -1 : 1;
    const step = e.key === 'ArrowRight' ? rtl : e.key === 'ArrowLeft' ? -rtl : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length][0];
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="look" data-testid="themes-room">
      <div className="look__head">
        <h1>{t('look.title', 'Themes')}</h1>
        <p>{t('look.lead', 'Set up your board before you play. Once a game starts, the look stays as it is until the end.')}</p>
      </div>

      <div className="look__stage">
        <div className="look__board" data-view={in3d ? '3d' : '2d'}>
          {in3d ? (
            <Suspense fallback={<span className="look__loading" role="status"><Loader2 aria-hidden />{t('look.loading3d', 'Setting up the 3D board…')}</span>}>
              <SpatialBoard game={game} isFlipped={false} boardTheme={board} lastMove={null} onMove={() => {}} disabled showLegalMoves={false} highlightLastMove={false} bare
                onUnsupported={() => { updateSettings({ boardView: '2d' }); setNotice(t('look.no3d', 'This browser cannot show 3D, so your board stays in 2D.')); }} />
            </Suspense>
          ) : (
            <ChessBoard game={game} isFlipped={false} boardTheme={board} pieceTheme={pieces} whitePieceTheme={settings.whitePieceTheme} blackPieceTheme={settings.blackPieceTheme}
              showCoordinates={false} highlightLastMove={false} showLegalMoves={false} onMove={() => false} disabled allowSpatial={false} showViewToggle={false} />
          )}
        </div>
        <dl className="look__now">
          <div><dt>{t('look.nowTheme', 'Theme')}</dt><dd>{nameOf(trying ?? theme)}</dd></div>
          <div><dt>{t('look.nowBoard', 'Board')}</dt><dd>{cleanName(BOARD_THEMES.find(b => b.id === board)?.name ?? board)}</dd></div>
          <div><dt>{t('look.nowPieces', 'Pieces')}</dt><dd>{cleanName(PIECE_THEMES.find(p => p.id === pieces)?.name ?? pieces)}</dd></div>
        </dl>
        {!locked && (
          <div className="look__acts">
            <BoardViewToggle showLabel={false} />
            <button type="button" className="look-btn look-btn--main" onClick={onPlay}><Swords aria-hidden />{t('look.play', 'Play')}</button>
          </div>
        )}
      </div>

      {locked ? (
        <section className="look__locked" data-testid="themes-locked">
          <Lock aria-hidden />
          <h2>{t('look.lockedTitle', 'You are in a game')}</h2>
          <p>{t('look.lockedText', 'Your theme, board and pieces stay the same until the game is over. Come back here after it to change them.')}</p>
          <div className="look-inline">
            <button type="button" className="look-btn look-btn--main" onClick={onBackToGame}>{t('look.backToGame', 'Back to your game')}</button>
            {onEndGame && <button type="button" className="look-btn" onClick={onEndGame}>{t('look.endGame', 'End this game')}</button>}
          </div>
        </section>
      ) : (
        <section className="look__choices" aria-label={t('look.choices', 'Choices')}>
          <div role="tablist" aria-label={t('look.title', 'Themes')} className="look-tabs">
            {tabs.map(([id, label], i) => (
              <button key={id} ref={el => { tabRefs.current[id] = el; }} type="button" role="tab" id={`look-tab-${id}`} aria-selected={tab === id} aria-controls="look-panel" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)} onKeyDown={e => onTabKey(e, i)}>{label}</button>
            ))}
          </div>

          {/* One line that never moves the cards under it. */}
          <div className="look-notice" role="status">
            {trying ? (
              <>
                <span>{ent.status === 'signed-out'
                  ? t('look.tryingGuest', 'You are trying {{name}}. Sign in to buy it for {{price}}.', { name: nameOf(trying), price: `${themeItemFor(trying.id)?.price} ${CURRENCY}` })
                  : t('look.trying', 'You are trying {{name}}. It costs {{price}}.', { name: nameOf(trying), price: `${themeItemFor(trying.id)?.price} ${CURRENCY}` })}</span>
                <button type="button" className="look-link" onClick={onOpenShop}>{t('look.openShop', 'Open the shop')}</button>
                <button type="button" className="look-link" onClick={stopTrying}>{t('look.stopTrying', 'Stop trying it')}</button>
              </>
            ) : notice ? (
              <>
                <span>{notice}</span>
                {before && <button type="button" className="look-link" onClick={undo}><Undo2 aria-hidden />{t('look.undo', 'Undo')}</button>}
              </>
            ) : <span>{t('look.saved', 'Every choice is saved right away.')}</span>}
          </div>

          <div key={tab} role="tabpanel" id="look-panel" aria-labelledby={`look-tab-${tab}`} className="look-panel">
            {tab === 'themes' && (
              <div className="look-stack">
                {groups.map(([title, list], i) => (
                  <React.Fragment key={title}>
                    <div><h2 className="look-h">{title}</h2><div className="look-grid">{list.map(themeCard)}</div></div>
                    {i === 0 && (
                      <div>
                        <div className="look-headline">
                          <h2 className="look-h">{t('look.mine', 'Made by you')}</h2>
                          <button type="button" className="look-btn" onClick={() => setEditor({ theme: null })}><Plus aria-hidden />{t('look.make', 'Make a theme')}</button>
                          <button type="button" className="look-btn" onClick={() => setEditor({ theme: { ...theme, id: `custom-${Date.now()}`, name: `${nameOf(theme)} 2`, isCustom: true } })}><Copy aria-hidden />{t('look.copy', 'Start from {{name}}', { name: nameOf(theme) })}</button>
                        </div>
                        {mine.length ? (
                          <div className="look-grid">
                            {mine.map(x => (
                              <div key={x.id} className="look-mine">
                                {themeCard(x)}
                                <div className="look-mine__acts">
                                  {deleting === x.id ? (
                                    <>
                                      <button type="button" className="look-btn look-btn--danger" onClick={() => removeMine(x.id)}>{t('look.delete', 'Delete')}</button>
                                      <button type="button" className="look-btn" onClick={() => setDeleting(null)}>{t('look.keep', 'Keep')}</button>
                                    </>
                                  ) : (
                                    <>
                                      <button type="button" className="look-icon" aria-label={t('look.edit', 'Edit {{name}}', { name: x.name })} onClick={() => setEditor({ theme: x })}><Pencil aria-hidden /></button>
                                      <button type="button" className="look-icon" aria-label={t('look.duplicate', 'Copy {{name}}', { name: x.name })} onClick={() => setMine(saveCustomTheme({ ...x, id: `custom-${Date.now()}`, name: `${x.name} 2` }))}><Copy aria-hidden /></button>
                                      <button type="button" className="look-icon" aria-label={t('look.deleteNamed', 'Delete {{name}}', { name: x.name })} onClick={() => setDeleting(x.id)}><Trash2 aria-hidden /></button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : <p className="look-help">{t('look.mineEmpty', 'Pick your own colours for the app and the board.')}</p>}
                      </div>
                    )}
                  </React.Fragment>
                ))}
                <button type="button" className="look-btn" onClick={() => choose(nameOf(themeById(DEFAULT_THEME_ID)), () => ({ ...commitTheme(DEFAULT_THEME_ID), boardTheme: 'obsidian-blue', pieceTheme: 'obsidian' }))}><RotateCcw aria-hidden />{t('look.reset', 'Back to the Cheskys look')}</button>
              </div>
            )}
            {tab === 'boards' && (
              <div className="look-grid">
                {BOARD_THEMES.map(b => <LookCard key={b.id} id={b.id} name={cleanName(b.name)} on={board === b.id} onPick={() => choose(cleanName(b.name), () => ({ boardTheme: b.id }))}><BoardArt board={b.id} pieces={pieces} /></LookCard>)}
              </div>
            )}
            {tab === 'pieces' && (
              <div className="look-grid look-grid--wide">
                {PIECE_THEMES.map(p => <LookCard key={p.id} id={p.id} name={cleanName(p.name)} on={pieces === p.id} onPick={() => choose(cleanName(p.name), () => ({ pieceTheme: p.id }))}><PiecesArt board={board} pieces={p.id} /></LookCard>)}
              </div>
            )}
            {tab === 'rooms' && (
              <div className="look-stack">
                {!in3d && <p className="look-help">{t('look.roomsHelp', 'Pick a room and your board turns to 3D.')}</p>}
                <div className="look-grid look-grid--wide">
                  {ROOMS.map(([id, key, name]) => (
                    <LookCard key={id} id={id} name={t(key, name)} on={in3d && room === id} onNear={() => void preloadSpatialBoard()} onPick={() => choose(t(key, name), () => ({ spatialRoom: id, boardView: '3d' }))}>
                      <img className="look-fill" src={`${import.meta.env.BASE_URL}rooms/${id}.webp`} alt="" width={480} height={360} loading="lazy" />
                    </LookCard>
                  ))}
                </div>
                {in3d && (isWorldRoom(room) ? (
                  <Choice label={t('board.set', 'Board')} value={settings.spatialSet ?? 'mine'} onChange={set => choose(t('look.tabRooms', '3D rooms'), () => ({ spatialSet: set }))}
                    options={[['mine', t('board.setMine', 'My board and pieces')], ['world', t('board.setWorld', 'Made for this room')]] as const} />
                ) : (
                  <Choice label={t('board.light', 'Light')} value={settings.spatialLight ?? 'auto'} onChange={light => choose(t('board.light', 'Light'), () => ({ spatialLight: light }))}
                    options={[['auto', t('board.lightAuto', 'Auto')], ['day', t('board.lightDay', 'Day')], ['night', t('board.lightNight', 'Night')]] as const} />
                ))}
              </div>
            )}
            {tab === 'background' && <BackgroundPicker onNotice={setNotice} />}
          </div>
        </section>
      )}

      <CustomThemeModal isOpen={!!editor} initialTheme={editor?.theme ?? null} onClose={() => setEditor(null)} onThemeCreated={made => { setMine(getSavedCustomThemes()); choose(made.name, () => commitTheme(made)); }} />
    </div>
  );
};
