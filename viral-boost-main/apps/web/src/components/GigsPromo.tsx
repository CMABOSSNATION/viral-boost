import { Link } from 'react-router-dom';
import { useId } from 'react';
import { Play } from './Icons';

/** The Gigs icon: a gradient tile with a handshake-style pair of arrows (offer and counter-offer). */
export function GigsIcon({ size = 52 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" focusable="false" className="shrink-0 drop-shadow-[0_8px_14px_rgba(16,185,129,.35)]">
      <defs><linearGradient id={`${id}g`} x1="4" y1="2" x2="52" y2="54" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#10b981" /><stop offset=".55" stopColor="#0ea5a4" /><stop offset="1" stopColor="#2563eb" /></linearGradient></defs>
      <rect x="2" y="2" width="52" height="52" rx="16" fill={`url(#${id}g)`} />
      <rect x="13" y="19" width="30" height="22" rx="5" fill="#fff" /><path d="M21 19v-3a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3" fill="none" stroke="#fff" strokeWidth="3" />
      <path d="M19 28h14m0 0-3.5-3.5M33 28l-3.5 3.5M37 35H23m0 0 3.5-3.5M23 35l3.5 3.5" fill="none" stroke="#0ea5a4" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="46" cy="12" r="4" fill="#ffb224" />
    </svg>
  );
}

export function GigsChip({ to }: { to: string }) {
  return (
    <Link to={to} className="group mb-5 inline-flex items-center gap-3 rounded-2xl border border-emerald-600/20 bg-white/80 py-2 pl-2 pr-4 shadow-card backdrop-blur transition hover:border-emerald-600/50 dark:border-white/10 dark:bg-white/5">
      <GigsIcon size={44} />
      <span className="text-left leading-tight"><span className="block font-display text-sm font-extrabold">Gigs &amp; services</span><span className="block text-xs text-slate-600 dark:text-slate-300">Post a need. Get offers.</span></span>
      <Play className="text-emerald-600 transition group-hover:translate-x-0.5 dark:text-emerald-400" />
    </Link>
  );
}

import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { ugx } from '../lib/ui';
import { Stars } from './Stars';

interface MiniGig { id: string; title: string; budgetUgx: number; location: string }
interface MiniSvc { id: string; title: string; fromUgx: number; provider: string; rating: number | null; reviews: number }

/** Home and dashboard card: the newest open gigs and services. `to` is where "Open" goes (public /gigs or the in-app hub). */
export function GigsCard({ to }: { to: string }) {
  const g = useQuery({ queryKey: ['gigs-home'], staleTime: 60_000, queryFn: () => api<{ gigs: MiniGig[] }>('/gigs?page=0') });
  const s = useQuery({ queryKey: ['services-home'], staleTime: 60_000, queryFn: () => api<{ services: MiniSvc[] }>('/services?page=0') });
  const gigs = g.data?.gigs.slice(0, 3) ?? []; const svcs = s.data?.services.slice(0, 2) ?? [];
  return (
    <section aria-labelledby="gigs-card" className="rounded-3xl border border-emerald-600/15 bg-gradient-to-br from-emerald-500/10 via-white/60 to-brand-500/10 p-4 shadow-card dark:border-white/10 dark:from-emerald-500/10 dark:via-transparent dark:to-brand-500/10">
      <div className="flex items-center gap-3"><GigsIcon /><div className="min-w-0 flex-1"><h2 id="gigs-card" className="font-display text-lg font-extrabold">Gigs &amp; services</h2><p className="text-xs text-slate-600 dark:text-slate-300">Post what you need, get offers, pay safely. Or sell your skills.</p></div>
        <Link to={to} className="shrink-0 rounded-xl bg-boost-btn px-3.5 py-2 text-sm font-semibold text-white">Open</Link></div>
      <ul className="mt-3 space-y-1.5">
        {gigs.map((x) => <li key={x.id}><Link to={`/gig/${x.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-white/70 px-3 py-2 text-sm dark:bg-white/5"><span className="min-w-0"><b className="block truncate">{x.title}</b><span className="text-xs text-slate-500">{x.location}</span></span><b className="shrink-0 tabular-nums">{ugx(x.budgetUgx)}</b></Link></li>)}
        {svcs.map((x) => <li key={x.id}><Link to={`/service/${x.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-white/70 px-3 py-2 text-sm dark:bg-white/5"><span className="min-w-0"><b className="block truncate">{x.title}</b><span className="text-xs text-slate-500"><Stars value={x.rating} count={x.reviews} size={13} /></span></span><span className="shrink-0 text-xs">from <b className="tabular-nums">{ugx(x.fromUgx)}</b></span></Link></li>)}
        {g.isSuccess && s.isSuccess && !gigs.length && !svcs.length && <li className="p-2 text-sm text-slate-500">Be the first to post a gig or list a service.</li>}
      </ul>
    </section>
  );
}
