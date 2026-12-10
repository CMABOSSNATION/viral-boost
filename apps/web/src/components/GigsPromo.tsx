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
