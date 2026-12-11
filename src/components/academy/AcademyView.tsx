import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, BrainCircuit, Check, Coins, Crown, Flame, GraduationCap, Lock, Mountain, ScrollText, ShoppingBag, Sun, Trophy, Wallet } from 'lucide-react';
import type { AppSettings } from '../../types/chess';
import { LEVELS, LESSONS, lessonById } from '../../academy/curriculum';
import { QUIZ_BANK } from '../../academy/quizBank';
import { pickQuiz } from '../../academy/grading';
import { allMastery, type ProgressState } from '../../academy/mastery';
import {
  CURRENCY, DEFAULT_INK, SHOP_CATEGORIES, SHOP_ITEMS, KURO_PACKS, PLAY_REWARD, DAILY_PLAY_CAP, formatPrice, isEquipCategory,
  levelReward, lessonReward, shopItem, type ShopCategory, type ShopItem,
} from '../../academy/economy';
import { PRESET_THEMES } from '../../utils/themePresets';
import { IDENTITIES } from '../../themes/registry';
import { ENTITLEMENTS_CHANGED } from '../../themes/useThemeEntitlements';
import { academyApi, AcademyApiError, loadLocalProgress, saveLocalProgress, type AcademyMode, type AcademySummary } from '../../academy/client';
import { achievementsFor } from '../../academy/achievements';
import { LessonPlayer } from './LessonPlayer';
import { QuizPlayer } from './QuizPlayer';

type Tab = 'path' | 'quiz' | 'shop' | 'wallet';
type View = { kind: 'home' } | { kind: 'lesson'; id: string } | { kind: 'quiz'; level: number; seed: number; ids: string[] };

const EMBLEMS: Record<string, React.ComponentType<{ className?: string }>> = { sun: Sun, mountain: Mountain, scroll: ScrollText, flame: Flame, crown: Crown };

interface AcademyViewProps {
  settings: AppSettings;
  onOpenCoach: () => void;
}

function progressFrom(summary: AcademySummary): ProgressState {
  return {
    lessons: summary.lessons,
    firstTry: summary.firstTry,
    correct: Object.fromEntries(summary.correct.map(id => [id, true])),
    levelsClaimed: Object.fromEntries(summary.mastery.filter(m => m.claimed).map(m => [String(m.level), true])),
  };
}

export const AcademyView: React.FC<AcademyViewProps> = ({ settings, onOpenCoach }) => {
  const [mode, setMode] = useState<AcademyMode | 'loading'>('loading');
  const [summary, setSummary] = useState<AcademySummary | null>(null);
  const [local, setLocal] = useState<ProgressState>(() => loadLocalProgress());
  const [tab, setTab] = useState<Tab>('path');
  const [view, setView] = useState<View>({ kind: 'home' });
  const [notice, setNotice] = useState<{ kind: 'right' | 'wrong'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await academyApi.me();
      setSummary(s);
      setMode('server');
    } catch (e) {
      setMode(e instanceof AcademyApiError && e.status === 401 ? 'guest' : 'offline');
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const earns = mode === 'server';
  const progress: ProgressState = earns && summary ? progressFrom(summary) : local;
  const mastery = useMemo(() => allMastery(progress), [progress]);
  const ink = (summary?.equipped.ink && shopItem(summary.equipped.ink)?.value) || DEFAULT_INK;
  const title = summary?.equipped.title ? shopItem(summary.equipped.title)?.value : undefined;
  const emblem = summary?.equipped.emblem ? shopItem(summary.equipped.emblem)?.value : undefined;
  const EmblemIcon = emblem ? EMBLEMS[emblem] : GraduationCap;
  const lessonsDone = LESSONS.filter(l => progress.lessons[l.id]).length;
  const nextLesson = LESSONS.find(l => !progress.lessons[l.id]);
  const achievements = achievementsFor(progress, summary?.owned.length ?? 0);

  const updateLocal = (fn: (p: ProgressState) => ProgressState) => setLocal(prev => { const next = fn(prev); saveLocalProgress(next); return next; });

  const completeLesson = async (lessonId: string, attempts: Record<string, string[]>) => {
    if (earns) {
      const r = await academyApi.completeLesson(lessonId, attempts);
      await refresh();
      return r.paid;
    }
    updateLocal(p => ({ ...p, lessons: { ...p.lessons, [lessonId]: p.lessons[lessonId] ?? Date.now() } }));
    return 0;
  };

  const answer = async (questionId: string, given: string, right: boolean) => {
    if (earns) {
      const r = await academyApi.answer(questionId, given);
      setSummary(s => s ? {
        ...s, kuro: r.kuro,
        firstTry: questionId in s.firstTry ? s.firstTry : { ...s.firstTry, [questionId]: r.right },
        correct: r.right && !s.correct.includes(questionId) ? [...s.correct, questionId] : s.correct,
      } : s);
      return r.paid;
    }
    updateLocal(p => ({
      ...p,
      firstTry: questionId in p.firstTry ? p.firstTry : { ...p.firstTry, [questionId]: right },
      correct: right ? { ...p.correct, [questionId]: true } : p.correct,
    }));
    return 0;
  };

  const act = async (key: string, run: () => Promise<string>) => {
    setBusy(key); setNotice(null);
    try { setNotice({ kind: 'right', text: await run() }); await refresh(); }
    catch (e) { setNotice({ kind: 'wrong', text: (e as Error).message }); }
    finally { setBusy(null); }
  };
  const claim = (level: number) => act(`claim-${level}`, async () => { const r = await academyApi.claimLevel(level); return r.paid ? `Level ${level} mastered: +${r.paid} ${CURRENCY}.` : 'Already claimed.'; });
  const buy = (item: ShopItem) => act(`buy-${item.id}`, async () => {
    await academyApi.buy(item.id);
    if (!isEquipCategory(item.category)) {
      window.dispatchEvent(new Event(ENTITLEMENTS_CHANGED));
      return `${item.name} is unlocked. Apply it from Settings → Themes${item.category === 'identity' ? ' (Identity styles)' : ''}.`;
    }
    return `${item.name} is yours.`;
  });
  const [topupOn, setTopupOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    academyApi.topupStatus().then(r => { if (alive) setTopupOn(!!r.enabled); }).catch(() => { if (alive) setTopupOn(false); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('topup');
    if (q === 'success') setNotice({ kind: 'right', text: `Payment received. Your ${CURRENCY} will show in the wallet in a moment.` });
    else if (q === 'cancelled') setNotice({ kind: 'wrong', text: 'Payment cancelled. Nothing was charged.' });
    if (q) { setTab('wallet'); const t = setTimeout(() => { refresh(); }, 2500); return () => clearTimeout(t); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const checkout = (packId: string) => act(`pack-${packId}`, async () => {
    const { url } = await academyApi.checkout(packId);
    window.location.assign(url);
    return 'Opening the secure payment page…';
  });
  const equip = (category: ShopCategory, id: string | null) => act(`equip-${category}`, async () => { await academyApi.equip(category, id); return id ? `${shopItem(id)?.name} equipped.` : 'Removed.'; });

  const startQuiz = (level: number) => {
    // The questions are fixed when the quiz starts, so answering does not reshuffle them.
    const seed = Date.now() & 0xffffffff;
    const ids = pickQuiz(QUIZ_BANK, level, seed, new Set(Object.keys(progress.correct))).map(q => q.id);
    setView({ kind: 'quiz', level, seed, ids });
    window.scrollTo?.({ top: 0 });
  };
  const openLesson = (id: string) => { setView({ kind: 'lesson', id }); window.scrollTo?.({ top: 0 }); };

  const shell = (children: React.ReactNode) => (
    <div className="academy relative z-10 w-full max-w-[1200px] mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-28 lg:pb-8" data-testid="academy">
      {children}
    </div>
  );

  if (view.kind === 'lesson') {
    const lesson = lessonById(view.id)!;
    const i = LESSONS.findIndex(l => l.id === lesson.id);
    return shell(
      <LessonPlayer
        lesson={lesson} settings={settings} ink={ink} done={!!progress.lessons[lesson.id]} earns={earns}
        onBack={() => setView({ kind: 'home' })}
        onComplete={attempts => completeLesson(lesson.id, attempts)}
        onNext={LESSONS[i + 1] ? () => openLesson(LESSONS[i + 1].id) : undefined}
      />,
    );
  }
  if (view.kind === 'quiz') {
    const qs = view.ids.map(id => QUIZ_BANK.find(q => q.id === id)!).filter(Boolean);
    return shell(
      <QuizPlayer
        key={view.seed}
        title={`Level ${view.level} quiz · ${LEVELS[view.level].title}`}
        questions={qs} settings={settings} ink={ink} earns={earns}
        onAnswer={(q, a, right) => answer(q.id, a, right)}
        onBack={() => setView({ kind: 'home' })}
        onRetry={() => startQuiz(view.level)}
      />,
    );
  }

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'path', label: 'Lessons', icon: BookOpen },
    { id: 'quiz', label: 'Quizzes', icon: Trophy },
    { id: 'shop', label: 'Shop', icon: ShoppingBag },
    { id: 'wallet', label: 'Wallet', icon: Wallet },
  ];

  return shell(
    <>
      {/* Masthead */}
      <header className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-4 items-end mb-5">
        <div>
          <div className="academy-kicker">CHESKYS Academy</div>
          <h1 className="academy-display text-4xl sm:text-5xl mt-1">Learn chess, level by level.</h1>
          <p className="academy-muted mt-2 max-w-2xl">Eleven levels from the board itself to master combinations. Every lesson has a guided demonstration, practice on the board in 2D or 3D, and a checkpoint; every level ends with a quiz.</p>
        </div>
        <div className="academy-surface p-4 min-w-[260px]" aria-label="Your Academy card">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-full grid place-items-center border border-[var(--ac-gold)] text-[var(--ac-gold)]"><EmblemIcon className="w-5 h-5" /></span>
            <div className="min-w-0">
              <div className="academy-display text-lg truncate">{title ?? 'Student'}</div>
              <div className="academy-muted text-xs">{lessonsDone} of {LESSONS.length} lessons · {mastery.filter(m => m.mastered).length} of {LEVELS.length} levels mastered</div>
            </div>
          </div>
          <hr className="academy-rule my-3" />
          {mode === 'server' && summary ? (
            <div className="flex items-baseline gap-2" data-testid="kuro-balance">
              <Coins className="w-4 h-4 text-[var(--ac-gold)] self-center" />
              <span className="academy-display text-2xl">{summary.kuro.toLocaleString()}</span>
              <span className="academy-kicker">{CURRENCY}</span>
            </div>
          ) : mode === 'loading' ? (
            <p className="academy-muted text-sm">Loading…</p>
          ) : mode === 'guest' ? (
            <p className="text-sm">Progress is saved on this device. <strong>Sign in to earn {CURRENCY}</strong> and spend it in the shop.</p>
          ) : (
            <p className="text-sm">{CURRENCY} is not available on this server right now. Your progress is saved on this device.</p>
          )}
        </div>
      </header>

      {notice && <p role="status" className={`academy-note ${notice.kind === 'right' ? 'academy-note--right' : 'academy-note--wrong'} text-sm mb-4`}>{notice.text}</p>}

      <div className="flex flex-wrap items-center gap-3 mb-5">
        {nextLesson && (
          <button type="button" className="academy-btn academy-btn--gold" onClick={() => openLesson(nextLesson.id)}>
            {lessonsDone ? 'Continue' : 'Start'}: {nextLesson.title}
          </button>
        )}
        <button type="button" className="academy-btn" onClick={onOpenCoach}><BrainCircuit className="w-4 h-4" /> Open the Coach</button>
      </div>

      <div role="tablist" aria-label="Academy sections" className="flex gap-1 border-b border-[var(--ac-steel)] mb-5 overflow-x-auto">
        {tabs.map(t => {
          const Icon = t.icon;
          return (
            <button key={t.id} type="button" role="tab" id={`academy-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`academy-panel-${t.id}`} className="academy-tab inline-flex items-center gap-1.5 whitespace-nowrap" onClick={() => setTab(t.id)}>
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'path' && (
        <section role="tabpanel" id="academy-panel-path" aria-labelledby="academy-tab-path" className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5 items-start">
          <ol className="flex flex-col gap-3">
            {LEVELS.map(level => {
              const m = mastery[level.n];
              return (
                <li key={level.n} className="academy-surface p-4" data-testid={`academy-level-${level.n}`}>
                  <div className="flex items-start gap-3">
                    <span className="academy-display text-3xl w-10 shrink-0 text-[var(--ac-gold)]">{level.n}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="academy-display text-xl">{level.title}</h2>
                        <span className="academy-chip capitalize">{level.difficulty}</span>
                        {m.mastered && <span className="academy-chip academy-chip--gold"><Check className="w-3 h-3" /> Mastered</span>}
                      </div>
                      <p className="academy-muted text-sm">{level.tagline}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <div className="academy-bar academy-bar--gold flex-1" role="progressbar" aria-label={`Level ${level.n} mastery`} aria-valuenow={m.score} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${m.score}%` }} /></div>
                        <span className="text-xs academy-muted w-10 text-right">{m.score}%</span>
                      </div>
                      <ul className="grid sm:grid-cols-3 gap-2 mt-3">
                        {level.lessons.map(l => (
                          <li key={l.id}>
                            <button type="button" className="academy-choice !py-2.5 text-sm flex items-center gap-2" onClick={() => openLesson(l.id)}>
                              {progress.lessons[l.id] ? <Check className="w-4 h-4 text-[var(--ac-turquoise)] shrink-0" /> : <BookOpen className="w-4 h-4 text-[var(--ac-muted)] shrink-0" />}
                              <span className="truncate">{l.title}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap items-center gap-2 mt-3 text-xs academy-muted">
                        <span>Quiz: {m.answered ? `${m.firstTryRight}/${m.answered} first-try correct` : 'not started'}</span>
                        <button type="button" className="academy-btn !min-h-[32px] !text-xs ml-auto" onClick={() => startQuiz(level.n)}>Take the quiz</button>
                        {earns && m.mastered && !m.claimed && (
                          <button type="button" className="academy-btn academy-btn--gold !min-h-[32px] !text-xs" disabled={busy === `claim-${level.n}`} onClick={() => claim(level.n)}>Claim +{levelReward(level.n)} {CURRENCY}</button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <aside className="flex flex-col gap-3">
            <div className="academy-surface p-4">
              <div className="academy-kicker mb-2">How mastery works</div>
              <p className="text-sm">A level is mastered when its lessons are complete and at least 80% of your <em>first</em> answers to ten or more of its quiz questions were right. Practice moves are checked move by move.</p>
              {earns && <p className="text-sm mt-2 academy-muted">Rewards: {lessonReward(0)}–{lessonReward(10)} {CURRENCY} per lesson, 1–4 per new correct answer (up to 150 a day), {levelReward(0)}–{levelReward(10)} per level.</p>}
            </div>
            <div className="academy-surface p-4">
              <div className="academy-kicker mb-2">Achievements</div>
              <ul className="space-y-2" data-testid="academy-achievements">
                {achievements.map(a => (
                  <li key={a.id} className={`flex items-start gap-2 text-sm ${a.earned ? '' : 'opacity-50'}`}>
                    {a.earned ? <Trophy className="w-4 h-4 text-[var(--ac-gold)] shrink-0 mt-0.5" /> : <Lock className="w-4 h-4 shrink-0 mt-0.5" />}
                    <span><strong>{a.name}</strong><span className="block academy-muted text-xs">{a.detail}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </section>
      )}

      {tab === 'quiz' && (
        <section role="tabpanel" id="academy-panel-quiz" aria-labelledby="academy-tab-quiz">
          <p className="academy-muted text-sm mb-3">{QUIZ_BANK.length} questions across six difficulties: multiple choice, true or false, find the square, play the move, and count. Each quiz asks ten, new questions first.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {LEVELS.map(level => {
              const m = mastery[level.n];
              const total = QUIZ_BANK.filter(q => q.level === level.n).length;
              return (
                <button key={level.n} type="button" className="academy-surface p-4 text-left hover:border-[var(--ac-blue)] focus-visible:outline-2 focus-visible:outline-[var(--ac-gold)]" onClick={() => startQuiz(level.n)}>
                  <div className="academy-kicker">Level {level.n}</div>
                  <div className="academy-display text-lg">{level.title}</div>
                  <div className="academy-muted text-xs mt-1">{total} questions · {m.answered} answered · {Math.round(m.accuracy * 100)}% first try</div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'shop' && (
        <section role="tabpanel" id="academy-panel-shop" aria-labelledby="academy-tab-shop" className="flex flex-col gap-6">
          {!earns && <p className="academy-note text-sm">{mode === 'guest' ? `Sign in to earn ${CURRENCY} and buy from the shop.` : `${CURRENCY} is not available on this server right now.`}</p>}
          {SHOP_CATEGORIES.map(cat => (
            <div key={cat.id}>
              <div className="flex items-baseline gap-3 mb-2">
                <h2 className="academy-display text-2xl">{cat.label}</h2>
                <span className="academy-muted text-sm">{cat.blurb}</span>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {SHOP_ITEMS.filter(i => i.category === cat.id).map(item => {
                  const owned = !!summary?.owned.includes(item.id);
                  const equipped = summary?.equipped[item.category] === item.id;
                  const locked = item.requiresLevel !== undefined && !mastery[item.requiresLevel].mastered;
                  const affordable = (summary?.kuro ?? 0) >= item.price;
                  const Emblem = item.category === 'emblem' ? EMBLEMS[item.value] : null;
                  return (
                    <div key={item.id} className="academy-surface p-4 flex flex-col gap-2" data-testid={`shop-${item.id}`}>
                      <div className="flex items-center gap-3">
                        {/* Preview */}
                        {item.category === 'theme' || item.category === 'identity' ? <ThemeSwatch id={item.value} />
                          : item.category === 'ink' ? <span className="w-10 h-10 rounded-[4px] border border-[var(--ac-mist)]" style={{ background: item.value }} aria-hidden />
                          : Emblem ? <span className="w-10 h-10 rounded-full grid place-items-center border border-[var(--ac-gold)] text-[var(--ac-gold)]"><Emblem className="w-5 h-5" /></span>
                          : <span className="academy-display text-base px-2 py-1 border border-[var(--ac-gold)] rounded-[4px] text-[var(--ac-gold)]">{item.value}</span>}
                        <div className="min-w-0">
                          <div className="font-semibold">{item.name}</div>
                          <div className="academy-muted text-xs">{item.description}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-auto pt-2">
                        <span className="academy-chip academy-chip--gold"><Coins className="w-3 h-3" /> {item.price}</span>
                        {locked && <span className="academy-chip"><Lock className="w-3 h-3" /> Master level {item.requiresLevel}</span>}
                        {owned && !isEquipCategory(item.category) ? (
                          <span className="academy-chip ml-auto"><Check className="w-3 h-3" /> Unlocked</span>
                        ) : owned ? (
                          <button type="button" className={`academy-btn ml-auto !min-h-[34px] ${equipped ? '' : 'academy-btn--primary'}`} disabled={!earns || busy === `equip-${item.category}`} onClick={() => isEquipCategory(item.category) && equip(item.category, equipped ? null : item.id)}>{equipped ? 'Unequip' : 'Equip'}</button>
                        ) : (
                          <button type="button" className="academy-btn academy-btn--gold ml-auto !min-h-[34px]" disabled={!earns || locked || !affordable || busy === `buy-${item.id}`} onClick={() => buy(item)}>Buy</button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === 'wallet' && (
        <section role="tabpanel" id="academy-panel-wallet" aria-labelledby="academy-tab-wallet" className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-5 items-start">
          {earns && summary ? (
            <>
              <div className="academy-surface p-4 flex flex-col gap-2">
                <div className="academy-kicker">Balance</div>
                <div className="academy-display text-4xl">{summary.kuro.toLocaleString()} <span className="text-base">{CURRENCY}</span></div>
                <dl className="grid grid-cols-2 gap-1 text-sm mt-2">
                  <dt className="academy-muted">Earned</dt><dd className="text-right">{summary.earned.toLocaleString()}</dd>
                  <dt className="academy-muted">Spent</dt><dd className="text-right">{summary.spent.toLocaleString()}</dd>
                  <dt className="academy-muted">Quiz pay left today</dt><dd className="text-right">{summary.dailyQuizLeft}</dd>
                </dl>
                <p className="academy-muted text-xs mt-2">{CURRENCY} is kept by the CHESKYS server: it is earned by completing lessons, answering quiz questions, mastering levels and playing rated online games (+{PLAY_REWARD.win} a win, +{PLAY_REWARD.draw} a draw, up to {DAILY_PLAY_CAP} a day), and spent in the shop.</p>
              </div>
              <div className="academy-surface p-4 flex flex-col gap-3 lg:col-start-1" data-testid="kuro-packs">
                <div className="academy-kicker">Get {CURRENCY}</div>
                {KURO_PACKS.map(p => (
                  <div key={p.id} className="flex items-center gap-2">
                    <Coins className="w-4 h-4 text-[var(--ac-gold)]" aria-hidden />
                    <span className="font-semibold">{p.kuro.toLocaleString()}</span>
                    <span className="academy-muted text-xs">{p.label}</span>
                    <button type="button" className="academy-btn academy-btn--gold ml-auto !min-h-[34px]" disabled={!topupOn || busy === `pack-${p.id}`} onClick={() => checkout(p.id)} data-testid={`buy-${p.id}`}>
                      {formatPrice(p.priceCents, p.currency)}
                    </button>
                  </div>
                ))}
                <p className="academy-muted text-xs">{topupOn ? 'Paid securely on Stripe. The KÛRO is added when Stripe confirms the payment.' : 'Buying with money is not switched on yet. You can still earn KÛRO by learning and playing.'}</p>
              </div>
              <div className="academy-surface p-4">
                <div className="academy-kicker mb-2">History</div>
                {summary.ledger.length === 0 ? <p className="academy-muted text-sm">Nothing yet. Complete a lesson to earn your first {CURRENCY}.</p> : (
                  <table className="w-full text-sm">
                    <caption className="sr-only">Recent {CURRENCY} changes</caption>
                    <thead><tr className="academy-muted text-xs text-left"><th className="font-normal pb-1">When</th><th className="font-normal pb-1">What</th><th className="font-normal pb-1 text-right">Amount</th><th className="font-normal pb-1 text-right">Balance</th></tr></thead>
                    <tbody>
                      {summary.ledger.map((e, i) => (
                        <tr key={`${e.at}-${i}`} className="border-t border-[var(--ac-steel)]">
                          <td className="py-1.5 academy-muted">{new Date(e.at).toLocaleDateString()}</td>
                          <td className="py-1.5">{describe(e.reason, e.ref)}</td>
                          <td className={`py-1.5 text-right ${e.kind === 'earn' ? 'text-[var(--ac-turquoise)]' : 'text-[var(--ac-rose)]'}`}>{e.kind === 'earn' ? '+' : '−'}{e.amount}</td>
                          <td className="py-1.5 text-right">{e.balance}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          ) : (
            <p className="academy-note text-sm lg:col-span-2">{mode === 'guest' ? `Sign in to keep a ${CURRENCY} wallet.` : `${CURRENCY} is not available on this server right now.`}</p>
          )}
        </section>
      )}
    </>,
  );
};

/** A theme's own colours, for the shop card. */
function ThemeSwatch({ id }: { id: string }) {
  const preset = PRESET_THEMES.find(t => t.id === id);
  const identity = IDENTITIES.find(i => i.id === id);
  const a = preset?.colors.appBg ?? identity?.swatches[0] ?? '#222';
  const b = preset?.colors.primary ?? identity?.swatches[4] ?? '#888';
  const c = preset?.colors.secondary ?? identity?.swatches[2] ?? '#555';
  return <span className="w-10 h-10 rounded-[4px] border border-[var(--ac-mist)] shrink-0" style={{ background: `linear-gradient(135deg, ${a} 50%, ${b} 50% 75%, ${c} 75%)` }} aria-hidden />;
}

function describe(reason: string, ref: string): string {
  if (reason === 'lesson') return `Lesson: ${lessonById(ref)?.title ?? ref}`;
  if (reason === 'level') return `Level ${ref.replace('level-', '')} mastered`;
  if (reason === 'purchase') return `Bought ${shopItem(ref)?.name ?? ref}`;
  if (reason === 'game') return 'Online game';
  if (reason === 'topup') return 'Bought with money';
  return 'Quiz answer';
}
