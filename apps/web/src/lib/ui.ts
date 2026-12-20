/** Shared class names. Components in components/Ui.tsx build on these. */
export const input = 'field';
export const btn = 'inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-[15px] font-semibold text-white shadow-sm shadow-brand-700/30 transition hover:bg-brand-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60';
export const btn2 = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] font-semibold text-slate-800 transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10';
export const card = 'rounded-xl border border-slate-200 bg-white p-4 text-slate-900 shadow-card dark:border-white/10 dark:bg-ink-800 dark:text-slate-100 dark:shadow-none';
export const ugx = (n: number) => 'UGX ' + n.toLocaleString('en-US');
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** '5 minutes' or '24 hours' for the auto-approval window */
export const holdText = (h: number) => (h <= 0 ? 'a moment' : h < 1 ? `${Math.max(1, Math.round(h * 60))} minutes` : `${h} hour${h === 1 ? '' : 's'}`);
