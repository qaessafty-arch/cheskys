import React, { useEffect } from 'react';
import { useDialogRef } from '../system/useDialogRef';
import { motion, AnimatePresence } from 'motion/react';
import { X, Crown, Gem, Heart, Sparkles, Check, ExternalLink, LogIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { PRO_PLANS, buildCheckoutUrl, formatPrice, yearlySavingsPercent } from '../config/pro';

interface ProModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Opens the sign-in page, so guests can sign in before paying. */
  onSignIn?: () => void;
}

/** Cheskys PRO supporter plans, paid through Stripe Payment Links. */
export const ProModal: React.FC<ProModalProps> = ({ isOpen, onClose, onSignIn }) => {
  const dialogRef = useDialogRef(onClose);
  const { t } = useTranslation();
  const { user, profile } = useAuth();
  const signedIn = !!user && !profile?.isGuest;
  const savings = yearlySavingsPercent();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const perks = [
    { icon: <Gem className="w-4 h-4 text-sky-300" />, text: t('pro.perkBadge', 'A PRO badge on your profile, added to your account after payment') },
    { icon: <Heart className="w-4 h-4 text-rose-400" />, text: t('pro.perkFree', 'Keeps every game, puzzle and lesson free and ad-free for all players') },
    { icon: <Sparkles className="w-4 h-4 text-amber-300" />, text: t('pro.perkBuild', 'Pays for new puzzles, lessons and Kurdish themes') },
  ];

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          ref={dialogRef} role="dialog"
          aria-modal="true"
          aria-labelledby="pro-modal-title"
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          onClick={e => e.stopPropagation()}
          className="relative w-full max-w-3xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-[#111827] border border-[#1F293D] rounded-2xl shadow-2xl"
        >
          {/* Header Banner */}
          <div className="relative px-6 pt-8 pb-6 bg-gradient-to-br from-[#1F293D] to-[#0B0F19] text-center">
            <button
              type="button"
              onClick={onClose}
              aria-label={t('pro.close', 'Close')}
              className="absolute top-4 right-4 p-2 bg-black/40 hover:bg-black/60 rounded-full text-slate-400 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
            <div className="mx-auto mb-3 w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
              <Crown className="w-6 h-6 text-amber-400" />
            </div>
            <h2 id="pro-modal-title" className="text-3xl font-black text-white tracking-tighter">
              {t('pro.title', 'Cheskys PRO')}
            </h2>
            <p className="mt-1 text-slate-400 text-sm max-w-md mx-auto">
              {t('pro.subtitle', 'Cheskys is free and made in Kurdistan. PRO supporters keep it that way.')}
            </p>
          </div>

          <div className="p-6 space-y-6">
            {/* What you get */}
            <ul className="space-y-2.5">
              {perks.map(perk => (
                <li key={perk.text} className="flex items-start gap-3 text-sm text-slate-300">
                  <span className="mt-0.5 shrink-0">{perk.icon}</span>
                  <span>{perk.text}</span>
                </li>
              ))}
            </ul>

            {/* Guests: sign in first so the badge can go on a real account */}
            {!signedIn && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <p className="text-xs text-amber-200">
                  {t('pro.signInFirst', 'Sign in with Google before paying, so the PRO badge goes on your account.')}
                </p>
                {onSignIn && (
                  <button
                    type="button"
                    onClick={() => { onClose(); onSignIn(); }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <LogIn className="w-3.5 h-3.5" /> {t('pro.signIn', 'Sign in')}
                  </button>
                )}
              </div>
            )}

            {/* Plans */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PRO_PLANS.map(plan => {
                const href = buildCheckoutUrl(plan.url, signedIn ? { uid: user?.uid, email: user?.email } : undefined);
                return (
                  <div
                    key={plan.id}
                    className={`relative flex flex-col p-4 rounded-2xl border ${
                      plan.highlight ? 'order-first sm:order-none bg-amber-500/[0.07] border-amber-500/60' : 'bg-white/[0.03] border-[#1F293D]'
                    }`}
                  >
                    {plan.highlight && savings > 0 && (
                      <span className="absolute -top-2.5 left-4 px-2 py-0.5 rounded-md bg-amber-500 text-black text-[10px] font-black uppercase tracking-wider">
                        {t('pro.save', 'Save {{percent}}%', { percent: savings })}
                      </span>
                    )}
                    <h3 className="text-sm font-bold text-white">{t(`pro.plan.${plan.id}`, plan.name)}</h3>
                    <p className="mt-2 text-white">
                      <span className="text-2xl font-black">{formatPrice(plan.price)}</span>{' '}
                      <span className="text-xs text-slate-400">{t(`pro.period.${plan.id}`, plan.period)}</span>
                    </p>
                    <p className="mt-1 mb-4 text-xs text-slate-400 flex-1">{t(`pro.desc.${plan.id}`, plan.description)}</p>
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                          plan.highlight ? 'bg-amber-500 hover:bg-amber-400 text-black' : 'bg-white/10 hover:bg-white/15 text-white border border-white/10'
                        }`}
                      >
                        <Check className="w-4 h-4" /> {t('pro.choose', 'Choose')} <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 rounded-xl text-sm font-bold bg-white/5 text-slate-500 border border-white/5 cursor-not-allowed"
                      >
                        {t('pro.comingSoon', 'Coming soon')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-500 text-center">
              {t('pro.footer', 'Payments are processed securely by Stripe. Prices in US dollars. Questions? Use Send Feedback in your profile.')}
            </p>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
