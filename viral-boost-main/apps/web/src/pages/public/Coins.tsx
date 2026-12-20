import { useSeo } from '../../seo/useSeo';
import { CoinChip, CtaBand, Is, PageHero, Section } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow } from '../../components/Icons';
import { usePackages } from '../../lib/public';
import { ugx } from '../../lib/ui';

export default function Coins() {
  useSeo('/coins'); const pk = usePackages();
  return (
    <>
      <PageHero eyebrow="Your wallet" title="Top up your wallet" intro="Top up with MTN Mobile Money or Airtel Money in UGX. Prices and bonuses below are always the current ones.">
        <Link to="/register" className="btn-primary">Create account to buy<Arrow /></Link></PageHero>
      <Section title="Choose a package">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pk.isLoading && Array.from({ length: 3 }).map((_, i) => <div key={i} className="panel h-44 animate-pulse" aria-hidden="true" />)}
          {pk.isError && <p className="panel">Packages could not be loaded right now. Please try again shortly.</p>}
          {pk.data?.packages.map((p) => (
            <article key={p.id} className="panel flex flex-col gap-2">
              <div className="flex items-center justify-between"><h3 className="text-xl font-bold">{p.name}</h3>{p.badge && <CoinChip>{p.badge}</CoinChip>}</div>
              <p className="font-display text-4xl font-extrabold">{ugx(p.priceUgx)}</p>
              <p className="mt-auto pt-3 text-sm text-slate-500">Added to your wallet</p>
              <Link to="/register" className="btn-ghost mt-2">Choose {p.name}</Link></article>))}
        </div>
      </Section>
      <Section tone="soft" eyebrow="Good to know" title="How your wallet works">
        <ul className="grid max-w-3xl gap-3">
          <Is yes>Your wallet holds real money in Uganda shillings.</Is>
          <Is yes>Money you add never expires.</Is>
          <Is yes>Top up with MTN MoMo or Airtel Money, and spend it on purchases, services, boosts, bulk SMS and gifts.</Is>
          <Is yes>Marketplace payments are held until the buyer confirms delivery.</Is>
          <Is yes>Every movement of money is recorded with a reference, so you can always see where a balance came from.</Is>
        </ul>
      </Section>
      <Section eyebrow="Paying" title="Five taps, no card needed" intro="Select a package, choose MTN or Airtel, enter your number and approve the prompt on your phone.">
        <p className="max-w-2xl text-slate-600 dark:text-slate-300">Money is added only after our payment provider confirms the payment, never because you tapped a button. If a payment is slow, it completes automatically once confirmed, and you can find the receipt reference in your wallet.</p>
      </Section>
      <CtaBand title="Top up once, spend as you like" body="Use your wallet for the marketplace, gigs and services, bulk SMS, documents and gifts to artists." secondary={{ to: '/marketplace', label: 'Browse the marketplace' }} />
    </>
  );
}
