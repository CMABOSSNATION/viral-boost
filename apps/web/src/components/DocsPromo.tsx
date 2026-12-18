import { Link } from 'react-router-dom';
import { Docs } from './Icons';

function DocsIcon({ size = 44 }: { size?: number }) {
  return <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-600 to-brand-600 text-white shadow-md" style={{ width: size, height: size }}><Docs width="55%" height="55%" /></span>;
}

/** Hero shortcut on the home page, next to the Receipts one. */
export function DocsChip({ to }: { to: string }) {
  return (
    <Link to={to} className="group mb-5 ml-2 inline-flex items-center gap-3 rounded-2xl border border-emerald-600/25 bg-white/80 py-2 pl-2 pr-4 shadow-card backdrop-blur transition hover:border-emerald-600/60 dark:border-white/10 dark:bg-white/5">
      <DocsIcon />
      <span className="text-left leading-tight"><span className="block font-display text-sm font-extrabold">Business documents</span><span className="block text-xs text-slate-600 dark:text-slate-300">Stamps, invoices, certificates</span></span>
    </Link>
  );
}

/** Home page and dashboard card. `to` is the public hub or the in-app hub. */
export function DocsCard({ to, verify, mine }: { to: string; verify: string; mine?: string }) {
  return (
    <section aria-labelledby="docs-card" className="rounded-3xl border border-emerald-600/20 bg-gradient-to-br from-emerald-500/10 via-white/60 to-brand-500/10 p-4 shadow-card dark:border-white/10 dark:from-emerald-500/10 dark:via-transparent dark:to-brand-500/10">
      <div className="flex items-center gap-3"><DocsIcon /><div className="min-w-0 flex-1"><h2 id="docs-card" className="font-display text-lg font-extrabold">Stamps, invoices and certificates</h2><p className="text-xs text-slate-600 dark:text-slate-300">Professional documents with your stamp and signature, and a QR code anyone can check.</p></div>
        <Link to={to} className="shrink-0 rounded-xl bg-boost-btn px-3.5 py-2 text-sm font-semibold text-white">Open</Link></div>
      <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-700 dark:text-slate-300"><li>Digital business stamp</li><li>Invoices and quotations</li><li>Certificates, even in bulk</li><li>Public verification page</li></ul>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">{mine && <Link className="font-semibold text-brand-700 underline dark:text-brand-300" to={mine}>My documents</Link>}<Link className="font-semibold text-brand-700 underline dark:text-brand-300" to={verify}>Verify a document</Link></p>
    </section>
  );
}
