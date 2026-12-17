import { Link } from 'react-router-dom';
import { Receipt } from './Icons';

function ReceiptIcon({ size = 44 }: { size?: number }) {
  return <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-2xl bg-boost-btn text-white shadow-md" style={{ width: size, height: size }}><Receipt width="55%" height="55%" /></span>;
}

/** Hero shortcut on the home page. */
export function ReceiptsChip({ to }: { to: string }) {
  return (
    <Link to={to} className="group mb-5 inline-flex items-center gap-3 rounded-2xl border border-brand-600/20 bg-white/80 py-2 pl-2 pr-4 shadow-card backdrop-blur transition hover:border-brand-600/50 dark:border-white/10 dark:bg-white/5">
      <ReceiptIcon />
      <span className="text-left leading-tight"><span className="block font-display text-sm font-extrabold">Receipts</span><span className="block text-xs text-slate-600 dark:text-slate-300">Stamped. Verified.</span></span>
    </Link>
  );
}

/** Home page and dashboard card. `to` is the public generator or the in-app page. */
export function ReceiptsCard({ to, saved }: { to: string; saved?: string }) {
  return (
    <section aria-labelledby="receipts-card" className="rounded-3xl border border-brand-600/15 bg-gradient-to-br from-brand-500/10 via-white/60 to-emerald-500/10 p-4 shadow-card dark:border-white/10 dark:from-brand-500/10 dark:via-transparent dark:to-emerald-500/10">
      <div className="flex items-center gap-3"><ReceiptIcon /><div className="min-w-0 flex-1"><h2 id="receipts-card" className="font-display text-lg font-extrabold">Receipts for any business</h2><p className="text-xs text-slate-600 dark:text-slate-300">Your stamp and signature, a QR code that proves it is genuine.</p></div>
        <Link to={to} className="shrink-0 rounded-xl bg-boost-btn px-3.5 py-2 text-sm font-semibold text-white">Make one</Link></div>
      <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-700 dark:text-slate-300"><li>Shop, salon, rent, school fees</li><li>Print, PDF or WhatsApp</li><li>Auto numbering and history</li><li>Sales reports and CSV</li></ul>
      {saved && <p className="mt-3 text-xs"><Link className="font-semibold text-brand-700 underline dark:text-brand-300" to={saved}>My saved receipts and sales report</Link></p>}
    </section>
  );
}
