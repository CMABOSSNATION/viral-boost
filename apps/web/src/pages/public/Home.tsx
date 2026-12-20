import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import site from '../../../site.config.json';
import faq from '../../content/faq.json';
import { useSeo } from '../../seo/useSeo';
import { useMe } from '../../lib/auth';
import { input } from '../../lib/ui';
import { JsonLd } from '../../components/JsonLd';
import { MusicSpotlight } from '../../components/MusicSpotlight';
import { MarketSpotlight } from '../../components/MarketPromo';
import { GigsCard } from '../../components/GigsPromo';
import { Chat, Chevron, Docs, Lock, Receipt, Shield } from '../../components/Icons';

const SCOPES = [{ to: '/songs', label: 'Music', ph: 'Search songs or artists' }, { to: '/marketplace', label: 'Market', ph: 'Search items' }, { to: '/gigs', label: 'Gigs', ph: 'Search gigs' }];

const TOOLS = [
  { to: '/bulk-sms', Icon: Chat, t: 'Bulk SMS', d: 'Text many people at once. You see the price first and pay with MTN MoMo or Airtel Money. No account needed.' },
  { to: '/receipts', Icon: Receipt, t: 'Receipts', d: 'Fill in a receipt with your business details and a QR code that proves it is genuine.' },
  { to: '/documents', Icon: Docs, t: 'Invoices and certificates', d: 'Invoices, quotations, certificates and stamps. Anyone can check one with its code.' },
];

const STEPS = [
  'The buyer pays inside Viral Boost with MTN MoMo or Airtel Money.',
  'The seller sees the order and arranges delivery.',
  'The buyer taps “I received it”. Until then the money stays with us.',
  'The seller is paid. If something is wrong, our team reviews it first.',
];

export default function Home() {
  useSeo('/');
  const me = useMe().data; const nav = useNavigate();
  const [scope, setScope] = useState(SCOPES[0]!); const [q, setQ] = useState('');
  const org = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', name: site.name, url: site.url, logo: `${site.url}/icon-512.png`, legalName: site.legalName },
    { '@type': 'WebSite', name: site.name, url: site.url, description: site.pages[0].description } ] };
  const go = (e: FormEvent) => { e.preventDefault(); nav(q.trim() ? `${scope.to}?q=${encodeURIComponent(q.trim())}` : scope.to); };
  return (
    <>
      <JsonLd id="org" data={org} />
      <div className="wrap space-y-8 pb-6 pt-5 sm:space-y-12 sm:pt-10">
        <section aria-labelledby="hello" className="grid gap-4 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div>
            <h1 id="hello" className="text-2xl font-bold leading-tight sm:text-4xl">Ugandan music, a safe marketplace and tools for your business</h1>
            <p className="mt-2 max-w-xl text-[15px] text-slate-600 dark:text-slate-300">Browse and listen without an account. Pay with MTN MoMo or Airtel Money.</p>
            {!me && <p className="mt-3 flex flex-wrap gap-2"><Link to="/register" className="btn-primary !py-2.5 text-[15px]">Create free account</Link><Link to="/login" className="btn-ghost !py-2.5 text-[15px]">Log in</Link></p>}
            {me && <p className="mt-3"><Link to="/dashboard" className="btn-primary !py-2.5 text-[15px]">Open my account</Link></p>}
          </div>
          <form onSubmit={go} role="search" aria-label="Search Viral Boost" className="space-y-2">
            <div role="radiogroup" aria-label="Search in" className="flex gap-1.5">
              {SCOPES.map((s) => (
                <button key={s.to} type="button" role="radio" aria-checked={scope.to === s.to} onClick={() => setScope(s)}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${scope.to === s.to ? 'bg-brand-600 text-white' : 'border border-slate-300 text-slate-700 dark:border-white/20 dark:text-slate-200'}`}>{s.label}</button>))}
            </div>
            <div className="flex gap-2"><input className={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={scope.ph} aria-label={scope.ph} /><button className="btn-primary shrink-0 !px-4">Search</button></div>
          </form>
        </section>

        <MusicSpotlight libraryTo="/songs" />

        <section aria-labelledby="tools">
          <h2 id="tools" className="text-xl font-bold">Business tools</h2>
          <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-ink-800">
            {TOOLS.map(({ to, Icon, t, d }) => (
              <li key={to}><Link to={to} className="flex items-center gap-3 p-3.5 hover:bg-slate-50 dark:hover:bg-white/5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-600/10 text-brand-700 dark:text-brand-400"><Icon width="1.3em" height="1.3em" /></span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{t}</span><span className="block text-sm text-slate-600 dark:text-slate-300">{d}</span></span>
                <Chevron className="shrink-0 text-slate-400" /></Link></li>))}
          </ul>
        </section>

        <div className="grid gap-6 lg:grid-cols-2"><MarketSpotlight /><GigsCard to="/gigs" /></div>

        <section aria-labelledby="safe" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-ink-800">
          <h2 id="safe" className="flex items-center gap-2 text-xl font-bold"><Shield width="1.2em" height="1.2em" className="text-brand-600" />How buying and selling stays safe</h2>
          <ol className="mt-3 grid gap-2 text-[15px] text-slate-700 sm:grid-cols-2 dark:text-slate-300">
            {STEPS.map((s, i) => <li key={s} className="flex gap-3"><span className="font-bold text-brand-700 dark:text-brand-400">{i + 1}.</span><span>{s}</span></li>)}
          </ol>
          <p className="mt-4 flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300"><Lock width="1.1em" height="1.1em" className="mt-0.5 shrink-0" />We never see your PIN. A payment only counts after the mobile money provider confirms it.</p>
        </section>

        <section aria-labelledby="faq">
          <h2 id="faq" className="text-xl font-bold">Common questions</h2>
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {faq.slice(0, 4).map((f) => (<details key={f.q} className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-ink-800"><summary className="cursor-pointer font-semibold">{f.q}</summary><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{f.a}</p></details>))}
          </div>
          <p className="mt-3"><Link to="/faq" className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">All questions</Link></p>
        </section>
      </div>
    </>
  );
}
