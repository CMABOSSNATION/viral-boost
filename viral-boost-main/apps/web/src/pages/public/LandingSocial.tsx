import { Link } from 'react-router-dom';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { Faqs, Points, Steps, type QA } from '../../components/Landing';

const FAQ: QA[] = [
  { q: 'Are these real people or bots?', a: 'Real members. They open your content, do the action with their own account and submit proof such as their username or the comment they wrote. We never use bots or automation and we never log in to anyone\'s account.' },
  { q: 'Which platforms can I promote on?', a: 'TikTok, YouTube, Instagram, Facebook and X. Paste a public link to your video or post, choose the action you want (view, like, follow, comment or share) and set the reward.' },
  { q: 'How much does it cost?', a: 'You choose the reward each person receives and your total budget. Each verified action costs that reward plus a platform fee, shown in the campaign form before you submit. Unused budget is returned to your wallet when the campaign ends or is cancelled.' },
  { q: 'Do you guarantee followers or likes?', a: 'No. We measure activity inside VIRAL BOOST and cannot see inside other platforms, so we do not guarantee a particular number of followers, likes or views. We promise real people and honest reporting.' },
  { q: 'Do I have to approve every claim?', a: 'You can approve or reject each one. Claims you do not review are paid automatically after 24 hours.' },
  { q: 'Is it allowed by the social platforms?', a: 'We follow each platform\'s rules and do not use automation. VIRAL BOOST is not affiliated with TikTok, YouTube, Instagram, Facebook or X. You are responsible for your content following their rules.' },
  { q: 'Can I reach customers another way?', a: 'Yes. For a direct message to many phones at once, see bulk SMS. To sell products to buyers, list them on the marketplace.' },
];

export default function LandingSocial() {
  useSeo('/social-media-marketing-uganda');
  return (
    <>
      <PageHero eyebrow="For businesses" title="Social media marketing in Uganda with real people" intro="Get your videos and posts in front of real members who choose to look. No fake followers, no bots, no automation. Set a reward and a budget, and approve each action.">
        <Link to="/register" className="btn-primary">Promote my business<Arrow /></Link><Link to="/business" className="btn-ghost">Business advertising</Link></PageHero>
      <Section eyebrow="How it works" title="Promote in three steps">
        <Steps items={[{ t: 'Paste your link', d: 'Add a public TikTok, YouTube, Instagram, Facebook or X link and choose the action: view, like, follow, comment or share.' }, { t: 'Set reward and budget', d: 'Choose what each person earns and your total budget. The full cost, including the platform fee, is shown before you submit.' }, { t: 'Approve and learn', d: 'Real members do the action and submit proof. You approve each claim, and see what your campaign delivered.' }]} />
      </Section>
      <Section tone="soft" eyebrow="Why it is different" title="Real people, honest reporting">
        <Points items={[
          { t: 'No fake followers', d: 'Members use their own accounts. We never use bots or automation.' }, { t: 'You stay in control', d: 'Approve or reject each claim. Unreviewed claims are paid after 24 hours.' },
          { t: 'Pay only for verified actions', d: 'Unused budget is returned to your wallet when the campaign ends or is cancelled.' }, { t: 'Honest about limits', d: 'We cannot see inside other platforms, so we never promise follower or like counts.' },
        ]} />
      </Section>
      <Section eyebrow="Good for" title="Small businesses that want to be seen" intro="Salons, restaurants, shops, musicians, events and online sellers who want more eyes on their TikTok, YouTube or Instagram. Pair it with the marketplace to sell, or bulk SMS to message your customers." >
        <p className="text-sm text-slate-600 dark:text-slate-300">See <Link className="font-semibold underline" to="/online-marketplace-uganda">the marketplace</Link>, <Link className="font-semibold underline" to="/bulk-sms-uganda">bulk SMS</Link> and <Link className="font-semibold underline" to="/promote-music-uganda">promoting music</Link>.</p>
      </Section>
      <Section tone="soft" eyebrow="Questions" title="Social media marketing FAQ"><Faqs id="social" items={FAQ} /></Section>
      <CtaBand title="Get seen by real people" body="Start small. Set your own reward and budget." primary={{ to: '/register', label: 'Promote my business' }} secondary={{ to: '/contact', label: 'Talk to us' }} />
    </>
  );
}
