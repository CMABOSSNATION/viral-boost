import { CoinChip } from './PublicBits';
import { Bolt, Check } from './Icons';

/** Marketing illustration. The figures are SAMPLE DATA and labelled as such; the real dashboard only ever shows real numbers. */
export function HeroPreview() {
  const bars = [32, 48, 40, 64, 52, 78, 70];
  return (
    <figure className="relative mx-auto w-full max-w-sm" aria-label="Illustration of the VIRAL BOOST app with sample data">
      <div className="animate-floaty rounded-[2rem] border border-ink/10 bg-white p-4 shadow-2xl shadow-brand-600/20 dark:border-white/10 dark:bg-ink-800">
        <div className="rounded-2xl bg-boost-btn p-5 text-white">
          <p className="text-xs font-medium opacity-80">Wallet balance</p>
          <p className="mt-1 font-display text-4xl font-extrabold"><span className="text-lg opacity-80">UGX</span> 12,400</p>
          <div className="mt-4 flex h-14 items-end gap-1.5" aria-hidden="true">{bars.map((h, i) => <span key={i} className="flex-1 rounded-t bg-white/70" style={{ height: `${h}%` }} />)}</div>
        </div>
        <div className="mt-3 rounded-2xl border border-ink/10 p-4 dark:border-white/10">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-sm font-bold">Studio session: new single</p><p className="text-xs text-slate-500 dark:text-slate-400">Music discovery · 20 s</p></div>
            <CoinChip>+5</CoinChip>
          </div>
          <div className="mt-3 h-2 rounded-full bg-ink/10 dark:bg-white/10" aria-hidden="true"><div className="h-2 w-2/3 rounded-full bg-boost" /></div>
        </div>
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300"><span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-500 text-white"><Check width="1em" height="1em" /></span>Visit verified. Coins added.</div>
      </div>
      <div className="absolute -left-4 top-10 hidden rounded-2xl border border-ink/10 bg-white p-3 shadow-xl sm:block dark:border-white/10 dark:bg-ink-700" aria-hidden="true">
        <p className="flex items-center gap-2 text-xs font-bold"><Bolt className="text-sun-500" /> Campaign live</p><p className="text-[11px] text-slate-500 dark:text-slate-400">Budget 78% remaining</p>
      </div>
      <figcaption className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">Illustration with sample data</figcaption>
    </figure>
  );
}
