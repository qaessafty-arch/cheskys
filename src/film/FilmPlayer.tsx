/** Game Film, the player: works the film out, plays it, and saves it as a video on this device. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Download, Pause, Play, Share2, X } from 'lucide-react';
import { useDialogRef } from '../system/useDialogRef';
import { useSettings } from '../context/SettingsContext';
import { translateReason } from '../utils/resultReasons';
import { analyseFilm } from './analyse';
import { loadPieces, readStyle, renderSoundtrack, videoFormat } from './assets';
import { drawFilm, drawGraph, FILM_H, FILM_W, FilmStyle, FilmWords, PieceImages } from './draw';
import { Film, FilmMoment, MOMENT, PositionEval, readGame, Side, Winner } from './story';
import './film.css';

export interface FilmPlayerProps {
  pgn: string;
  winner: Winner;
  /** English reason as stored with the result; left out when it is not known. */
  reason?: string;
  playerColor: Side | null;
  onClose: () => void;
}

type Phase = 'working' | 'ready' | 'failed';
type Recording = { state: 'off' } | { state: 'on' } | { state: 'done'; file: File; url: string } | { state: 'error'; message: string };

/** Moves are written left to right inside right-to-left sentences. */
const ltr = (s: string) => `\u2066${s}\u2069`;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const FilmPlayer: React.FC<FilmPlayerProps> = ({ pgn, winner, reason, playerColor, onClose }) => {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const dialogRef = useDialogRef(onClose);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);

  const game = useMemo(() => readGame(pgn), [pgn]);
  const [phase, setPhase] = useState<Phase>(game ? 'working' : 'failed');
  const [progress, setProgress] = useState<{ evals: PositionEval[]; total: number }>({ evals: [], total: 1 });
  const [film, setFilm] = useState<Film | null>(null);
  const [style, setStyle] = useState<FilmStyle | null>(null);
  const [showNames, setShowNames] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [recording, setRecording] = useState<Recording>({ state: 'off' });

  const pieces = useRef<PieceImages>(new Map());
  const track = useRef<AudioBuffer | null>(null);
  const audio = useRef<{ ctx: AudioContext; source: AudioBufferSourceNode | null } | null>(null);
  const timeRef = useRef(0);
  const recorder = useRef<{ stop: (keep: boolean) => void } | null>(null);
  const fileUrl = useRef<string | null>(null);
  const format = useMemo(videoFormat, []);

  // Work the film out. Settings are read once: the film keeps the look it was opened with.
  useEffect(() => {
    if (!game) return;
    let cancelled = false;
    (async () => {
      const look = await readStyle(settings.boardTheme);
      if (cancelled) return;
      setStyle(look);
      const [made, images] = await Promise.all([
        analyseFilm(game, winner, playerColor, {
          isCancelled: () => cancelled,
          onProgress: (evals, total) => { if (!cancelled) setProgress({ evals, total }); },
        }),
        loadPieces(settings.pieceTheme, settings.whitePieceTheme, settings.blackPieceTheme),
      ]);
      if (cancelled || !made) return;
      pieces.current = images;
      track.current = await renderSoundtrack(made);
      if (cancelled) return;
      setFilm(made);
      setPhase('ready');
    })().catch(() => { if (!cancelled) setPhase('failed'); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, winner, playerColor]);

  const words = useMemo<FilmWords | null>(() => {
    if (!game) return null;
    const side = (s: Side) => {
      const name = s === 'w' ? game.white : game.black;
      if (showNames && name) return name;
      if (playerColor) return s === playerColor ? t('film.you', 'You') : t('film.opponent', 'Opponent');
      return s === 'w' ? t('film.white', 'White') : t('film.black', 'Black');
    };
    const bottom: Side = playerColor === 'b' ? 'b' : 'w';
    const even = winner === 'draw' || winner === null;
    const moves = Math.ceil(game.plies.length / 2);
    const who = (m: FilmMoment) => game.plies[m.ply].color;
    return {
      outcome: even ? (winner === null ? t('film.theEnd', 'The end') : t('result.draw', 'Draw'))
        : playerColor ? (winner === playerColor ? t('result.victory', 'Victory') : t('result.defeat', 'Defeat'))
        : winner === 'w' ? t('result.whiteWins', 'White wins') : t('result.blackWins', 'Black wins'),
      outcomeTone: even || !playerColor ? 'even' : winner === playerColor ? 'good' : 'bad',
      reason: reason ? translateReason(reason, t) : '',
      score: winner === 'w' ? '1–0' : winner === 'b' ? '0–1' : winner === 'draw' ? '½–½' : '',
      top: side(bottom === 'w' ? 'b' : 'w'),
      bottom: side(bottom),
      opening: game.opening,
      moves: t('film.moves', '{{count}} moves', { count: moves }),
      chances: playerColor ? t('film.yourChances', 'Your winning chances') : t('film.whiteChances', "White's winning chances"),
      momentTitle: m => m.kind === 'turning' ? t('film.turning', 'The turning point') : m.kind === 'swing' ? t('film.swing', 'The game swings') : t('film.only', 'The only move'),
      momentPlayed: m => playerColor === who(m) && !showNames
        ? t('film.youPlayed', 'You played {{move}}', { move: ltr(game.plies[m.ply].san) })
        : t('film.theyPlayed', '{{who}} played {{move}}', { who: side(who(m)), move: ltr(game.plies[m.ply].san) }),
      momentBetter: m => m.kind === 'only' ? t('film.othersLose', 'Every other move was much worse') : m.bestSan ? t('film.better', 'Better was {{move}}', { move: ltr(m.bestSan) }) : null,
      site: 'cheskys.online',
    };
  }, [game, showNames, playerColor, winner, reason, t]);

  const paint = useCallback((at: number) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && film && style && words) drawFilm(ctx, film, at, style, words, pieces.current, { still: reducedMotion() });
  }, [film, style, words]);

  useEffect(() => { paint(timeRef.current); }, [paint]);

  // While it is worked out, the player watches their game's graph being drawn.
  useEffect(() => {
    const ctx = graphRef.current?.getContext('2d');
    if (ctx && style && phase === 'working') drawGraph(ctx, progress.evals, progress.total, progress.evals.length - 1, style, { x: 0, y: 0, w: 960, h: 300 }, [], playerColor ?? 'w');
  }, [progress, style, phase, playerColor]);

  const stopSound = useCallback(() => {
    try { audio.current?.source?.stop(); } catch { /* already stopped */ }
    if (audio.current) audio.current.source = null;
  }, []);

  /** Starts the soundtrack from a time. `into` also receives it, for the recording. */
  const startSound = useCallback((from: number, into?: (ctx: AudioContext) => AudioNode) => {
    if (!track.current) return;
    try {
      audio.current ??= { ctx: new AudioContext(), source: null };
      const { ctx } = audio.current;
      void ctx.resume();
      stopSound();
      const source = ctx.createBufferSource();
      source.buffer = track.current;
      const speakers = ctx.createGain();
      speakers.gain.value = settings.sound ? settings.volume ?? 0.7 : 0;
      source.connect(speakers).connect(ctx.destination);
      if (into) source.connect(into(ctx));
      source.start(0, Math.min(from, track.current.duration));
      audio.current.source = source;
    } catch { /* plays silently */ }
  }, [settings.sound, settings.volume, stopSound]);

  // The clock
  useEffect(() => {
    if (!playing || !film) return;
    let raf = 0, shown = -1;
    const began = performance.now() - timeRef.current * 1000;
    const tick = (now: number) => {
      const at = Math.min(film.duration, Math.max(0, (now - began) / 1000));
      timeRef.current = at;
      paint(at);
      // the controls need far fewer updates than the picture
      if (Math.abs(at - shown) > 0.1) { shown = at; setTime(at); }
      if (at >= film.duration) { setTime(at); setPlaying(false); recorder.current?.stop(true); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, film, paint]);

  const play = useCallback(() => {
    if (!film) return;
    if (timeRef.current >= film.duration - 0.05) { timeRef.current = 0; setTime(0); }
    startSound(timeRef.current);
    setPlaying(true);
  }, [film, startSound]);
  const pause = useCallback(() => { setPlaying(false); stopSound(); }, [stopSound]);
  const seek = useCallback((to: number) => {
    timeRef.current = to;
    setTime(to);
    setPlaying(false);
    stopSound();
    paint(to);
  }, [paint, stopSound]);

  // Opening the film is asking to see it; with reduced motion it waits on its first frame.
  const started = useRef(false);
  useEffect(() => {
    if (phase !== 'ready' || !film || started.current) return;
    started.current = true;
    if (!reducedMotion()) play();
  }, [phase, film, play]);

  const forgetFile = useCallback(() => {
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    fileUrl.current = null;
  }, []);

  const record = () => {
    const canvas = canvasRef.current;
    if (!canvas || !film || !format) return;
    pause();
    forgetFile();
    timeRef.current = 0;
    setTime(0);
    paint(0);
    try {
      const stream = canvas.captureStream(30);
      startSound(0, ctx => {
        const out = ctx.createMediaStreamDestination();
        out.stream.getAudioTracks().forEach(a => stream.addTrack(a));
        return out;
      });
      const rec = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000 });
      const parts: Blob[] = [];
      let keepIt = false;
      rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach(a => a.stop());
        recorder.current = null;
        if (!keepIt) return;
        const file = new File(parts, `cheskys-film.${format.ext}`, { type: format.mime.split(';')[0] });
        if (!file.size) { setRecording({ state: 'error', message: t('film.saveFailed', 'The video could not be saved. Please try again.') }); return; }
        fileUrl.current = URL.createObjectURL(file);
        setRecording({ state: 'done', file, url: fileUrl.current });
      };
      recorder.current = { stop: keep => { keepIt = keep; if (rec.state !== 'inactive') rec.stop(); } };
      rec.start(1000);
      setRecording({ state: 'on' });
      setPlaying(true);
    } catch {
      recorder.current = null;
      stopSound();
      setRecording({ state: 'error', message: t('film.saveFailed', 'The video could not be saved. Please try again.') });
    }
  };
  const cancelRecording = useCallback((message?: string) => {
    recorder.current?.stop(false);
    pause();
    setRecording(message ? { state: 'error', message } : { state: 'off' });
  }, [pause]);

  // A hidden page stops drawing, which would leave a frozen video.
  useEffect(() => {
    const onHide = () => {
      if (!document.hidden) return;
      if (recorder.current) cancelRecording(t('film.keepOpen', 'Saving stopped because the page was hidden. Keep it open until the film ends.'));
      else pause();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [cancelRecording, pause, t]);

  useEffect(() => () => {
    recorder.current?.stop(false);
    forgetFile();
    try { audio.current?.source?.stop(); } catch { /* already stopped */ }
    void audio.current?.ctx.close().catch(() => {});
    audio.current = null;
  }, [forgetFile]);

  const canShare = recording.state === 'done' && !!navigator.share && !!navigator.canShare?.({ files: [recording.file] });
  const share = async () => {
    if (recording.state !== 'done') return;
    try { await navigator.share({ files: [recording.file], title: 'Cheskys' }); } catch { /* the player closed the share sheet */ }
  };

  const saving = recording.state === 'on';
  const stops = film ? film.segments.filter(s => s.kind === 'moment' || s.kind === 'finish') : [];
  const done = progress.evals.length;

  return createPortal(
    <div className="film" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="film-title">
      <header className="film__bar">
        <h2 id="film-title" className="film__title">{t('film.title', 'Your game film')}</h2>
        <button type="button" className="film__icon" onClick={onClose} aria-label={t('result.close', 'Close')}><X aria-hidden="true" /></button>
      </header>

      {phase === 'failed' && (
        <div className="film__wait" role="alert">
          <p>{game ? t('film.failed', 'The film could not be made. Please try again.') : t('film.tooShort', 'This game is too short for a film.')}</p>
          <button type="button" className="film__btn" onClick={onClose}>{t('result.close', 'Close')}</button>
        </div>
      )}

      {phase === 'working' && (
        <div className="film__wait" role="status" aria-label={t('film.working', 'Finding the moments that decided it')}>
          <canvas ref={graphRef} width={960} height={300} className="film__graph" aria-hidden="true" />
          <p className="film__lead">{t('film.working', 'Finding the moments that decided it')}</p>
          <p className="film__count" aria-hidden="true">{t('film.position', 'Position {{done}} of {{total}}', { done, total: progress.total })}</p>
        </div>
      )}

      {phase === 'ready' && film && (
        <div className="film__stage">
          <canvas
            ref={canvasRef} width={FILM_W} height={FILM_H} className="film__canvas" role="img"
            aria-label={`${words?.outcome}. ${film.moments.map(m => `${words?.momentTitle(m)}: ${words?.momentPlayed(m)}`).join('. ')}`}
            onClick={() => { if (!saving) (playing ? pause : play)(); }}
          />
          <div className="film__side">
            <div className="film__transport">
              <button type="button" className="film__icon film__icon--play" disabled={saving} onClick={playing ? pause : play} aria-label={playing ? t('film.pause', 'Pause') : t('film.play', 'Play')}>
                {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </button>
              <input
                type="range" className="film__scrub" min={0} max={film.duration} step={0.05} value={time} disabled={saving} dir="ltr"
                aria-label={t('film.scrub', 'Place in the film')} aria-valuetext={`${clock(time)} / ${clock(film.duration)}`}
                onChange={e => seek(Number(e.target.value))}
              />
              <bdi dir="ltr" className="film__clock">{clock(time)} / {clock(film.duration)}</bdi>
            </div>

            <ul className="film__stops">
              {stops.map(s => {
                if (s.kind !== 'moment' && s.kind !== 'finish') return null;
                const here = time >= s.start && time < s.start + s.dur;
                return (
                  <li key={s.ply}>
                    <button type="button" className="film__stop" disabled={saving} aria-current={here || undefined} onClick={() => seek(s.start + (s.kind === 'moment' ? MOMENT.lead + MOMENT.move + MOMENT.hold - 0.2 : s.dur - 0.2))}>
                      <bdi dir="ltr" className="film__move">{Math.floor(s.ply / 2) + 1}{film.game.plies[s.ply].color === 'w' ? '.' : '…'} {film.game.plies[s.ply].san}</bdi>
                      <span>{s.kind === 'moment' ? words?.momentTitle(s.moment) : t('film.lastMove', 'The last move')}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {(game?.white || game?.black) && (
              <label className="film__names">
                <input type="checkbox" checked={showNames} disabled={saving} onChange={e => { setShowNames(e.target.checked); if (recording.state === 'done') { forgetFile(); setRecording({ state: 'off' }); } }} />
                {t('film.showNames', 'Show player names')}
              </label>
            )}

            <div className="film__save" aria-live="polite">
              {!format ? <p className="film__note">{t('film.noSave', 'This browser cannot save video. The film still plays here.')}</p>
                : saving ? (
                  <>
                    <p className="film__note">{t('film.saving', 'Saving as it plays. Keep this page open.')}</p>
                    <button type="button" className="film__btn" onClick={() => cancelRecording()}>{t('film.stopSaving', 'Stop')}</button>
                  </>
                ) : recording.state === 'done' ? (
                  <>
                    {canShare && <button type="button" className="film__btn film__btn--main" onClick={share}><Share2 aria-hidden="true" /> {t('film.share', 'Share the video')}</button>}
                    <a className={`film__btn ${canShare ? '' : 'film__btn--main'}`} href={recording.url} download={recording.file.name}><Download aria-hidden="true" /> {t('film.download', 'Download')} <bdi dir="ltr">({(recording.file.size / 1e6).toFixed(1)} MB)</bdi></a>
                  </>
                ) : (
                  <>
                    {recording.state === 'error' && <p className="film__note film__note--bad">{recording.message}</p>}
                    <button type="button" className="film__btn film__btn--main" onClick={record}><Download aria-hidden="true" /> {t('film.save', 'Save as video')}</button>
                  </>
                )}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
};
