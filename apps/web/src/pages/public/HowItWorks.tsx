import { useSeo } from '../../seo/useSeo';
import { CtaBand, Is, PageHero, Section } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow } from '../../components/Icons';

const STEPS = [
  { t: 'Create an account', body: 'Register with your email, a username and your country. Verify your email to pay, sell and post.', pts: ['One account per person: duplicate accounts are detected and held for review', 'We never ask for your mobile money PIN or any password', 'Listening to music is free'] },
  { t: 'Top up your wallet', body: 'Add money with MTN Mobile Money or Airtel Money. Money arrives only after our payment provider confirms it.', pts: ['Choose a package, enter your number and approve the prompt on your phone', 'Your balance never expires', 'Every movement is recorded with a reference'] },
  { t: 'Stream, shop or hire', body: 'Listen and download free songs, buy from the marketplace, or hire someone for a gig or service.', pts: ['Marketplace payments are held until you confirm delivery', 'Gig and service payments are held in escrow until the work is done', 'Phone numbers are shared only after payment'] },
  { t: 'Sell, post and share', body: 'List items, offer your services, upload your music, send bulk SMS and make business documents.', pts: ['Listing is free; a small commission is taken only when you sell', 'See the exact price of bulk SMS before you pay', 'Invoices, quotations and certificates come with a verification code'] },
  { t: 'Promote and grow', body: 'Reach more people with the tools built into the app.', pts: ['Boost a marketplace item to feature it at the top', 'Send bulk SMS to your customers or members', 'Share your artist page so fans can listen and gift you'] },
];

export default function HowItWorks() {
  useSeo('/how-it-works');
  return (
    <>
      <PageHero eyebrow="How it works" title="Five steps from sign-up to growth" intro="VIRAL BOOST brings free music, a protected marketplace, gigs and services, bulk SMS and business documents together, with one wallet that pays for all of it.">
        <Link to="/register" className="btn-primary">Create free account<Arrow /></Link></PageHero>
      <Section title="The journey">
        <ol className="grid gap-5">
          {STEPS.map((s, i) => (
            <li key={s.t} className="panel grid gap-4 sm:grid-cols-[auto_1fr]"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-boost-btn font-display text-xl font-extrabold text-white" aria-hidden="true">{i + 1}</span>
              <div><h3 className="text-xl font-bold"><span className="sr-only">Step {i + 1}: </span>{s.t}</h3><p className="mt-1 text-slate-600 dark:text-slate-300">{s.body}</p>
                <ul className="mt-3 grid gap-2 text-sm">{s.pts.map((p) => <Is yes key={p}>{p}</Is>)}</ul></div></li>))}
        </ol>
      </Section>
      <Section tone="soft" eyebrow="The money loop" title="Where your money comes from and where it goes">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="panel"><h3 className="font-bold">In</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Money you add with MTN MoMo or Airtel Money, plus what you receive from marketplace sales, gigs and services, and gifts from fans.</p></div>
          <div className="panel"><h3 className="font-bold">Your wallet</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Every movement is recorded in a permanent ledger with a reference. Balances can only change through that ledger.</p></div>
          <div className="panel"><h3 className="font-bold">Out</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Spend it on marketplace purchases, services, boosts, bulk SMS, documents and gifts to artists.</p></div>
        </div>
      </Section>
      <CtaBand title="See it for yourself" body="Create a free account and look around before you spend a shilling." secondary={{ to: '/coins', label: 'Top up' }} />
    </>
  );
}
