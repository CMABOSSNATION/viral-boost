import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { ModuleCard } from '../components/Modules';
import { CreateSheet } from '../components/CreateSheet';
import { Arrow, Bolt, Crown, Docs, Gear, Plus, Chat, Wallet } from '../components/Icons';

const QUICK = [
  { to: '/my-documents', label: 'Docs', Icon: Docs }, { to: '/sms', label: 'Bulk SMS', Icon: Chat },
  { to: '/wallet', label: 'Wallet', Icon: Wallet }, { to: '/settings', label: 'Settings', Icon: Gear },
];
const tile = 'flex flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-1 py-3 text-[12px] font-medium text-slate-200 transition hover:border-brand-500/50 hover:bg-white/[0.08]';

function RocketArt() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" aria-hidden="true" focusable="false">
      <defs><linearGradient id="rk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c4b5fd" /><stop offset="1" stopColor="#8b5cf6" /></linearGradient></defs>
      <path d="M36 6c10 5 16 14 15 26l-9 9-14-14z" fill="url(#rk)" /><circle cx="39" cy="22" r="4.5" fill="#1b1245" stroke="#fff" strokeWidth="2" />
      <path d="M22 27l-10 4-4 10 12-2zM37 42l-4 12 10-4 4-10z" fill="#ff8a3d" /><path d="M14 50c2 4 4 6 8 8-3-6-2-10 0-12z" fill="#ffc24d" />
    </svg>
  );
}

export default function Dashboard() {
  const me = useMe().data; const [create, setCreate] = useState(false);
  const sub = useQuery({ queryKey: ['subscription'], queryFn: () => api<{ current: { plan: string } }>('/subscriptions/me') });
  const resend = () => api('/auth/resend-verification', { method: 'POST', body: {} });
  const plan = sub.data?.current.plan ?? 'Free';
  return (
    <div className="space-y-3.5 px-3 sm:px-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-2xl font-bold leading-none text-brand-400 sm:text-3xl">Welcome back</p>
          <h1 className="mt-1 truncate font-display text-[2.4rem] font-extrabold leading-tight text-white sm:text-5xl">{me?.fullName.split(' ')[0]} <span aria-hidden="true">👋</span></h1>
        </div>
        <Link to="/plans" className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-brand-500/60 bg-brand-700/30 px-3.5 py-2 text-sm font-bold text-white transition hover:bg-brand-700/50">
          <Crown width="1.3em" height="1.3em" className="text-amber-400" />{plan.replace(/ plan$/i, '')} plan</Link>
      </div>

      {me && !me.emailVerified && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-sm text-amber-100">
          <span>Verify your email to pay, sell and post.</span><button onClick={resend} className="shrink-0 font-semibold underline">Resend link</button>
        </div>
      )}

      <ModuleCard tone="music" to="/music" title="Music" text="Trending this week. Free to stream and download." />
      <ModuleCard tone="gigs" to="/gigs-home" title="Gigs & services" text="Post what you need, get offers, pay safely." />
      <ModuleCard tone="market" to="/market" title="Marketplace" text="Buy and sell anything online." />
      <ModuleCard tone="promote" to="/promote" title="Promote" text="Grow your audience and reach more people." />

      <section aria-labelledby="quick">
        <h2 id="quick" className="mb-2 mt-1 flex items-center gap-2 font-display text-xl font-bold text-brand-400"><Bolt width="1.3em" height="1.3em" className="text-amber-400" />Quick Access</h2>
        <div className="grid grid-cols-5 gap-2">
          {QUICK.slice(0, 2).map(({ to, label, Icon }) => <Link key={to} to={to} className={tile}><Icon width="1.5em" height="1.5em" />{label}</Link>)}
          <button type="button" onClick={() => setCreate(true)} className={tile}><span className="grid h-6 w-6 place-items-center rounded-full bg-brand-500 text-white"><Plus width="1em" height="1em" strokeWidth={2.4} /></span>Create</button>
          {QUICK.slice(2).map(({ to, label, Icon }) => <Link key={to} to={to} className={tile}><Icon width="1.5em" height="1.5em" />{label}</Link>)}
        </div>
      </section>

      <section className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-brand-500/40 bg-gradient-to-r from-brand-700/60 via-[#2a1a6b] to-ink-800 p-3.5">
        <RocketArt />
        <div className="min-w-0 flex-1"><p className="font-display text-lg font-bold leading-tight text-white">Grow • Stream • Earn</p><p className="mt-0.5 text-[13px] leading-snug text-slate-300">Join Viral Boost and experience more!</p></div>
        <Link to="/discover" className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-400">Explore<Arrow width="1em" height="1em" /></Link>
      </section>
      {create && <CreateSheet onClose={() => setCreate(false)} />}
    </div>
  );
}
