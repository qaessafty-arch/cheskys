import { useState, type FormEvent } from 'react';
import type { Session } from '../adapters/session';
import { Button } from '../design/Button';
import { Notice } from '../design/states';

const field = 'min-h-11 w-full rounded-md border border-border-strong bg-background px-3 text-base text-text-primary';

export function Identity({ session }: { session: Session }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    session.clearError();
    try { await action(); }
    catch (e) { setProblem(e instanceof Error ? e.message : 'That did not work. Try again.'); }
    finally { setBusy(false); }
  };

  if (session.loading) return <Notice title="Checking your sign-in…" />;
  if (session.signedIn) {
    return (
      <Notice title={session.name ?? 'Signed in'}>
        <p>{session.isGuest ? 'You are playing as a guest.' : 'You are signed in with your Cheskys account.'}</p>
        <p><a href="/profile" className="inline-flex min-h-11 items-center font-semibold text-accent-text">Open your full profile in the current app</a></p>
        <Button look="secondary" disabled={busy} onClick={() => run(session.signOut)}>Sign out</Button>
      </Notice>
    );
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => session.signInWithEmail(email, password)); };
  return (
    <Notice title="Sign in">
      {(problem || session.error) && <p role="alert" className="text-danger">{problem || session.error}</p>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy} onClick={() => run(session.signInWithGoogle)}>Continue with Google</Button>
        <Button look="secondary" disabled={busy} onClick={() => run(session.signInAsGuest)}>Play as guest</Button>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1"><span>Email</span>
          <input className={field} type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label className="block space-y-1"><span>Password</span>
          <input className={field} type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        <Button type="submit" look="secondary" disabled={busy}>Sign in with email</Button>
      </form>
      <p>New accounts, Apple and phone sign-in are in <a href="/login" className="inline-flex min-h-11 items-center font-semibold text-accent-text">the current app</a>.</p>
    </Notice>
  );
}
