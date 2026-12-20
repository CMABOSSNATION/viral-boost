import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ugx } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { MarketSpotlight } from '../../components/MarketPromo';
import { Faqs, Points, Steps, type QA } from '../../components/Landing';

export default function LandingMarket() {
  useSeo('/online-marketplace-uganda');
  const meta = useQuery({ queryKey: ['market-meta-landing'], staleTime: 300_000, queryFn: () => api<{ commissionPercent: number; boostCost: number; boostDays: number }>('/market/meta') }).data;
  const pct = meta?.commissionPercent;
  const FAQ: QA[] = [
    { q: 'Is buying safe?', a: 'You pay inside VIRAL BOOST with MTN MoMo or Airtel Money, and we hold your payment until you confirm you received the item. If something is wrong, report it before you confirm and our team reviews it before the seller is paid. Never pay a seller outside the app.' },
    { q: 'Can I look without an account?', a: 'Yes. Browse and search for free. A free account is needed to order or to sell.' },
    { q: 'What does it cost to sell?', a: `Listing is free.${pct !== undefined ? ` VIRAL BOOST keeps ${pct}% when an item sells.` : ' VIRAL BOOST keeps a small commission only when an item sells.'} You see how much you will receive before you list. Buyers pay the item price and nothing extra.` },
    { q: 'How do I get paid as a seller?', a: 'When a buyer pays, the money is held. After the buyer confirms delivery, or after the automatic release date if they do not respond, your share goes to your VIRAL BOOST wallet in shillings. You can spend it on VIRAL BOOST, for example to boost another item or hire a service. Withdrawals to mobile money are not available at the moment.' },
    { q: 'How can I get more buyers?', a: `You can boost an item to feature it at the top${meta ? ` for ${meta.boostDays} days for ${ugx(meta.boostCost)}` : ''}, and share the item link on WhatsApp.` },
    { q: 'What can I not sell?', a: 'Illegal, stolen, counterfeit or adult items. Reported items are reviewed and removed if they break the rules.' },
  ];
  return (
    <>
      <PageHero eyebrow="Marketplace" title="Online marketplace in Uganda: buy and sell safely" intro="Browse items for free, pay with MTN MoMo or Airtel Money, and your money is held until your item arrives. Sellers list for free and are paid when the buyer confirms.">
        <Link to="/marketplace" className="btn-primary">Browse the marketplace<Arrow /></Link><Link to="/register" className="btn-ghost">Sell an item</Link></PageHero>
      <Section eyebrow="How it works" title="Safe for buyers and sellers">
        <Steps items={[{ t: 'Find or list an item', d: 'Search by category and place. Sellers add photos and a price for free.' }, { t: 'Pay into escrow', d: 'The buyer pays with mobile money. VIRAL BOOST holds the money, so the seller can deliver with confidence.' }, { t: 'Confirm and release', d: 'When the item arrives the buyer confirms and the seller is paid. If there is a problem, our team reviews it first.' }]} />
      </Section>
      <Section tone="soft" eyebrow="Newest items" title="What is for sale now"><div className="max-w-xl"><MarketSpotlight /></div></Section>
      <Section eyebrow="Why it is different" title="No more paying and hoping">
        <Points items={[
          { t: 'Money held until delivery', d: 'Pay inside the app, not by sending money to a stranger.' }, { t: 'Free to browse and list', d: 'You pay a commission only when something sells, shown before you list.' },
          { t: 'Mobile money in shillings', d: 'MTN MoMo, Airtel Money or your wallet.' }, { t: 'Reports and review', d: 'Report any item. Our team reviews reports before the seller is paid.' },
        ]} />
      </Section>
      <Section tone="soft" eyebrow="Also on VIRAL BOOST" title="More ways to buy and earn" intro={<>Need a service instead of an item? See <Link className="font-semibold underline" to="/hire-services-uganda">hiring services</Link>. Want to reach many customers by SMS? See <Link className="font-semibold underline" to="/bulk-sms-uganda">bulk SMS</Link>.</>} />
      <Section eyebrow="Questions" title="Marketplace FAQ"><Faqs id="market" items={FAQ} /></Section>
      <CtaBand title="Buy and sell with confidence" body="Browse free. A free account lets you order or sell." primary={{ to: '/marketplace', label: 'Browse the marketplace' }} secondary={{ to: '/register', label: 'Create a free account' }} />
    </>
  );
}
