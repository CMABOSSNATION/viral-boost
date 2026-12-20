import { Link } from 'react-router-dom';
import site from '../../../site.config.json';
import faq from '../../content/faq.json';
import { useSeo } from '../../seo/useSeo';
import { JsonLd } from '../../components/JsonLd';
import { MusicSpotlight } from '../../components/MusicSpotlight';
import { MarketSpotlight } from '../../components/MarketPromo';
import { GigsCard } from '../../components/GigsPromo';
import { ModuleCard } from '../../components/Modules';
import { CtaBand, Orbit, Section } from '../../components/PublicBits';
import { Arrow, Bag, Briefcase, Chat, Docs, Lock, Note, Phone, Receipt, Shield } from '../../components/Icons';
import { usePackages } from '../../lib/public';
import { ugx } from '../../lib/ui';

const APP_PARTS = [
  { i: Note, t: 'Free music', d: 'Artists upload their songs. Everyone can stream and download them free, with weekly charts built from real listens, and fans can gift the artists they love.' },
  { i: Bag, t: 'Marketplace', d: 'List anything for sale. Buyers pay inside the app with MTN MoMo or Airtel Money, and the money is held until delivery is confirmed.' },
  { i: Briefcase, t: 'Gigs and services', d: 'Post what you need and get offers, or sell your skills in clear packages. Payment is held in escrow until the work is done.' },
  { i: Chat, t: 'Bulk SMS', d: 'Send messages to customers, parents or members. You see the exact price first, and messages that are not sent are refunded.' },
  { i: Docs, t: 'Business documents', d: 'Make invoices, quotations, certificates and stamps, each with a code anyone can use to check it is genuine.' },
  { i: Receipt, t: 'Receipts', d: 'Issue receipts, keep a saved history and download reports whenever you need them.' },
];
const SAFE_BUY = [
  { t: 'Pay in the app', d: 'Buyers pay with MTN MoMo or Airtel Money. No cash goes to a stranger in advance.' },
  { t: 'We hold the money', d: 'The seller sees the order and arranges delivery. Until you confirm, the money stays with VIRAL BOOST.' },
  { t: 'Confirm delivery', d: 'Tap "I received it". If something is wrong, report it and our team reviews it before anyone is paid.' },
  { t: 'Seller gets paid', d: 'The seller\u2019s share goes to their wallet, ready to use on VIRAL BOOST.' },
];
const TRUST = [
  { i: Lock, t: 'Payment security', d: 'We never see your PIN. Mobile money payments are confirmed by our payment provider before anything is credited, and marketplace and gig payments are held until the work or delivery is confirmed.' },
  { i: Shield, t: 'Account protection', d: 'Passwords are hashed, sessions are protected and sensitive actions are rate-limited.' },
  { i: Receipt, t: 'A record of every shilling', d: 'Every wallet movement is written to a permanent ledger with a reference, so you can always see where a balance came from.' },
  { i: Docs, t: 'Documents you can verify', d: 'Anyone can check an invoice, quotation or certificate made on VIRAL BOOST by entering its code on the Verify page.' },
];

export default function Home() {
  useSeo('/');
  const pk = usePackages();
  const org = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', name: site.name, url: site.url, logo: `${site.url}/icon-512.png`, legalName: site.legalName },
    { '@type': 'WebSite', name: site.name, url: site.url, description: site.pages[0].description } ] };
  return (
    <>
      <JsonLd id="org" data={org} />
      <header className="relative overflow-hidden">
        <Orbit className="-left-48 top-0 h-[640px] w-[640px]" />
        <div className="wrap relative grid items-center gap-12 py-14 sm:py-24 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="eyebrow mb-4">Built in Uganda. Paid with MTN MoMo and Airtel Money.</p>
            <h1 className="text-5xl font-extrabold leading-[1.02] sm:text-7xl">Grow. Stream. <span className="grad-text">Earn.</span></h1>
            <p className="mt-6 max-w-xl text-lg text-slate-600 dark:text-slate-300">Stream and download free music, buy and sell safely, hire skilled people, send bulk SMS and make business documents. One account, one wallet.</p>
            <div className="mt-8 flex flex-wrap gap-3"><Link to="/register" className="btn-primary">Register free<Arrow /></Link><Link to="/songs" className="btn-ghost">Listen free</Link></div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-slate-600 dark:text-slate-300">
              <li className="flex items-center gap-2"><Phone /> MTN MoMo &amp; Airtel Money</li><li className="flex items-center gap-2"><Shield /> Payments held until delivery</li><li className="flex items-center gap-2"><Note /> Music is always free</li></ul>
          </div>
          <div className="grid gap-3" aria-label="What you can do on VIRAL BOOST">
            <ModuleCard tone="music" to="/songs" title="Music" text="Trending this week. Free to stream and download." />
            <ModuleCard tone="gigs" to="/gigs" title="Gigs & services" text="Post what you need, get offers, pay safely." />
            <ModuleCard tone="market" to="/marketplace" title="Marketplace" text="Buy and sell anything online." />
            <ModuleCard tone="promote" to="/bulk-sms" title="Promote" text="Grow your audience and reach more people." />
          </div>
        </div>
      </header>

      <div className="wrap -mt-4 mb-4 grid gap-4 lg:grid-cols-2"><MusicSpotlight libraryTo="/songs" /><MarketSpotlight /><GigsCard to="/gigs" /></div>

      <Section eyebrow="Everything in one place" title="Stream, shop, hire and grow" intro="One account and one wallet for music, the marketplace, gigs and services, bulk SMS and your business paperwork.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {APP_PARTS.map((f) => (<article key={f.t} className="panel"><span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400"><f.i width="1.4em" height="1.4em" /></span>
            <h3 className="text-lg font-bold">{f.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{f.d}</p></article>))}
        </div>
      </Section>

      <Section tone="soft" eyebrow="Safe buying and selling" title="Your payment is protected until the item arrives" intro="Every marketplace payment happens inside VIRAL BOOST, so buyers and sellers are both covered.">
        <ol className="grid gap-4 md:grid-cols-4">
          {SAFE_BUY.map((s, i) => (
            <li key={s.t} className="panel"><span className="mb-3 grid h-9 w-9 place-items-center rounded-full bg-boost-btn font-display font-extrabold text-white" aria-hidden="true">{i + 1}</span>
              <h3 className="text-lg font-bold"><span className="sr-only">Step {i + 1}: </span>{s.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{s.d}</p></li>))}
        </ol>
        <div className="panel mt-6"><h3 className="text-lg font-bold">Simple, visible fees</h3>
          <ul className="mt-3 grid gap-2 text-sm text-slate-600 dark:text-slate-300">
            <li><b>Buyers</b> pay the item price and nothing extra.</li>
            <li><b>Sellers</b> pay a small commission only when an item sells. It is shown before you list, and you see exactly what you will receive.</li>
            <li><b>Listening to and downloading music</b> is free.</li></ul></div>
      </Section>

      <Section eyebrow="Top up" title="Add the amount that suits you" intro="Top up your wallet with MTN MoMo or Airtel Money. Use it for purchases, services, boosts, bulk SMS and gifts to artists. Your balance never expires.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {pk.isLoading && Array.from({ length: 5 }).map((_, i) => <div key={i} className="panel h-36 animate-pulse" aria-hidden="true" />)}
          {pk.data?.packages.map((p) => (
            <article key={p.id} className="panel flex flex-col"><h3 className="font-bold">{p.name}</h3>
              <p className="mt-2 font-display text-3xl font-extrabold">{ugx(p.priceUgx)}</p>
              <p className="mt-auto pt-4 text-sm text-slate-500">Added to your wallet</p></article>))}
        </div>
        <p className="mt-6"><Link to="/coins" className="btn-ghost">How the wallet works<Arrow /></Link></p>
      </Section>

      <Section tone="soft" eyebrow="Trust and safety" title="Built so that you can check our work">
        <div className="grid gap-4 sm:grid-cols-2">
          {TRUST.map((t) => (<article key={t.t} className="panel flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><t.i width="1.4em" height="1.4em" /></span>
            <div><h3 className="text-lg font-bold">{t.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.d}</p></div></article>))}
        </div>
      </Section>

      <Section eyebrow="FAQ" title="Quick answers">
        <div className="grid gap-3 md:grid-cols-2">
          {faq.slice(0, 4).map((f) => (<details key={f.q} className="panel group"><summary className="cursor-pointer list-none font-bold marker:hidden">{f.q}</summary><p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{f.a}</p></details>))}
        </div>
        <p className="mt-6"><Link to="/faq" className="font-semibold text-brand-600 hover:underline dark:text-brand-400">Read all questions →</Link></p>
      </Section>

      <CtaBand title="Ready to grow, stream and earn?" body="Create a free account, verify your email and start listening, buying, selling or hiring today." secondary={{ to: '/how-it-works', label: 'How it works' }} />
    </>
  );
}
