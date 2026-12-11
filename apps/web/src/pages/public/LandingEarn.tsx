import { Link } from 'react-router-dom';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { Faqs, Points, Steps, type QA } from '../../components/Landing';

const FAQ: QA[] = [
  { q: 'How much can I earn?', a: 'Each task pays a small amount, and the exact amount is shown before you start. Treat it as extra pocket money, not a salary. We do not promise any income, and anyone who does is not being honest.' },
  { q: 'What tasks are there?', a: 'Simple verified actions such as listening to a song, watching a video, liking, following or completing a custom task. The task tells you exactly what to do and how long it takes.' },
  { q: 'How are tasks checked?', a: 'A task counts only after it was opened from VIRAL BOOST, the minimum time has passed and our anti-abuse checks pass. For tasks on other platforms, you submit proof such as your username or the comment you wrote, and the person who posted the task approves it. Unreviewed claims are paid automatically after 24 hours.' },
  { q: 'How do I get my money?', a: 'Earnings go to your VIRAL BOOST wallet once the task is verified. You can request a withdrawal to MTN Mobile Money or Airtel Money. There is a minimum amount, and our team reviews each request.' },
  { q: 'Are there other ways to earn?', a: 'Yes. You can sell on the marketplace, offer a service, receive gifts as an artist, and refer real people who join.' },
  { q: 'Can I use bots or several accounts?', a: 'No. Bots, fake accounts and automation are banned, and accounts that cheat are closed and their earnings can be reversed. Each person should have one account.' },
  { q: 'Is it free to join?', a: 'Creating an account is free. Check the reward shown on each task before you start, and never send money to anyone who promises earnings.' },
];

export default function LandingEarn() {
  useSeo('/earn-money-online-uganda');
  return (
    <>
      <PageHero eyebrow="Earn online" title="Earn money completing online tasks in Uganda" intro="Listen, watch, like, follow and complete simple tasks, and get paid to your wallet once they are verified. The reward is shown before you start, and you withdraw to mobile money.">
        <Link to="/register" className="btn-primary">Create a free account<Arrow /></Link><Link to="/how-it-works" className="btn-ghost">How it works</Link></PageHero>
      <Section eyebrow="Be realistic" title="Small rewards, honest rules" intro="Online tasks pay little, and many sites online make big promises they do not keep. We would rather be clear: this is a way to earn extra pocket money in your free time. The reward for each task is shown before you start." />
      <Section tone="soft" eyebrow="How it works" title="From sign-up to your wallet">
        <Steps items={[{ t: 'Create a free account', d: 'Sign up and verify your email. You must be 18 or over.' }, { t: 'Pick a task', d: 'See what to do, how long it takes and what it pays, before you start.' }, { t: 'Get paid when verified', d: 'The reward goes to your wallet once the task is verified. Withdraw to MTN MoMo or Airtel Money.' }]} />
      </Section>
      <Section eyebrow="What helps you" title="Fair for members">
        <Points items={[
          { t: 'You see the pay first', d: 'Every task shows its reward before you begin.' }, { t: 'No bots, no tricks', d: 'Tasks are done by real people, and cheating accounts are removed.' },
          { t: 'Withdraw to mobile money', d: 'Request a withdrawal to MTN MoMo or Airtel Money. Our team reviews each one.' }, { t: 'More than tasks', d: 'Sell on the marketplace, offer a service, gift and be gifted as an artist, or refer friends.' },
        ]} />
      </Section>
      <Section tone="soft" eyebrow="Earn more" title="Other ways to make money here" intro={<>Have a skill? <Link className="font-semibold underline" to="/earn-with-your-skills-uganda">Earn from your skills</Link>. Have things to sell? <Link className="font-semibold underline" to="/online-marketplace-uganda">Use the marketplace</Link>. Make music? <Link className="font-semibold underline" to="/promote-music-uganda">Promote your music</Link>.</>} />
      <Section eyebrow="Questions" title="Earning FAQ"><Faqs id="earn" items={FAQ} /></Section>
      <CtaBand title="Start with one task" body="Free to join. See the reward before you start." primary={{ to: '/register', label: 'Create a free account' }} secondary={{ to: '/faq', label: 'Read the FAQ' }} />
    </>
  );
}
