import { useState, type FormEvent, type ReactNode } from 'react';
import { FEATURES } from '../lib/features';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { input, btn as btnBase } from '../lib/ui';
import { Logo } from '../components/Logo';
import { takeNext } from '../lib/next';
import { useSeo } from '../seo/useSeo';

function Shell({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[34rem] -translate-x-1/2 rounded-full bg-brand-500/20 blur-3xl dark:bg-brand-500/25" />
      <main id="main" className="relative mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
        <Link to="/" className="mb-8 inline-block self-center" aria-label="VIRAL BOOST home"><Logo size={40} tagline /></Link>
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card dark:border-white/10 dark:bg-ink-800 dark:shadow-none">
          <h1 className="font-display text-2xl font-extrabold">{title}</h1>
          {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </main>
    </div>
  );
}
const btn = `w-full !py-3.5 ${btnBase}`;

/** Any characters work in a password. "Show" lets people check what they typed, which is what causes most failed sign-ins on a phone. */
function PasswordField({ label, placeholder, autoComplete }: { label: string; placeholder: string; autoComplete: 'new-password' | 'current-password' }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input aria-label={label} name="password" type={show ? 'text' : 'password'} required minLength={autoComplete === 'new-password' ? 6 : undefined} maxLength={256} placeholder={placeholder} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={`${input} !pr-16`} />
      <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show} className="absolute inset-y-0 right-3 text-xs font-bold text-brand-600 dark:text-brand-400">{show ? 'Hide' : 'Show'}</button>
    </div>
  );
}

function useForm(action: (f: FormData) => Promise<void>) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await action(new FormData(e.currentTarget)); }
    catch (err) { setError(err instanceof ApiError ? err.message : 'Network error'); }
    finally { setBusy(false); }
  };
  return { error, busy, submit };
}
const Err = ({ m }: { m: string }) => (m ? <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{m}</p> : null);

export function Login() {
  useSeo('/login');
  const nav = useNavigate(); const qc = useQueryClient();
  const f = useForm(async (d) => {
    await api('/auth/login', { body: { email: d.get('email'), password: d.get('password') } });
    await qc.invalidateQueries({ queryKey: ['me'] }); nav(takeNext() ?? '/dashboard');
  });
  return (
    <Shell title="Welcome back" sub="Sign in to stream, shop, hire and grow.">
      <form onSubmit={f.submit} className="space-y-3">
        <input aria-label="Email" name="email" type="email" required placeholder="Email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={input} />
        <PasswordField label="Password" placeholder="Password" autoComplete="current-password" />
        <Err m={f.error} />
        <button className={btn} disabled={f.busy}>{f.busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="mt-5 flex justify-between text-sm font-semibold text-brand-600 dark:text-brand-400"><Link to="/forgot-password" className="hover:underline">Forgot password?</Link><Link to="/register" className="hover:underline">Create account</Link></p>
    </Shell>
  );
}

export function Register() {
  useSeo('/register');
  const nav = useNavigate(); const qc = useQueryClient(); const [sp] = useSearchParams();
  const f = useForm(async (d) => {
    await api('/auth/register', { body: Object.fromEntries(d.entries()) });
    await qc.invalidateQueries({ queryKey: ['me'] }); nav(takeNext() ?? '/dashboard');
  });
  return (
    <Shell title="Create your account" sub="Free to join. One account per person: your email and phone number can only be used once.">
      <form onSubmit={f.submit} className="space-y-3">
        <input aria-label="Full name" name="fullName" required placeholder="Full name" autoComplete="name" className={input} />
        <input aria-label="Username" name="username" required maxLength={30} placeholder="Username (any name you like)" autoComplete="username" autoCapitalize="none" className={input} />
        <p className="-mt-1 text-xs text-slate-500">Letters, numbers, spaces, emoji, any language. If someone already has the name, we add a few numbers for you.</p>
        <input aria-label="Email" name="email" type="email" required placeholder="Email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={input} />
        <PasswordField label="Password (6 or more characters)" placeholder="Password (6+ characters, anything you like)" autoComplete="new-password" />
        <input aria-label="Country code (UG)" name="country" required maxLength={2} defaultValue="UG" placeholder="Country code (UG)" className={input} />
        <input aria-label="Phone number" name="phone" type="tel" inputMode="tel" required placeholder="Phone number, e.g. 0771234567" autoComplete="tel" className={input} />
        {FEATURES.socialPromos && <input aria-label="Referral code (optional)" name="referralCode" defaultValue={sp.get('ref') ?? ''} placeholder="Referral code (optional)" className={input} />}
        <select aria-label="Account type" name="accountType" className={input} defaultValue="user">
          <option value="user">Personal</option><option value="creator">Creator</option>
          <option value="business">Business</option><option value="advertiser">Advertiser</option>
        </select>
        <Err m={f.error} />
        <button className={btn} disabled={f.busy}>{f.busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-500">Have an account? <Link to="/login" className="font-semibold text-brand-600 hover:underline dark:text-brand-400">Sign in</Link></p>
    </Shell>
  );
}

export function VerifyEmail() {
  useSeo('/verify-email', { noindex: true, title: 'Verify your email' });
  const [sp] = useSearchParams(); const qc = useQueryClient();
  const [state, setState] = useState<'idle' | 'ok' | 'err'>('idle'); const [msg, setMsg] = useState('');
  const run = async () => {
    try { await api('/auth/verify-email', { body: { token: sp.get('token') } }); setState('ok'); qc.invalidateQueries({ queryKey: ['me'] }); }
    catch (e) { setState('err'); setMsg(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <Shell title="Verify your email">
      {state === 'ok' ? <p>Email verified. <Link to="/dashboard" className="underline">Go to dashboard</Link></p> : (
        <><button onClick={run} className={btn}>Confirm my email</button><Err m={state === 'err' ? msg : ''} /></>
      )}
    </Shell>
  );
}

export function ForgotPassword() {
  useSeo('/forgot-password', { noindex: true, title: 'Reset password' });
  const [done, setDone] = useState('');
  const f = useForm(async (d) => { const r = await api<{ message: string }>('/auth/forgot-password', { body: { email: d.get('email') } }); setDone(r.message); });
  return (
    <Shell title="Reset password">
      {done ? <p>{done}</p> : (
        <form onSubmit={f.submit} className="space-y-3">
          <input aria-label="Email" name="email" type="email" required placeholder="Email" className={input} />
          <Err m={f.error} /><button className={btn} disabled={f.busy}>Send reset link</button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPassword() {
  useSeo('/reset-password', { noindex: true, title: 'Choose a new password' });
  const [sp] = useSearchParams(); const nav = useNavigate();
  const f = useForm(async (d) => { await api('/auth/reset-password', { body: { token: sp.get('token'), password: d.get('password') } }); nav('/login'); });
  return (
    <Shell title="Choose a new password">
      <form onSubmit={f.submit} className="space-y-3">
        <PasswordField label="New password (6 or more characters)" placeholder="New password (6+ characters, anything you like)" autoComplete="new-password" />
        <Err m={f.error} /><button className={btn} disabled={f.busy}>Update password</button>
      </form>
    </Shell>
  );
}
