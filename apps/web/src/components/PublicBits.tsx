import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Arrow, Check, Cross } from './Icons';

export const Close = () => (<svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>);

/** Slow-turning orbit rings: the brand's signature background motif. Decorative, hidden from assistive tech. */
export function Orbit({ className = '' }: { className?: string }) {
  return (
    <svg className={`pointer-events-none absolute text-ink/10 dark:text-white/10 ${className}`} viewBox="0 0 600 600" fill="none" aria-hidden="true">
      <g className="origin-center animate-orbit" style={{ transformOrigin: '300px 300px' }}>
        {[120, 190, 260, 330].map((r, i) => <ellipse key={r} cx="300" cy="300" rx={r} ry={r * 0.42} stroke="currentColor" strokeWidth="1.2" transform={`rotate(${-24 + i * 6} 300 300)`} />)}
        <circle cx="300" cy="108" r="6" fill="#ffb224" /><circle cx="520" cy="360" r="4" fill="#ff6a3d" /><circle cx="90" cy="330" r="4" fill="#6d5efc" />
      </g>
    </svg>
  );
}

export function Section({ id, eyebrow, title, intro, children, tone }: { id?: string; eyebrow?: string; title: string; intro?: ReactNode; children?: ReactNode; tone?: 'soft' }) {
  return (
    <section id={id} className={`relative py-16 sm:py-20 ${tone === 'soft' ? 'bg-paper-200/60 dark:bg-ink-800/50' : ''}`}>
      <div className="wrap">
        <div className="max-w-2xl">
          {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
          <h2 className="text-3xl font-extrabold sm:text-4xl">{title}</h2>
          {intro && <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">{intro}</p>}
        </div>
        {children && <div className="mt-10">{children}</div>}
      </div>
    </section>
  );
}

export function PageHero({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro: ReactNode; children?: ReactNode }) {
  return (
    <header className="relative overflow-hidden border-b border-ink/10 dark:border-white/10">
      <Orbit className="-right-40 -top-24 h-[520px] w-[520px] opacity-80" />
      <div className="wrap relative py-16 sm:py-24">
        <p className="eyebrow mb-3">{eyebrow}</p>
        <h1 className="max-w-3xl text-4xl font-extrabold sm:text-6xl">{title}</h1>
        <p className="mt-5 max-w-2xl text-lg text-slate-600 dark:text-slate-300">{intro}</p>
        {children && <div className="mt-8 flex flex-wrap gap-3">{children}</div>}
      </div>
    </header>
  );
}

export function CoinChip({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-sun-500/15 px-3 py-1 text-sm font-bold text-sun-800 dark:text-sun-400"><span aria-hidden="true" className="grid h-4 w-4 place-items-center rounded-full bg-sun-500 text-[9px] font-black text-ink">SC</span>{children}</span>;
}

export function CtaBand({ title, body, primary = { to: '/register', label: 'Create your free account' }, secondary }: { title: string; body: string; primary?: { to: string; label: string }; secondary?: { to: string; label: string } }) {
  return (
    <section className="wrap mt-4">
      <div className="relative overflow-hidden rounded-3xl bg-ink p-8 text-white sm:p-14 dark:bg-ink-700">
        <Orbit className="-right-32 -top-32 h-[460px] w-[460px] !text-white/15" />
        <div className="relative max-w-xl">
          <h2 className="text-3xl font-extrabold sm:text-4xl">{title}</h2>
          <p className="mt-3 text-slate-300">{body}</p>
          <div className="mt-6 flex flex-wrap gap-3"><Link to={primary.to} className="btn-primary">{primary.label}<Arrow /></Link>
            {secondary && <Link to={secondary.to} className="btn-ghost !border-white/25 text-white hover:!bg-white/10">{secondary.label}</Link>}</div>
        </div>
      </div>
    </section>
  );
}

export const Is = ({ yes, children }: { yes: boolean; children: ReactNode }) => (
  <li className="flex gap-3"><span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${yes ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'bg-red-500/15 text-red-700 dark:text-red-400'}`}>{yes ? <Check width="0.9em" height="0.9em" title="Yes" /> : <Cross width="0.9em" height="0.9em" title="No" />}</span><span>{children}</span></li>
);
