import type { ReactNode } from 'react';

/** Labelled form field. Lives at module level on purpose: a component declared inside another component's render
 *  gets a new identity every render, which makes React remount the <input> on each keystroke (focus is lost). */
export function Field({ label, hint, error, children, className = '' }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-xs font-medium text-red-600 dark:text-red-400" role="alert">{error}</span>
        : hint ? <span className="mt-1.5 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-white/10 dark:bg-ink-800 dark:shadow-none">
      <h2 className="font-display text-base font-bold">{title}</h2>
      {desc && <p className="mt-0.5 text-sm text-slate-500">{desc}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0"><h1 className="font-display text-2xl font-extrabold">{title}</h1>{sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}</div>
      {action}
    </div>
  );
}

export function Stat({ k, v, tone }: { k: string; v: string | number; tone?: 'gold' | 'up' | 'down' }) {
  const c = tone === 'gold' ? 'text-sun-600 dark:text-sun-400' : tone === 'up' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'down' ? 'text-rose-600 dark:text-rose-400' : '';
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-white/10 dark:bg-ink-800 dark:shadow-none">
      <p className="text-xs font-medium text-slate-500">{k}</p>
      <p className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${c}`}>{v}</p>
    </div>
  );
}

const TONES: Record<string, string> = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  red: 'bg-rose-100 text-rose-800 dark:bg-rose-400/15 dark:text-rose-300',
  blue: 'bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300',
  grey: 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300',
};
const STATUS_TONE: Record<string, string> = { active: 'green', successful: 'green', pending_approval: 'amber', pending: 'amber', paused: 'grey', draft: 'grey', expired: 'grey', rejected: 'red', cancelled: 'red', failed: 'red', completed: 'blue' };
export function Badge({ status, children }: { status: string; children?: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${TONES[STATUS_TONE[status] ?? 'grey']}`}>{children ?? status.replace('_', ' ')}</span>;
}

/** Gold pill used wherever an amount of money (UGX) is shown. */
export function Coins({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full bg-sun-500/15 px-2.5 py-0.5 text-sm font-bold tabular-nums text-sun-800 dark:text-sun-400 ${className}`}><span className="text-[0.7em] font-extrabold">UGX</span>{typeof children === 'number' ? children.toLocaleString('en-US') : children}</span>;
}

/** The balance card: the one memorable object in the app. Gold rings sit behind the figure. */
export function BalanceCard({ label, balance, sub, children }: { label: string; balance?: number; sub?: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1d1565] via-[#3a2cb8] to-[#6a35c9] p-5 text-white shadow-lift">
      <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full border-[18px] border-sun-500/25" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-4 -top-4 h-32 w-32 rounded-full border-[10px] border-white/10" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-10 h-40 w-40 rounded-full bg-brand-400/20 blur-2xl" />
      <p className="relative text-sm font-medium text-white/75">{label}</p>
      <p className="relative mt-1.5 flex items-baseline gap-2 font-display text-[2.75rem] font-extrabold leading-none tabular-nums">
        <span className="text-lg font-bold text-sun-400">UGX</span>{balance === undefined ? '—' : balance.toLocaleString('en-US')}
      </p>
      {sub && <p className="relative mt-2 text-sm text-white/75">{sub}</p>}
      {children && <div className="relative mt-4 flex flex-wrap gap-2">{children}</div>}
    </section>
  );
}
