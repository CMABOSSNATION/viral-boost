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
      <PageHero eyebrow="Social Coins" title="Social Coin packages" intro="Buy coins with MTN Mobile Money or Airtel Money in UGX. Prices and bonuses below are always the current ones.">
        <Link to="/register" className="btn-primary">Create account to buy<Arrow /></Link></PageHero>
      <Section title="Choose a package">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pk.isLoading && Array.from({ length: 3 }).map((_, i) => <div key={i} className="panel h-44 animate-pulse" aria-hidden="true" />)}
          {pk.isError && <p className="panel">Packages could not be loaded right now. Please try again shortly.</p>}
          {pk.data?.packages.map((p) => (
            <article key={p.id} className="panel flex flex-col gap-2">
              <div className="flex items-center justify-between"><h3 className="text-xl font-bold">{p.name}</h3>{p.badge && <CoinChip>{p.badge}</CoinChip>}</div>
              <p className="font-display text-4xl font-extrabold">{p.coins.toLocaleString()} <span className="text-lg text-slate-500">SC</span></p>
              {p.bonusCoins > 0 && <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">+ {p.bonusCoins.toLocaleString()} bonus coins</p>}
              <p className="mt-auto pt-3 text-lg font-bold">{p.discountPercent > 0 && <s className="mr-2 text-sm font-normal text-slate-500">{ugx(p.listPriceUgx)}</s>}{ugx(p.priceUgx)}</p>
              <Link to="/register" className="btn-ghost mt-2">Choose {p.name}</Link></article>))}
        </div>
      </Section>
      <Section tone="soft" eyebrow="Good to know" title="How Social Coins work">
        <ul className="grid max-w-3xl gap-3">
          <Is yes>Coins are platform credits for promotion on VIRAL BOOST. They are not money or e-money.</Is>
          <Is yes>Coins you buy never expire.</Is>
          <Is yes>Earned coins can expire only if the platform sets an expiry period, with at least 7 days&rsquo; warning in your wallet.</Is>
          <Is yes={false}>Coins cannot be withdrawn, sold or transferred to another user.</Is>
          <Is yes>Every coin movement is recorded with a reference, so you can always see where a balance came from.</Is>
        </ul>
      </Section>
      <Section eyebrow="Paying" title="Five taps, no card needed" intro="Select a package, choose MTN or Airtel, enter your number and approve the prompt on your phone.">
        <p className="max-w-2xl text-slate-600 dark:text-slate-300">Coins are added only after our payment provider confirms the payment, never because you tapped a button. If a payment is slow, it completes automatically once confirmed, and you can find the receipt reference in your wallet.</p>
      </Section>
      <CtaBand title="Buy once, spend as you like" body="Put your coins to work on a campaign whenever you are ready." secondary={{ to: '/pricing', label: 'See plans' }} />
    </>
  );
}
