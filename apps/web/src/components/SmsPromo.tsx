import { Link } from 'react-router-dom';
import { useId } from 'react';
import { Arrow, Play } from './Icons';

/** The Bulk SMS icon: a gradient tile with a speech bubble and three dots. */
export function SmsIcon({ size = 52 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" focusable="false" className="shrink-0 drop-shadow-[0_8px_14px_rgba(14,165,164,.35)]">
      <defs><linearGradient id={`${id}g`} x1="4" y1="2" x2="52" y2="54" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#0ea5a4" /><stop offset=".55" stopColor="#2563eb" /><stop offset="1" stopColor="#7c3aed" /></linearGradient></defs>
      <rect x="2" y="2" width="52" height="52" rx="16" fill={`url(#${id}g)`} />
      <path d="M14 15h28a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H27l-8 7v-7h-5a4 4 0 0 1-4-4V19a4 4 0 0 1 4-4z" fill="#fff" />
      <circle cx="20" cy="27" r="2.6" fill="#2563eb" /><circle cx="28" cy="27" r="2.6" fill="#2563eb" /><circle cx="36" cy="27" r="2.6" fill="#2563eb" />
      <circle cx="46" cy="12" r="4" fill="#ffb224" />
    </svg>
  );
}

export function SmsChip({ to }: { to: string }) {
  return (
    <Link to={to} className="group mb-5 inline-flex items-center gap-3 rounded-2xl border border-teal-600/20 bg-white/80 py-2 pl-2 pr-4 shadow-card backdrop-blur transition hover:border-teal-600/50 dark:border-white/10 dark:bg-white/5">
      <SmsIcon size={44} />
      <span className="text-left leading-tight"><span className="block font-display text-sm font-extrabold">Bulk SMS</span><span className="block text-xs text-slate-600 dark:text-slate-300">Send to many. Pay with MoMo</span></span>
      <Play className="text-teal-600 transition group-hover:translate-x-0.5 dark:text-teal-400" />
    </Link>
  );
}

export function SmsCard({ to }: { to: string }) {
  return (
    <section aria-labelledby="sms-promo" className="rounded-3xl border border-teal-600/15 bg-gradient-to-br from-teal-500/10 via-white/60 to-brand-500/10 p-4 shadow-card dark:border-white/10 dark:from-teal-500/10 dark:via-transparent dark:to-brand-500/10">
      <div className="flex items-center gap-3">
        <SmsIcon />
        <div className="min-w-0 flex-1"><h2 id="sms-promo" className="font-display text-lg font-extrabold">Bulk SMS</h2><p className="text-xs text-slate-600 dark:text-slate-300">Text your customers, parents or members in minutes. No account needed. Pay with MTN MoMo, Airtel Money or your wallet.</p></div>
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] font-semibold text-slate-700 dark:text-slate-200">
        <li className="rounded-xl bg-white/70 p-2 dark:bg-white/5">Paste or upload numbers</li><li className="rounded-xl bg-white/70 p-2 dark:bg-white/5">See the price first</li><li className="rounded-xl bg-white/70 p-2 dark:bg-white/5">Refund if not sent</li>
      </ul>
      <Link to={to} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-boost-btn px-4 py-3 text-[15px] font-semibold text-white">Send an SMS <Arrow width="1em" height="1em" /></Link>
    </section>
  );
}
