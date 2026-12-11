import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ugx } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { Faqs, Points, Steps, type QA } from '../../components/Landing';

const FAQ: QA[] = [
  { q: 'Do I need an account to send bulk SMS?', a: 'No. You can send to up to 200 numbers without an account and pay with MTN MoMo or Airtel Money. A free account lets you send to up to 5,000 numbers at a time, pay from your wallet, and see your history.' },
  { q: 'How much does bulk SMS cost?', a: 'You pay a fixed price for each message part sent to each number. The price is shown on this page and again, with your exact total, before you pay. The smallest order is UGX 500.' },
  { q: 'What counts as one message part?', a: 'A message of up to 160 plain characters is one part. Longer messages are split into parts of 153 characters. If you use emoji or special letters, the whole message switches to Unicode and a part is only 70 characters. The page shows the number of parts as you type.' },
  { q: 'What happens to numbers that are wrong or repeated?', a: 'We clean your list: numbers that are not valid Uganda mobile numbers and repeated numbers are skipped, and you are not charged for them. You see how many were skipped before you pay.' },
  { q: 'What if my messages are not sent?', a: 'You are refunded for messages the SMS network refused. Members are refunded to their wallet at once. If you paid without an account, our team refunds you to your mobile money. If the network does not answer clearly, we never send again automatically: the order is checked by a person.' },
  { q: 'Can I use my own sender name?', a: 'Not yet. Messages go out under our registered sender name, and your business name and contact number are added at the end of every message so people know who wrote.' },
  { q: 'Do you give delivery reports for each phone?', a: 'Not yet. We tell you when your messages were handed to the SMS network. Whether a phone receives it depends on the phone being on and in coverage.' },
  { q: 'What messages are not allowed?', a: 'Scams, requests for PINs or passwords, fake prizes, adult content and anything illegal. Only message people you have a reason to contact, and add an opt-out line so they can ask you to stop.' },
];

export default function LandingSms() {
  useSeo('/bulk-sms-uganda');
  const unit = useQuery({ queryKey: ['sms-config-landing'], staleTime: 300_000, queryFn: () => api<{ unitUgx: number }>('/sms/config') }).data?.unitUgx ?? 50;
  return (
    <>
      <PageHero eyebrow="Bulk SMS Uganda" title="Bulk SMS in Uganda: send to many, pay with mobile money" intro="Reach your customers, parents, members or congregation in minutes. Paste your numbers, write your message, see the exact price, and pay with MTN MoMo or Airtel Money. No account needed.">
        <Link to="/bulk-sms" className="btn-primary">Send an SMS now<Arrow /></Link></PageHero>
      <Section eyebrow="How it works" title="Three steps, no sign-up">
        <Steps items={[{ t: 'Add your numbers', d: 'Paste them from Excel or WhatsApp, or upload a CSV or text file. We clean the list and remove repeats.' }, { t: 'Write your message', d: 'See how many parts it uses and exactly what people will receive, including your business name and contact number.' }, { t: 'Pay and send', d: 'See the total first. Pay with MTN MoMo or Airtel Money, or from your wallet. Your messages go out as soon as payment is confirmed.' }]} />
      </Section>
      <Section tone="soft" eyebrow="Price" title={`${ugx(unit)} per message part`} intro="One fixed price for every number, shown before you pay. Examples for a message of one part:">
        <div className="grid gap-3 sm:grid-cols-3">{[10, 100, 1000].map((n) => <div key={n} className="panel text-center"><p className="text-sm text-slate-500">{n.toLocaleString('en-US')} numbers</p><p className="mt-1 font-display text-2xl font-extrabold tabular-nums">{ugx(n * unit)}</p></div>)}</div>
        <p className="mt-4 max-w-2xl text-sm text-slate-600 dark:text-slate-300">The smallest order is UGX 500. A longer message, or one with emoji, uses more parts and costs more. Your exact total is always shown before you pay.</p>
      </Section>
      <Section eyebrow="What you get" title="Built for businesses that need it to work">
        <Points items={[
          { t: 'Clean lists', d: 'Invalid and repeated numbers are skipped and not charged.' }, { t: 'No surprises', d: 'The exact message and the exact total are shown before you pay.' },
          { t: 'Your name on every message', d: 'Your business name and contact number are added, with an optional opt-out line, so people know who wrote.' }, { t: 'Pay your way', d: 'MTN MoMo, Airtel Money, or your VIRAL BOOST wallet.' },
          { t: 'Refunds if not sent', d: 'Messages the network refuses are refunded. Nothing is ever sent twice by mistake.' }, { t: 'Safe by design', d: 'Scam and phishing messages are blocked, so the service stays trusted by phone users.' },
        ]} />
      </Section>
      <Section tone="soft" eyebrow="Who uses it" title="Schools, churches, shops, salons and events" intro="Fee reminders, service times, special offers, delivery notices, meeting alerts and appointment reminders. Anyone who needs to reach many people fast." >
        <p className="text-sm text-slate-600 dark:text-slate-300">Also see <Link className="font-semibold underline" to="/business">business advertising</Link>, <Link className="font-semibold underline" to="/marketplace">the marketplace</Link> and <Link className="font-semibold underline" to="/services">services</Link>.</p>
      </Section>
      <Section eyebrow="Questions" title="Bulk SMS FAQ"><Faqs id="sms" items={FAQ} /></Section>
      <CtaBand title="Send your first SMS today" body="No account needed. See the price first. Pay with mobile money." primary={{ to: '/bulk-sms', label: 'Send an SMS' }} secondary={{ to: '/contact', label: 'Ask us a question' }} />
    </>
  );
}
