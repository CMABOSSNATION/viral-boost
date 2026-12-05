import { useSeo } from '../../seo/useSeo';
import { CtaBand, Is, PageHero } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow, Chart, Coin, Globe, Link2, Users, Bolt } from '../../components/Icons';

const F = [
  { i: Coin, t: 'Cash rewards', d: 'A transparent wallet where every shilling has a record.', pts: ['Reward amounts shown before you start', 'Immutable ledger: corrections are new entries, never edits', 'Daily limits protect the economy from abuse'] },
  { i: Globe, t: 'Campaign marketplace', d: 'Discovery that respects country and interest.', pts: ['Search and filter by category and platform', 'Country targeting and daily exposure caps', 'Reports pause questionable campaigns for review'] },
  { i: Link2, t: 'Social account connections', d: 'Official sign-in, read-only, one tap to disconnect.', pts: ['YouTube, X, Facebook, Instagram and TikTok', 'We never see or store your password', 'Pick a recent YouTube video to promote in one tap'] },
  { i: Bolt, t: 'Business promotion', d: 'Pay for verified visits, not promises.', pts: ['You set the reward and the total budget', 'Unused budget returns to your wallet', 'Priority review on Business and Agency plans'] },
  { i: Chart, t: 'Analytics you can trust', d: 'Each number says where it came from.', pts: ['Verified: measured inside VIRAL BOOST', 'Provider-reported: shown by the platform you connected', 'Daily trends, countries and CSV export on paid plans'] },
  { i: Users, t: 'Referral program', d: 'Rewards for real people you bring in.', pts: ['Paid after the friend verifies and completes a task', 'Same-network signups are reviewed, not auto-paid', 'Daily caps keep the program fair'] },
];

export default function Features() {
  useSeo('/features');
  return (
    <>
      <PageHero eyebrow="Features" title="Everything you need to grow" intro="Tools for members who want to earn and for creators and businesses who want to be found, built around numbers you can verify.">
        <Link to="/register" className="btn-primary">Get started<Arrow /></Link></PageHero>
      <div className="wrap grid gap-5 py-16 md:grid-cols-2">
        {F.map((f) => (<article key={f.t} className="panel"><span className="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-sun-400"><f.i width="1.5em" height="1.5em" /></span>
          <h2 className="text-2xl font-bold">{f.t}</h2><p className="mt-1 text-slate-600 dark:text-slate-300">{f.d}</p><ul className="mt-4 grid gap-2 text-sm">{f.pts.map((p) => <Is yes key={p}>{p}</Is>)}</ul></article>))}
      </div>
      <CtaBand title="Try it free" body="The Free plan includes the marketplace, earning from tasks and basic analytics." />
    </>
  );
}
