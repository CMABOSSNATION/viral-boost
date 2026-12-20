import { useSeo } from '../../seo/useSeo';
import { CtaBand, Is, PageHero } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow, Bag, Briefcase, Chat, Docs, Note, Receipt } from '../../components/Icons';

const F = [
  { i: Note, t: 'Free music', d: 'Stream and download songs from artists in Uganda and beyond.', pts: ['Weekly charts built from real listens', 'Every artist gets a public page with a gift button', 'Fans can gift artists straight from mobile money'] },
  { i: Bag, t: 'Marketplace', d: 'Buy and sell safely, with the payment held until delivery.', pts: ['Browse without an account', 'Sellers see what they will receive before listing', 'Boost an item to feature it at the top'] },
  { i: Briefcase, t: 'Gigs and services', d: 'Post a need or sell your skills in clear packages.', pts: ['Compare offers and agree the price online', 'Payment is held in escrow until the work is done', 'Real reviews on every provider'] },
  { i: Chat, t: 'Bulk SMS', d: 'Reach customers, parents or members on their phones.', pts: ['Paste or upload your numbers', 'See the exact price before you pay', 'Messages that are not sent are refunded'] },
  { i: Docs, t: 'Business documents', d: 'Invoices, quotations, certificates and stamps.', pts: ['Each document has a code anyone can verify', 'Save your documents and find them again', 'Download and share in seconds'] },
  { i: Receipt, t: 'Receipts', d: 'Issue receipts and keep a clean record.', pts: ['Saved receipt history', 'Reports you can download', 'Public verification of every receipt'] },
];

export default function Features() {
  useSeo('/features');
  return (
    <>
      <PageHero eyebrow="Features" title="Everything you need to stream, sell and grow" intro="Six tools in one app, all paid from one wallet with MTN Mobile Money or Airtel Money.">
        <Link to="/register" className="btn-primary">Get started<Arrow /></Link></PageHero>
      <div className="wrap grid gap-5 py-16 md:grid-cols-2">
        {F.map((f) => (<article key={f.t} className="panel"><span className="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400"><f.i width="1.5em" height="1.5em" /></span>
          <h2 className="text-2xl font-bold">{f.t}</h2><p className="mt-1 text-slate-600 dark:text-slate-300">{f.d}</p><ul className="mt-4 grid gap-2 text-sm">{f.pts.map((p) => <Is yes key={p}>{p}</Is>)}</ul></article>))}
      </div>
      <CtaBand title="Try it free" body="Joining is free. Music is free. You only pay for what you choose to buy, send or boost." />
    </>
  );
}
