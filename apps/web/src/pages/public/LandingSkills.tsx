import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ugx } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { Faqs, Points, Steps, type QA } from '../../components/Landing';

export default function LandingSkills() {
  useSeo('/earn-with-your-skills-uganda');
  const meta = useQuery({ queryKey: ['gig-meta-skills'], staleTime: 300_000, queryFn: () => api<{ categories: { id: string; label: string }[]; minUgx: number; commissionPercent: number; autoReleaseDays: number }>('/gigs/meta') }).data;
  const pct = meta?.commissionPercent ?? 10; const min = ugx(meta?.minUgx ?? 10000); const days = meta?.autoReleaseDays ?? 7;
  const FAQ: QA[] = [
    { q: 'Is it free to list my service?', a: `Yes. Listing a service and sending offers on gigs is free. VIRAL BOOST keeps ${pct}% of a job only when you are paid, and the page shows you exactly how much you will receive.` },
    { q: 'How do I get paid?', a: `The customer pays into escrow first, so the money is already there. When they confirm the work is done, your share goes to your VIRAL BOOST wallet. If they do not answer, you are paid automatically ${days} days after payment. Withdrawals to mobile money are not available at the moment, so your balance stays in your wallet until you use it.` },
    { q: 'Can customers cheat me?', a: 'Customers pay before you start, and you only begin when the order shows as paid. If a customer reports a problem, the money stays held while our team reviews both sides.' },
    { q: 'How do I get customers?', a: 'Send offers on open gigs, or list your service with up to 3 packages so customers can order in one tap. Good reviews push you up the list, and every provider gets a public profile page you can share on WhatsApp.' },
    { q: 'Do I need to be a company?', a: 'No. Individuals can list services. Be honest about what you can do and deliver what you promise, because reviews stay on your profile.' },
    { q: 'What cannot be listed?', a: 'Adult services, weapons or drugs, medical or legal advice, loans, visas and investments are not allowed. Do not ask customers to pay outside VIRAL BOOST.' },
    { q: 'Why can\'t I put my phone number in my listing?', a: 'Phone numbers are shared only after the customer pays. This keeps deals on the platform, so you are protected and paid.' },
  ];
  return (
    <>
      <PageHero eyebrow="For service providers" title="Make money from your skills in Uganda" intro="Plumbers, IT technicians, designers, DJs, tutors, drivers, farmers and more: list your service, win gigs, and get paid safely. The customer pays first, so you work knowing the money is there.">
        <Link to="/post-service" className="btn-primary">List your service<Arrow /></Link><Link to="/gigs" className="btn-ghost">Find gigs</Link></PageHero>
      <Section eyebrow="How it works" title="Three ways to get your first customer">
        <Steps items={[{ t: 'List a service', d: 'Describe what you do and add up to 3 packages with prices and delivery times. Customers can order in one tap.' }, { t: 'Send offers on gigs', d: 'Browse what people need near you and send an offer. You can negotiate the price.' }, { t: 'Get paid safely', d: 'The customer pays into escrow before you start. You are paid when they confirm, or automatically if they stay silent.' }]} />
      </Section>
      <Section tone="soft" eyebrow="Why providers like it" title="Built to protect you as well as the customer">
        <Points items={[
          { t: 'Paid before you start', d: 'You begin only when the order is paid and held in escrow.' }, { t: 'Reviews that you own', d: 'Every completed job can earn a rating. Your profile page shows your score and jobs done.' },
          { t: 'Negotiate online', d: 'Agree the price in the app, with both sides able to suggest a new price.' }, { t: 'Fair fees', d: `Free to list. VIRAL BOOST keeps ${pct}% only when you are paid. The smallest job is ${min}.` },
          { t: 'Phone numbers stay private', d: 'Customers see your number only after paying, so nobody takes the deal elsewhere and leaves you unpaid.' }, { t: 'Reports and disputes', d: 'If there is a disagreement, our team reviews it and the money stays held until we decide.' },
        ]} />
      </Section>
      {!!meta?.categories.length && (
        <Section eyebrow="Popular categories" title="What people hire for"><ul className="flex flex-wrap gap-2">{meta.categories.map((c) => <li key={c.id} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-white/15">{c.label}</li>)}</ul>
          <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Musicians can also sell DJ sets, studio time and shoots here. See <Link className="font-semibold underline" to="/promote-music-uganda">promoting your music</Link>.</p></Section>)}
      <Section tone="soft" eyebrow="Questions" title="Provider FAQ"><Faqs id="skills" items={FAQ} /></Section>
      <CtaBand title="Turn your skill into income" body="Free to start. Customers pay into escrow before you begin." primary={{ to: '/post-service', label: 'List your service' }} secondary={{ to: '/hire-services-uganda', label: 'How hiring works' }} />
    </>
  );
}
