import { useCallback, useEffect, useMemo, useState } from 'react';
import { AcademyApiError, academyApi, loadLocalProgress, saveLocalProgress } from '../../academy/client';
import { allMastery, type ProgressState } from '../../academy/mastery';
import { auth } from '../../utils/firebase';
import { establishSecureSession } from '../../utils/security';
import type { Session } from '../adapters/session';

const flags = (ids: string[]) => Object.fromEntries(ids.map(id => [id, true]));

async function load(): Promise<ProgressState> {
  const s = await academyApi.me();
  return { lessons: s.lessons, firstTry: s.firstTry, correct: flags(s.correct), levelsClaimed: flags(s.mastery.filter(m => m.claimed).map(m => String(m.level))) };
}

/**
 * Lessons done and quiz answers. For an account the server keeps them, checks every lesson and
 * answer itself and decides the coins. For a visitor they stay on this device, without coins.
 */
export function useProgress(session: Session) {
  const [state, setState] = useState<ProgressState>(loadLocalProgress);
  const [where, setWhere] = useState<'loading' | 'account' | 'device' | 'failed'>('loading');
  const account = session.signedIn && !session.isGuest;

  const refresh = useCallback(async () => {
    if (!account) { setState(loadLocalProgress()); setWhere('device'); return; }
    try {
      const s = await load().catch(async e => {
        // The server's own sign-in may be a moment behind the browser's, or have run out.
        if (!(e instanceof AcademyApiError) || e.status !== 401 || !auth.currentUser) throw e;
        await establishSecureSession(await auth.currentUser.getIdToken());
        return load();
      });
      setState(s); setWhere('account');
    } catch { setWhere('failed'); }
  }, [account, session.uid]);
  useEffect(() => { if (!session.loading) { setWhere('loading'); void refresh(); } }, [refresh, session.loading]);

  const keep = (change: (p: ProgressState) => ProgressState) => setState(p => {
    const next = change(p);
    if (!account) saveLocalProgress(next);
    return next;
  });

  return {
    state, where, refresh,
    mastery: useMemo(() => allMastery(state), [state]),
    /** Coins paid. The server plays the moves again before it pays. */
    finishLesson: async (id: string, moves: Record<string, string[]>) => {
      const paid = account ? (await academyApi.completeLesson(id, moves)).paid : 0;
      keep(p => ({ ...p, lessons: { ...p.lessons, [id]: p.lessons[id] ?? Date.now() } }));
      return paid;
    },
    answer: async (id: string, given: string, right: boolean) => {
      const r = account ? await academyApi.answer(id, given) : { right, paid: 0 };
      keep(p => ({ ...p, firstTry: id in p.firstTry ? p.firstTry : { ...p.firstTry, [id]: r.right }, correct: r.right ? { ...p.correct, [id]: true } : p.correct }));
      return r.paid;
    },
    claim: async (level: number) => {
      const { paid } = await academyApi.claimLevel(level);
      setState(p => ({ ...p, levelsClaimed: { ...p.levelsClaimed, [level]: true } }));
      return paid;
    },
  };
}
export type Progress = ReturnType<typeof useProgress>;
