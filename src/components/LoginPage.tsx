import React, { useState, useEffect } from 'react';
import { BrandBanner, Wordmark } from '../brand/Brand';
import { avatarSrc } from '../utils/avatar';
import { useAuth } from '../context/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Lock, Mail, Eye, EyeOff, UserPlus, ArrowRight, User, X,
  ShieldCheck, Zap, ChevronLeft, CheckCircle2, AlertCircle, Smartphone, MessageSquareText
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { UsernamePicker } from './social/UsernamePicker';

interface LoginPageProps {
  onSuccess?: () => void;
  onCancel?: () => void;
  onNavigateHome?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess, onCancel, onNavigateHome }) => {
  const { 
    profile, signInWithGoogle, signInWithApple, signInWithEmail,
    signUpWithEmail, signInAsGuest, sendPasswordReset, signOut,
    sendPhoneCode, confirmPhoneCode, authError, clearAuthError, needsUsername
  } = useAuth();
  
  const { t } = useTranslation();
  
  const [screen, setScreen] = useState<'landing' | 'auth'>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  
  // Inputs
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  
  // Phone
  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  
  // State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Errors from a Google redirect sign-in arrive after the page reloads.
  useEffect(() => {
    if (authError) {
      setError(authError);
      clearAuthError();
    }
  }, [authError, clearAuthError]);

  useEffect(() => {
    const savedEmail = localStorage.getItem('chess_saved_email');
    if (savedEmail) {
      setEmail(savedEmail);
      setScreen('auth');
      setAuthMode('login');
    }
  }, []);

  // After signing in, new players first choose a username; everyone else moves on.
  const [pendingNav, setPendingNav] = useState(false);
  const finish = () => {
    if (onSuccess) onSuccess();
    else if (onNavigateHome) onNavigateHome();
  };
  const handleSuccess = async (message: string) => {
    setSuccess(message);
    setPendingNav(true);
  };
  const choosingUsername = !!profile && !profile.isGuest && needsUsername;
  useEffect(() => {
    if (!pendingNav || !profile || choosingUsername) return;
    const t = setTimeout(finish, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingNav, profile, choosingUsername]);

  const handleGuest = async () => {
    setError(null); setLoading(true);
    try {
      await signInAsGuest();
      await handleSuccess('Welcome, Guest!');
    } catch (err: any) {
      setError(err.message); setLoading(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setError(null); setLoading(true);
    try {
      if (provider === 'google') await signInWithGoogle();
      if (provider === 'apple') await signInWithApple();
      await handleSuccess(`Signed in with ${provider === 'google' ? 'Google' : 'Apple'}`);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') setError(err.message);
      setLoading(false);
    }
  };

  const handlePhoneAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setLoading(true);
    try {
      if (!codeSent) {
        await sendPhoneCode(phoneNumber, 'phone-recaptcha');
        setCodeSent(true);
        setSuccess('Code sent. Check your SMS messages.');
        setLoading(false);
      } else {
        await confirmPhoneCode(phoneCode);
        await handleSuccess('Signed in with your phone number.');
      }
    } catch (err: any) {
      setSuccess(null);
      setError(err.message);
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setLoading(true);
    
    try {
      if (authMode === 'forgot') {
        await sendPasswordReset(email);
        setSuccess('Password reset link sent.');
        setTimeout(() => setAuthMode('login'), 3000);
        setLoading(false);
        return;
      }

      if (authMode === 'signup') {
        if (password !== confirmPassword) throw new Error('Passwords do not match');
        if (password.length < 8) throw new Error('Password must be at least 8 characters');
        await signUpWithEmail(email, password, displayName || undefined);
        if (rememberMe) localStorage.setItem('chess_saved_email', email);
        await handleSuccess('Account created successfully!');
      } else {
        await signInWithEmail(email, password);
        if (rememberMe) localStorage.setItem('chess_saved_email', email);
        else localStorage.removeItem('chess_saved_email');
        await handleSuccess('Successfully signed in.');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
      setLoading(false);
    }
  };

  return (
    <div className="w-full flex justify-center px-4 pt-4 pb-28 lg:pb-10 lg:pt-10 text-[var(--ds-text)]" data-testid="login-page">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-md bg-[var(--ds-surface)] border border-[var(--ds-border-strong)] rounded-3xl p-5 md:p-7 shadow-[var(--ds-shadow-lg)]"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ds-text-3)]">Sign in</span>
          {onCancel && (
            <button type="button" onClick={onCancel} aria-label="Close" className="w-9 h-9 -me-1 grid place-items-center rounded-full text-[var(--ds-text-2)] hover:text-[var(--ds-text)] hover:bg-[var(--ds-fill-hover)] transition-colors">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="flex flex-col items-center mb-6">
          <div className="login-banner w-full"><BrandBanner eager className="rounded-2xl border border-[var(--ds-border)] mb-4" /></div>
          <h1 className="text-2xl font-black text-[var(--ds-text)] tracking-tight flex items-center gap-2">
            <Wordmark /> <span className="text-[var(--ds-accent-text)]">PRO</span>
          </h1>
          <p className="text-xs text-[var(--ds-text-3)] mt-1 tracking-[0.18em] uppercase">Play · Compete · Strategize</p>
        </div>

        
        {profile && (
          <div className="mb-6 p-4 rounded-2xl bg-[var(--ds-fill)] border border-[var(--ds-border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img src={avatarSrc(profile.photoURL, profile.displayName)} alt="Profile" className="w-10 h-10 rounded-xl object-cover border border-[var(--ds-border-strong)]" referrerPolicy="no-referrer" />
              <div className="truncate">
                <div className="text-sm font-bold text-[var(--ds-text)] truncate">{profile.displayName} {profile.flag}</div>
                <div className="text-[10px] text-[var(--ds-accent-text)] font-mono">{profile.username ? `@${profile.username} · ` : ''}Rating: {profile.elo}</div>
              </div>
            </div>
            <button onClick={async () => { await signOut(); if (onNavigateHome) onNavigateHome(); }} className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-lg text-xs font-bold transition-colors whitespace-nowrap">
              Sign Out
            </button>
          </div>
        )}
        {error && (
          <div className="mb-6 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}
        
        {success && (
          <div className="mb-6 p-3 rounded-xl bg-[var(--ds-accent-soft)] border border-[var(--ds-border)] text-[var(--ds-success-text)] text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {success}
          </div>
        )}

        <AnimatePresence mode="wait">
          {choosingUsername ? (
            <motion.div key="username" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-3">
              <div>
                <h2 className="text-lg font-black text-[var(--ds-text)]">Choose your username</h2>
                <p className="text-xs text-[var(--ds-text-2)] mt-1">This is how friends find you and add you. Only one player can have each name.</p>
              </div>
              <UsernamePicker autoFocus saveLabel="Continue" onDone={name => { setSuccess(`Welcome, @${name}!`); setTimeout(finish, 800); }} />
            </motion.div>
          ) : screen === 'landing' ? (
            <motion.div key="landing" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="flex flex-col gap-4">
              <button
                onClick={() => handleOAuth('google')}
                disabled={loading}
                className="w-full py-3.5 bg-white hover:bg-slate-100 border border-[var(--ds-border-strong)] rounded-xl text-slate-900 font-black transition-all flex items-center justify-center gap-3 disabled:opacity-50"
              >
                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="" /> Continue with Google
              </button>
              <p className="text-[11px] text-[var(--ds-text-2)] text-center -mt-1">New accounts are created with Google. Your Google account keeps your rating, friends and chats safe.</p>

              <div className="flex items-center gap-4 py-1">
                <div className="h-px bg-[var(--ds-border-strong)] flex-1" />
                <span className="text-xs font-bold text-[var(--ds-text-3)] uppercase tracking-widest">Or</span>
                <div className="h-px bg-[var(--ds-border-strong)] flex-1" />
              </div>

              <button
                onClick={handleGuest}
                disabled={loading}
                className="w-full py-3.5 bg-[var(--ds-fill)] hover:bg-[var(--ds-fill-hover)] border border-[var(--ds-border-strong)] rounded-xl text-[var(--ds-text)] font-bold transition-all flex items-center justify-center gap-3 disabled:opacity-50"
              >
                <Zap className="w-5 h-5 text-[var(--ds-accent-ink,var(--ds-accent))]" /> Play as Guest
              </button>
              <p className="text-[11px] text-[var(--ds-text-3)] text-center -mt-1">Guests can play the bots and other people online. Friends and the leaderboard need a Google account.</p>

              <button
                onClick={() => { setAuthMode('login'); setScreen('auth'); setError(null); }}
                disabled={loading}
                className="text-xs font-bold text-[var(--ds-accent-text)] hover:text-[var(--ds-text)] transition-colors disabled:opacity-50 py-1"
              >
                Already have an email or phone account? Sign in
              </button>
            </motion.div>
          ) : (
            <motion.div key="auth" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <div className="flex items-center mb-6">
                <button onClick={() => setScreen('landing')} className="text-[var(--ds-text-2)] hover:text-[var(--ds-text)] me-3">
                  <ChevronLeft className="w-5 h-5" />
                </button>
                {method === 'phone' ? (
                  <span className="flex-1 text-sm font-bold text-[var(--ds-text)]">Sign in with phone</span>
                ) : (
                <span className="flex-1 text-sm font-bold text-[var(--ds-text)]">{authMode === 'forgot' ? 'Reset your password' : 'Sign in to your existing account'}</span>
                )}
              </div>

              <div className="flex bg-[var(--ds-fill)] border border-[var(--ds-border)] rounded-lg p-1 mb-4" role="tablist" aria-label="Sign-in method">
                <button type="button" role="tab" aria-selected={method === 'email'} onClick={() => { setMethod('email'); setError(null); setSuccess(null); }} className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 ${method === 'email' ? 'bg-[var(--ds-elevated)] text-[var(--ds-text)]' : 'text-[var(--ds-text-2)]'}`}>
                  <Mail className="w-3.5 h-3.5" /> Email
                </button>
                <button type="button" role="tab" aria-selected={method === 'phone'} onClick={() => { setMethod('phone'); setError(null); setSuccess(null); }} className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 ${method === 'phone' ? 'bg-[var(--ds-elevated)] text-[var(--ds-text)]' : 'text-[var(--ds-text-2)]'}`}>
                  <Smartphone className="w-3.5 h-3.5" /> Phone
                </button>
              </div>

              {method === 'phone' ? (
              <form onSubmit={handlePhoneAuth} className="space-y-4">
                <div className="relative">
                  <Smartphone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ds-text-3)]" />
                  <input type="tel" inputMode="tel" autoComplete="tel" value={phoneNumber} onChange={e => { setPhoneNumber(e.target.value); setCodeSent(false); }} disabled={codeSent && loading} className="w-full bg-[var(--ds-bg)] border border-[var(--ds-control-border)] rounded-xl py-3 pl-10 pr-4 text-[var(--ds-text)] text-sm placeholder:text-[var(--ds-text-3)] focus:outline-none focus:border-[var(--ds-focus)]" placeholder="+964 750 123 4567" aria-label="Phone number" required />
                </div>
                {codeSent && (
                  <div className="relative">
                    <MessageSquareText className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ds-text-3)]" />
                    <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={phoneCode} onChange={e => setPhoneCode(e.target.value.replace(/\D/g, ''))} className="w-full bg-[var(--ds-bg)] border border-[var(--ds-control-border)] rounded-xl py-3 pl-10 pr-4 text-[var(--ds-text)] text-sm tracking-[0.4em] font-mono placeholder:tracking-normal placeholder:font-sans placeholder:text-[var(--ds-text-3)] focus:outline-none focus:border-[var(--ds-focus)]" placeholder="6-digit code" aria-label="Verification code" required />
                  </div>
                )}
                <p className="text-[11px] text-[var(--ds-text-3)] px-1">Include your country code. Only for phone accounts that already exist; new players sign up with Google.</p>
                <button type="submit" disabled={loading || (codeSent && phoneCode.length < 6)} className="w-full py-3.5 bg-[var(--ds-accent)] hover:bg-[var(--ds-accent-hover)] text-[var(--ds-on-accent)] font-bold rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-50">
                  {loading ? 'Processing...' : codeSent ? 'Verify & Sign In' : 'Send Code'}
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
                {codeSent && (
                  <button type="button" disabled={loading} onClick={() => { setCodeSent(false); setPhoneCode(''); setSuccess(null); }} className="w-full text-xs font-bold text-[var(--ds-accent-text)] hover:text-[var(--ds-text)] disabled:opacity-50">
                    Change number or resend code
                  </button>
                )}
              </form>
              ) : (
              <form onSubmit={handleEmailAuth} className="space-y-4">
                {authMode === 'signup' && (
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ds-text-3)]" />
                    <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} className="w-full bg-[var(--ds-bg)] border border-[var(--ds-control-border)] rounded-xl py-3 pl-10 pr-4 text-[var(--ds-text)] text-sm placeholder:text-[var(--ds-text-3)] focus:outline-none focus:border-[var(--ds-focus)]" placeholder="Display Name" required />
                  </div>
                )}
                
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ds-text-3)]" />
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full bg-[var(--ds-bg)] border border-[var(--ds-control-border)] rounded-xl py-3 pl-10 pr-4 text-[var(--ds-text)] text-sm placeholder:text-[var(--ds-text-3)] focus:outline-none focus:border-[var(--ds-focus)]" placeholder="Email Address" required />
                </div>

                {authMode !== 'forgot' && (
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ds-text-3)]" />
                    <input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} className="w-full bg-[var(--ds-bg)] border border-[var(--ds-control-border)] rounded-xl py-3 pl-10 pr-10 text-[var(--ds-text)] text-sm placeholder:text-[var(--ds-text-3)] focus:outline-none focus:border-[var(--ds-focus)]" placeholder="Password" required />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ds-text-3)] hover:text-[var(--ds-text)]">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                )}

                {authMode === 'signup' && (
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ds-text-3)]" />
                    <input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className="w-full bg-[var(--ds-bg)] border border-[var(--ds-control-border)] rounded-xl py-3 pl-10 pr-4 text-[var(--ds-text)] text-sm placeholder:text-[var(--ds-text-3)] focus:outline-none focus:border-[var(--ds-focus)]" placeholder="Confirm Password" required />
                  </div>
                )}

                {authMode === 'login' && (
                  <div className="flex justify-between items-center px-1">
                    <label className="flex items-center gap-2 text-xs text-[var(--ds-text-2)] cursor-pointer">
                      <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} className="rounded accent-[var(--ds-accent)]" />
                      Remember me
                    </label>
                    <button type="button" onClick={() => setAuthMode('forgot')} className="text-xs font-bold text-[var(--ds-accent-text)] hover:text-[var(--ds-text)]">
                      Forgot Password?
                    </button>
                  </div>
                )}

                <button type="submit" disabled={loading} className="w-full py-3.5 bg-[var(--ds-accent)] hover:bg-[var(--ds-accent-hover)] text-[var(--ds-on-accent)] font-bold rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-50">
                  {loading ? 'Processing...' : authMode === 'login' ? 'Sign In' : authMode === 'signup' ? 'Create Account' : 'Reset Password'}
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {/* Invisible reCAPTCHA required by Firebase phone sign-in. */}
        <div id="phone-recaptcha" />

        <p className="mt-6 text-[11px] leading-relaxed text-[var(--ds-text-3)] text-center" data-testid="login-legal">
          For players 13 and over. By signing in you agree to the{' '}
          <a href="/terms/" target="_blank" rel="noopener" className="underline text-[var(--ds-text-2)] hover:text-[var(--ds-text)]">Terms of Service</a>
          {' '}and the{' '}
          <a href="/privacy/" target="_blank" rel="noopener" className="underline text-[var(--ds-text-2)] hover:text-[var(--ds-text)]">Privacy Policy</a>.
        </p>
      </motion.div>
    </div>
  );
};
