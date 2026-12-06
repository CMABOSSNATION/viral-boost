import { useSeo } from '../../seo/useSeo';
import { CtaBand, Is, PageHero, Section } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow } from '../../components/Icons';
import { useConfig, usePlans } from '../../lib/public';
import { ugx } from '../../lib/ui';

export default function Pricing() {
  useSeo('/pricing'); const pl = usePlans(); const cfg = useConfig();
  const plans = pl.data?.plans ?? [];
  const rows: { label: string; get: (p: (typeof plans)[number]) => string }[] = [
    { label: 'Open campaigns', get: (p) => String(p.limits.maxOpenCampaigns) },
    { label: 'Analytics', get: (p) => (p.limits.analytics === 'advanced' ? 'Advanced (trends, countries)' : 'Basic') },
    { label: 'CSV reports', get: (p) => (p.limits.exportCsv ? 'Yes' : 'No') },
    { label: 'Priority campaign review', get: (p) => (p.limits.priorityReview ? 'Yes' : 'No') },
  ];
  return (
    <>
      <PageHero eyebrow="Pricing" title="Simple pricing" intro="Start free. Move up only when you need more campaigns or deeper reporting. Pay per period with mobile money. Nothing renews automatically." />
      <Section title="Plans">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pl.isLoading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="panel h-72 animate-pulse" aria-hidden="true" />)}
          {plans.map((p) => (
            <article key={p.id} className={`panel flex flex-col ${p.tier === 'business' ? 'ring-2 ring-brand-500' : ''}`}>
              <h3 className="text-xl font-bold">{p.name}</h3>
              <p className="mt-2 font-display text-3xl font-extrabold">{p.priceUgx === 0 ? 'Free' : ugx(p.priceUgx)}</p>{p.priceUgx > 0 && <p className="text-sm text-slate-500">per {p.interval}</p>}
              <ul className="mt-4 grid gap-2 text-sm">{p.features.map((f) => <Is yes key={f}>{f}</Is>)}</ul>
              <Link to="/register" className="btn-ghost mt-auto">{p.priceUgx === 0 ? 'Start free' : 'Get started'}</Link></article>))}
        </div>
      </Section>
      {plans.length > 0 && (
        <Section tone="soft" title="Compare plans">
          <div className="overflow-x-auto rounded-2xl border border-ink/10 dark:border-white/10">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <caption className="sr-only">Plan comparison</caption>
              <thead className="bg-ink/5 dark:bg-white/5"><tr><th scope="col" className="p-3">Feature</th>{plans.map((p) => <th key={p.id} scope="col" className="p-3">{p.name}</th>)}</tr></thead>
              <tbody>{rows.map((r) => <tr key={r.label} className="border-t border-ink/10 dark:border-white/10"><th scope="row" className="p-3 font-medium">{r.label}</th>{plans.map((p) => <td key={p.id} className="p-3">{r.get(p)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </Section>
      )}
      <Section eyebrow="Campaign costs" title="What a campaign costs">
        <p className="max-w-2xl text-slate-600 dark:text-slate-300">The pay for each task is set by VIRAL BOOST and you choose your total budget in Uganda shillings. Each verified visit costs that reward plus a platform fee{cfg.data ? ` (currently ${cfg.data.feePercent}%)` : ''}. The exact cost per visit is shown before you submit, and unused budget is returned to your wallet.</p>
        <p className="mt-4"><Link to="/business" className="font-semibold text-brand-600 hover:underline dark:text-sun-400">Try the cost estimator<Arrow className="ml-1 inline" /></Link></p>
      </Section>
      <CtaBand title="Start free today" body="No card. No contract. Upgrade only when it helps." />
    </>
  );
}
