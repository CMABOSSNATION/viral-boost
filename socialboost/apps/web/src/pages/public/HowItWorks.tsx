import { useSeo } from '../../seo/useSeo';
import { CtaBand, Is, PageHero, Section } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow } from '../../components/Icons';

const STEPS = [
  { t: 'Create an account', body: 'Register with your email, a username and your country. Verify your email to activate rewards and purchases.', pts: ['A welcome reward is added once, after verification', 'One account per person: duplicate accounts are detected and held for review', 'We never ask for your social media passwords'] },
  { t: 'Earn money', body: 'You are paid real money for genuine activity inside VIRAL BOOST.', pts: ['Explore a sponsored campaign for the required time, then claim', 'Complete eligible surveys and research tasks', 'Refer friends who verify their email and finish their first task'] },
  { t: 'Discover content', body: 'The marketplace shows campaigns available in your country. Filter by category and platform.', pts: ['Each card shows the reward before you start', 'You can report any campaign that looks wrong', 'Every campaign is reviewed before it is shown'] },
  { t: 'Launch a campaign', body: 'Spend money to put your link, video, product or brand in front of real members.', pts: ['Choose the type of task and your total budget. Pay per task is set by VIRAL BOOST', 'Target countries and cap daily visits', 'Your budget is held safely and unused coins are returned'] },
  { t: 'Grow your audience', body: 'Watch results in your analytics: views, click-throughs and verified completions.', pts: ['Every figure is labelled: measured here or reported by a platform', 'Export reports as CSV on paid plans', 'Pause, resume or cancel any time'] },
];

export default function HowItWorks() {
  useSeo('/how-it-works');
  return (
    <>
      <PageHero eyebrow="How it works" title="Five steps from sign-up to growth" intro="VIRAL BOOST is a two-way marketplace. Members earn money by discovering content. Creators and businesses spend money to be discovered.">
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
          <div className="panel"><h3 className="font-bold">In</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Money you earn from verified tasks, referrals and marketplace sales, or money you add with MTN MoMo or Airtel Money.</p></div>
          <div className="panel"><h3 className="font-bold">Your wallet</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Every movement is recorded in a permanent ledger with a reference. Balances can only change through that ledger.</p></div>
          <div className="panel"><h3 className="font-bold">Out</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Spend it on campaigns, boosts and gifts to artists, or withdraw it to mobile money.</p></div>
        </div>
      </Section>
      <CtaBand title="See it for yourself" body="Create a free account and look at the marketplace before you spend a shilling." secondary={{ to: '/coins', label: 'Add money' }} />
    </>
  );
}
