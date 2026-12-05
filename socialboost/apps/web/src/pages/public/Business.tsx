import { useState } from 'react';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, Is, PageHero, Section } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow } from '../../components/Icons';
import { useConfig } from '../../lib/public';

export default function Business() {
  useSeo('/business'); const cfg = useConfig();
  const fee = cfg.data?.feePercent ?? 20, min = cfg.data?.rewardMin ?? 1, max = cfg.data?.rewardMax ?? 100;
  const [reward, setReward] = useState(5); const [budget, setBudget] = useState(1000);
  const r = Math.min(Math.max(reward || min, min), max); const cost = r + Math.ceil((r * fee) / 100); const visits = Math.floor((budget || 0) / cost);
  const lab = 'block text-sm font-medium'; const inp = 'mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-3 dark:border-white/20 dark:bg-ink-800';
  return (
    <>
      <PageHero eyebrow="For businesses" title="Advertising that shows its work" intro="Set a budget, set a reward, choose your countries. You pay only for verified visits from real members, and every number in your report says where it came from.">
        <Link to="/register" className="btn-primary">Launch a campaign<Arrow /></Link></PageHero>
      <Section eyebrow="Estimator" title="See what your budget buys" intro="This uses the platform fee currently in force. Amounts are in Uganda shillings (UGX).">
        <div className="panel grid max-w-3xl gap-5 sm:grid-cols-2">
          <div><label className={lab} htmlFor="reward">Pay per visitor (UGX {min} to {max})</label><input id="reward" type="number" inputMode="numeric" min={min} max={max} className={inp} value={reward} onChange={(e) => setReward(Number(e.target.value))} /></div>
          <div><label className={lab} htmlFor="budget">Total budget (UGX)</label><input id="budget" type="number" inputMode="numeric" min={1} className={inp} value={budget} onChange={(e) => setBudget(Number(e.target.value))} /></div>
          <div className="rounded-2xl bg-brand-500/10 p-4 sm:col-span-2" aria-live="polite">
            <p>Each verified visit costs <b>UGX {cost}</b> ({r} to the visitor + {cost - r} platform fee).</p>
            <p className="mt-1 text-xl font-extrabold">About {visits.toLocaleString()} verified visits</p></div>
        </div>
      </Section>
      <Section tone="soft" title="What you get">
        <div className="grid gap-6 md:grid-cols-2">
          <ul className="grid gap-3"><Is yes>Country targeting and a daily exposure cap</Is><Is yes>Review before launch, plus reports that pause problem campaigns</Is><Is yes>One claim per person per campaign, and members who submit false claims lose access</Is><Is yes>Pause, resume or cancel, with unused budget refunded</Is></ul>
          <ul className="grid gap-3"><Is yes>Views, click-throughs and completions, measured inside VIRAL BOOST</Is><Is yes>Daily trends and country breakdown on paid plans</Is><Is yes>CSV reports for your team</Is><Is yes>Mobile Money payments with MTN and Airtel</Is></ul>
        </div>
      </Section>
      <Section eyebrow="Straight talk" title="What we will not claim" intro="Responsible advertising means being clear about what is and is not measured.">
        <ul className="grid max-w-3xl gap-3"><Is yes={false}>We cannot see inside TikTok, YouTube, Facebook, Instagram or X, so we do not promise an exact number of likes, follows, comments or shares.</Is><Is yes={false}>We never use bots or log in to anyone\u2019s account.</Is>
          <Is yes>Real members do the action with their own accounts, you approve each claim, and you pay only for approved ones.</Is></ul>
      </Section>
      <CtaBand title="Put your brand in front of real people" body="Create an account, fund a campaign from your wallet, and see results in your analytics." secondary={{ to: '/pricing', label: 'See plans' }} />
    </>
  );
}
