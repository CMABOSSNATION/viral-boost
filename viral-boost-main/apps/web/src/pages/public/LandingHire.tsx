import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { GigsCard } from '../../components/GigsPromo';
import { Faqs, Points, Steps, type QA } from '../../components/Landing';

export default function LandingHire() {
  useSeo('/hire-services-uganda');
  const meta = useQuery({ queryKey: ['gig-meta-landing'], staleTime: 300_000, queryFn: () => api<{ categories: { id: string; label: string }[]; minUgx: number; commissionPercent: number; autoReleaseDays: number }>('/gigs/meta') }).data;
  const min = (meta?.minUgx ?? 10000).toLocaleString('en-US'); const days = meta?.autoReleaseDays ?? 7;
  const FAQ: QA[] = [
    { q: 'How does paying safely work?', a: `You pay VIRAL BOOST when you accept an offer or order a package. We hold the money. The provider is paid only after you confirm the work is done. If you do not answer, the provider is paid automatically ${days} days after payment, so always check the work promptly.` },
    { q: 'What if the work is not done properly?', a: 'Tap "Report a problem" before you confirm. The money stays held while our team reviews both sides and decides whether to pay the provider or refund you.' },
    { q: 'Can I negotiate the price?', a: 'Yes. You and the provider can suggest new prices to each other, up to 6 times in total, then accept or decline. The price you both agree on is the price you pay.' },
    { q: 'What does it cost me?', a: `You pay the price you agreed, nothing extra. VIRAL BOOST keeps ${meta?.commissionPercent ?? 10}% of the job from the provider's side. The smallest job is UGX ${min}.` },
    { q: 'When do I see the provider\'s phone number?', a: 'After you have paid. Phone numbers are hidden before that, so deals stay safe on VIRAL BOOST.' },
    { q: 'What cannot be hired here?', a: 'Adult services, weapons or drugs, medical or legal advice, loans, visas and investments are not allowed.' },
    { q: 'Do I need an account?', a: 'You can browse gigs and services without one. A free account is needed to post a gig, order or make an offer.' },
  ];
  return (
    <>
      <PageHero eyebrow="Gigs and services" title="Hire trusted services in Uganda, pay safely" intro="Post what you need and get offers, or order a ready-made package from a provider. Agree the price online, and your money is held until the work is done.">
        <Link to="/gigs" className="btn-primary">Post a gig or browse<Arrow /></Link><Link to="/services" className="btn-ghost">Browse services</Link></PageHero>
      <Section eyebrow="How it works" title="Two ways to hire">
        <Steps items={[{ t: 'Post a gig', d: 'Say what you need, where and your budget. Providers send offers and you can negotiate the price.' }, { t: 'Or order a package', d: 'Pick a service with fixed packages, check its reviews, and order in one tap.' }, { t: 'Pay safely, then confirm', d: 'Pay with MTN MoMo, Airtel Money or your wallet. The provider is paid only when you confirm the work is done.' }]} />
      </Section>
      {!!meta?.categories.length && (
        <Section tone="soft" eyebrow="What you can hire" title="Services for everyday life and business">
          <ul className="flex flex-wrap gap-2">{meta.categories.map((c) => <li key={c.id} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-white/15">{c.label}</li>)}</ul>
        </Section>)}
      <Section eyebrow="Your protection" title="Built so you do not get cheated">
        <Points items={[
          { t: 'Money held in escrow', d: 'Your payment is held and released only when you confirm, or if we rule in the provider\'s favour.' }, { t: 'Real reviews', d: 'Only customers who paid for and completed a job can review a provider.' },
          { t: 'Phone numbers stay private', d: 'Contact details are shared only after payment, so nobody can take the deal off the site.' }, { t: 'Reports and disputes', d: 'Report a gig or service. Three reports hide it until our team checks. Disputes are decided by us.' },
        ]} />
      </Section>
      <Section tone="soft" eyebrow="Open now" title="Newest gigs and services"><div className="max-w-xl"><GigsCard to="/gigs" /></div></Section>
      <Section eyebrow="Questions" title="Hiring FAQ"><Faqs id="hire" items={FAQ} /></Section>
      <CtaBand title="Get it done, safely" body="Post a gig in a minute and let providers come to you." primary={{ to: '/gigs', label: 'Post or browse gigs' }} secondary={{ to: '/services', label: 'Browse services' }} />
    </>
  );
}
