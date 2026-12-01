import { useSeo } from '../../seo/useSeo';
import { CtaBand, Is, PageHero, Section } from '../../components/PublicBits';
import { Link } from 'react-router-dom';
import { Arrow } from '../../components/Icons';

const PLATFORMS = [
  ['YouTube', 'See your channel stats and pick a recent video to promote in one tap.'], ['X', 'Link your profile and promote a post by pasting its link.'],
  ['TikTok', 'Link your profile and promote a video by pasting its link.'], ['Instagram', 'Professional (Business or Creator) accounts. Promote a post by link.'], ['Facebook', 'Link your profile and promote a post or page by link.'],
];

export default function Creators() {
  useSeo('/creators');
  return (
    <>
      <PageHero eyebrow="For creators" title="Promotion for creators" intro="Put your videos, posts and music in front of members who choose to look. Connect your accounts read-only and see exactly what your promotion delivers.">
        <Link to="/register" className="btn-primary">Join as a creator<Arrow /></Link></PageHero>
      <Section title="How creators use VIRAL BOOST">
        <ol className="grid gap-4 md:grid-cols-3">
          <li className="panel"><h3 className="font-bold">1. Earn coins</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Explore campaigns, complete surveys and invite friends. Build a balance without spending money.</p></li>
          <li className="panel"><h3 className="font-bold">2. Promote your content</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Paste a link or pick content from a connected account. Set a reward and a budget.</p></li>
          <li className="panel"><h3 className="font-bold">3. Learn from results</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">See visits and completions per campaign, and compare with what your connected platform reports.</p></li>
        </ol>
      </Section>
      <Section tone="soft" eyebrow="Connections" title="Connect your accounts, read-only" intro="Each platform is switched on after it approves our app, so availability varies by platform and over time. You can always promote a link without connecting anything.">
        <div className="grid gap-3 sm:grid-cols-2">{PLATFORMS.map(([n, d]) => <div key={n} className="panel"><h3 className="font-bold">{n}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{d}</p></div>)}</div>
        <ul className="mt-6 grid max-w-3xl gap-3"><Is yes>Official sign-in. We never see or store your password.</Is><Is yes>Read-only access. We cannot post, message, follow or like for you.</Is><Is yes>Disconnect any time and your stored access is removed.</Is></ul>
      </Section>
      <Section eyebrow="Honest by design" title="What promotion here does and doesn&rsquo;t do">
        <ul className="grid max-w-3xl gap-3"><Is yes>Paste a TikTok, YouTube, Instagram, Facebook or X link and real members like, follow, comment or share it</Is><Is yes>You review each claim; unreviewed claims are paid automatically after 24 hours</Is>
          <Is yes={false}>No bots, no fake accounts, no automation on any platform</Is><Is yes={false}>No guaranteed numbers: people do the actions, so results vary</Is></ul>
      </Section>
      <CtaBand title="Grow with people who actually look" body="Start with a free account and your welcome reward." secondary={{ to: '/features', label: 'See features' }} />
    </>
  );
}
