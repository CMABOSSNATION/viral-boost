import type { ComponentType, ReactNode, SVGProps } from 'react';
import { Link } from 'react-router-dom';
import { Arrow, Briefcase, Megaphone, MusicWave, Store } from './Icons';

type Tone = 'music' | 'gigs' | 'market' | 'promote';
type Ico = ComponentType<SVGProps<SVGSVGElement>>;

/** One look per module, so the app home and the public home match: tinted card, glowing icon tile, matching Open button. */
const TONES: Record<Tone, { card: string; tile: string; open: string; deco: string }> = {
  music: { card: 'border-brand-500/40 from-brand-700/45 via-ink-800 to-ink-800', tile: 'from-[#8b3dff] via-[#a443f0] to-[#ff7a3d] shadow-[0_10px_24px_-8px_rgba(139,61,255,.7)]', open: 'bg-brand-600 hover:bg-brand-500', deco: 'text-brand-500' },
  gigs: { card: 'border-teal-500/35 from-teal-700/40 via-ink-800 to-ink-800', tile: 'from-emerald-400 to-teal-500 shadow-[0_10px_24px_-8px_rgba(20,184,166,.7)]', open: 'bg-teal-600 hover:bg-teal-500', deco: 'text-teal-500' },
  market: { card: 'border-sky-500/40 from-blue-700/45 via-ink-800 to-ink-800', tile: 'from-sky-400 to-blue-600 shadow-[0_10px_24px_-8px_rgba(56,132,255,.7)]', open: 'bg-blue-600 hover:bg-blue-500', deco: 'text-blue-500' },
  promote: { card: 'border-amber-500/40 from-amber-700/40 via-ink-800 to-ink-800', tile: 'from-amber-300 to-orange-500 shadow-[0_10px_24px_-8px_rgba(255,160,40,.7)]', open: 'bg-amber-600 hover:bg-amber-500', deco: 'text-amber-500' },
};

function Deco({ tone }: { tone: Tone }) {
  const c = `pointer-events-none absolute bottom-0 right-0 h-16 w-40 opacity-60 ${TONES[tone].deco}`;
  if (tone === 'music') return (
    <svg className={c} viewBox="0 0 160 64" aria-hidden="true" focusable="false">{[10, 18, 12, 24, 16, 30, 22, 40, 28, 50, 34, 44, 26, 36, 20].map((h, i) => <rect key={i} x={4 + i * 10.4} y={64 - h} width="5" height={h} rx="2.5" fill="currentColor" fillOpacity={0.35 + (i / 15) * 0.5} />)}</svg>
  );
  if (tone === 'gigs') return (
    <svg className={c} viewBox="0 0 160 64" aria-hidden="true" focusable="false"><g fill="currentColor" fillOpacity=".55"><circle cx="96" cy="22" r="9" /><path d="M78 64c0-12 8-20 18-20s18 8 18 20z" /><circle cx="128" cy="30" r="7" fillOpacity=".4" /><path d="M114 64c0-9 6-15 14-15s14 6 14 15z" fillOpacity=".4" /><circle cx="64" cy="30" r="7" fillOpacity=".4" /><path d="M50 64c0-9 6-15 14-15s14 6 14 15z" fillOpacity=".4" /></g></svg>
  );
  if (tone === 'market') return (
    <svg className={c} viewBox="0 0 160 64" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity=".85"><path d="M104 10h10l8 34h32l6-24h-44" /><circle cx="126" cy="56" r="4" /><circle cx="150" cy="56" r="4" /><path d="M126 26v10M136 26v10M146 26v10" strokeWidth="2" /></g></svg>
  );
  return (
    <svg className={c} viewBox="0 0 160 64" aria-hidden="true" focusable="false"><g fill="currentColor"><rect x="84" y="46" width="8" height="18" rx="2" fillOpacity=".4" /><rect x="98" y="38" width="8" height="26" rx="2" fillOpacity=".5" /><rect x="112" y="28" width="8" height="36" rx="2" fillOpacity=".6" /></g><path d="M122 36l22-24M132 12h12v12" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  );
}

export const MODULE_ICON: Record<Tone, Ico> = { music: MusicWave, gigs: Briefcase, market: Store, promote: Megaphone };

export function ModuleCard({ tone, to, title, text }: { tone: Tone; to: string; title: string; text: ReactNode }) {
  const t = TONES[tone]; const Icon = MODULE_ICON[tone];
  return (
    <section className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-4 ${t.card}`}>
      <Deco tone={tone} />
      <div className="relative flex items-start gap-3">
        <span className={`grid h-[3.25rem] w-[3.25rem] shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white ${t.tile}`}><Icon width="1.7em" height="1.7em" strokeWidth={2} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold leading-tight text-white">{title}</h2>
          <p className="mt-1 text-[13px] leading-snug text-slate-300">{text}</p>
        </div>
        <Link to={to} aria-label={`Open ${title}`} className={`relative z-10 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-white transition active:scale-95 ${t.open}`}>Open<Arrow width="1em" height="1em" /></Link>
      </div>
    </section>
  );
}
