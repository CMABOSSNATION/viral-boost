import { Link } from 'react-router-dom';
import site from '../../../site.config.json';
import faq from '../../content/faq.json';
import { useSeo } from '../../seo/useSeo';
import { JsonLd } from '../../components/JsonLd';
import { HeroPreview } from '../../components/HeroPreview';
import { MusicChip, MusicSpotlight } from '../../components/MusicSpotlight';
import { SmsChip, SmsCard } from '../../components/SmsPromo';
import { MarketChip, MarketSpotlight } from '../../components/MarketPromo';
import { GigsChip, GigsCard } from '../../components/GigsPromo';
import { VideoChip, VideoSpotlight } from '../../components/VideoPromo';
import { ReceiptsCard, ReceiptsChip } from '../../components/ReceiptsPromo';
import { DocsCard, DocsChip } from '../../components/DocsPromo';
import { CoinChip, CtaBand, Is, Orbit, Section } from '../../components/PublicBits';
import { Arrow, Bag, Bolt, Chart, Coin, Globe, Link2, Lock, Megaphone, Note, Shield, Users, Eye, Phone } from '../../components/Icons';
import { usePackages, usePlans } from '../../lib/public';
import { ugx } from '../../lib/ui';

const APP_PARTS = [
  { i: Coin, t: 'Earn on tasks', d: 'Listen, watch, like, follow or finish custom tasks posted by creators and businesses. Rewards are paid the moment a task is verified.' },
  { i: Note, t: 'Free music', d: 'Artists upload their songs. Everyone can stream and download them free, with charts built from real listens.' },
  { i: Bag, t: 'Buy and sell', d: 'List anything for sale. Buyers pay inside the app with MTN MoMo or Airtel Money, and the money is held until delivery is confirmed.' },
  { i: Megaphone, t: 'Promote anything', d: 'Pay members to listen, like, follow, share or complete a custom task for your song, video, shop or app.' },
];
const SAFE_BUY = [
  { t: 'Pay in the app', d: 'Buyers pay with MTN MoMo or Airtel Money. No cash goes to a stranger in advance.' },
  { t: 'We hold the money', d: 'The seller sees the order and arranges delivery. Until you confirm, the money stays with VIRAL BOOST.' },
  { t: 'Confirm delivery', d: 'Tap "I received it". If something is wrong, report it and our team reviews it before anyone is paid.' },
  { t: 'Seller gets paid', d: 'The seller\u2019s share goes to their wallet and can be withdrawn to mobile money.' },
];

const STEPS = [
  { t: 'Create an account', d: 'Sign up free and verify your email. A welcome reward is added once, after verification.' },
  { t: 'Earn money', d: 'Complete real, verified tasks and get paid in shillings, straight to your wallet.' },
  { t: 'Discover content', d: 'Explore campaigns from creators and businesses that match your country and interests.' },
  { t: 'Launch a campaign', d: 'Spend money on your own link, video, product or brand. Set the reward and the budget.' },
  { t: 'Grow your audience', d: 'Track visits and completions measured inside VIRAL BOOST, with clear data labels.' },
];
const FEATURES = [
  { i: Coin, t: 'Cash rewards', d: 'Earn real money for verified activity. The amount is shown before you start, and you can withdraw to mobile money.' },
  { i: Globe, t: 'Campaign marketplace', d: 'Browse, filter and join campaigns. Advertisers target the countries they want.' },
  { i: Link2, t: 'Connect accounts', d: 'Link YouTube, X, Facebook, Instagram or TikTok read-only with the platform\u2019s own sign-in.' },
  { i: Bolt, t: 'Business promotion', d: 'Fund a budget, set a reward and pay only for verified visits.' },
  { i: Chart, t: 'Honest analytics', d: 'Every number says where it comes from: measured here, or reported by a platform.' },
  { i: Users, t: 'Referrals', d: 'Invite real friends. You are rewarded after they verify and complete their first task.' },
];
const TRUST = [
  { i: Coin, t: 'How rewards work', d: 'You are paid only after a task is verified on our servers: a time check, a one-attempt rule and anti-abuse limits. Opening a link alone earns nothing.' },
  { i: Eye, t: 'Campaign verification', d: 'Every campaign is reviewed before it goes live, reports pause suspicious ones, and we measure only what happens inside VIRAL BOOST.' },
  { i: Shield, t: 'Account protection', d: 'Passwords are hashed, sessions are protected, sensitive actions are rate-limited, and connected-account tokens are encrypted.' },
  { i: Lock, t: 'Payment security', d: 'We never see your PIN. Mobile money payments are confirmed by our payment provider before anything is credited, and marketplace payments are held until the buyer confirms delivery.' },
];

export default function Home() {
  useSeo('/');
  const pk = usePackages(); const pl = usePlans();
  const org = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', name: site.name, url: site.url, logo: `${site.url}/icon-512.png`, legalName: site.legalName },
    { '@type': 'WebSite', name: site.name, url: site.url, description: site.pages[0].description } ] };
  return (
    <>
      <JsonLd id="org" data={org} />
      <header className="relative overflow-hidden">
        <Orbit className="-left-48 top-0 h-[640px] w-[640px]" />
        <div className="wrap relative grid items-center gap-12 py-14 sm:py-24 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <div className="flex flex-wrap gap-x-3"><VideoChip to="/video" /><ReceiptsChip to="/receipts" /><DocsChip to="/documents" /><MusicChip to="/songs" /><SmsChip to="/bulk-sms" /><MarketChip to="/marketplace" /><GigsChip to="/gigs" /></div>
            <p className="eyebrow mb-4">Earn · Listen · Shop · Promote · Built in Uganda</p>
            <h1 className="text-5xl font-extrabold leading-[1.02] sm:text-7xl">Your Social Growth <span className="grad-text">Starts Here.</span></h1>
            <p className="mt-6 max-w-xl text-lg text-slate-600 dark:text-slate-300">Earn from simple tasks, stream and download free music, buy and sell safely with mobile money, and promote your brand to real people, all in one app.</p>
            <div className="mt-8 flex flex-wrap gap-3"><Link to="/register" className="btn-primary">Register free<Arrow /></Link><Link to="/discover" className="btn-ghost">Explore campaigns</Link></div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-slate-600 dark:text-slate-300">
              <li className="flex items-center gap-2"><Phone /> MTN MoMo &amp; Airtel Money</li><li className="flex items-center gap-2"><Shield /> No fake followers</li><li className="flex items-center gap-2"><Coin /> Coins never leave the platform</li></ul>
          </div>
          <HeroPreview />
        </div>
      </header>

      <div className="wrap -mt-4 mb-4 grid gap-4 lg:grid-cols-2"><VideoSpotlight to="/video" /><ReceiptsCard to="/receipts" /><DocsCard to="/documents" verify="/verify" /><MusicSpotlight libraryTo="/songs" /><MarketSpotlight /><GigsCard to="/gigs" /><SmsCard to="/bulk-sms" /></div>

      <Section eyebrow="Everything in one place" title="Earn, listen, shop and promote" intro="One account and one wallet for tasks, music, the marketplace and your own promotions.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {APP_PARTS.map((f) => (<article key={f.t} className="panel"><span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-sun-400"><f.i width="1.4em" height="1.4em" /></span>
            <h3 className="text-lg font-bold">{f.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{f.d}</p></article>))}
        </div>
      </Section>

      <Section tone="soft" eyebrow="Safe buying and selling" title="Your payment is protected until the item arrives" intro="Every marketplace payment happens inside VIRAL BOOST, so buyers and sellers are both covered.">
        <ol className="grid gap-4 md:grid-cols-4">
          {SAFE_BUY.map((s, i) => (
            <li key={s.t} className="panel"><span className="mb-3 grid h-9 w-9 place-items-center rounded-full bg-boost-btn font-display font-extrabold text-white" aria-hidden="true">{i + 1}</span>
              <h3 className="text-lg font-bold"><span className="sr-only">Step {i + 1}: </span>{s.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{s.d}</p></li>))}
        </ol>
        <div className="panel mt-6"><h3 className="text-lg font-bold">Simple, visible fees</h3>
          <ul className="mt-3 grid gap-2 text-sm text-slate-600 dark:text-slate-300">
            <li><b>Buyers</b> pay the item price and nothing extra.</li>
            <li><b>Sellers</b> pay a small commission only when an item sells. It is shown before you list, and you see exactly what you will receive.</li>
            <li><b>Advertisers</b> pay a small service fee on top of the reward members earn.</li>
            <li><b>Listening to and downloading music</b> is free.</li></ul></div>
      </Section>

      <Section eyebrow="How it works" title="Five steps from sign-up to growth" intro="Earn first or add money first. Either way you stay in control of what you spend.">
        <ol className="grid gap-4 md:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.t} className="panel relative"><span className="mb-3 grid h-9 w-9 place-items-center rounded-full bg-boost-btn font-display font-extrabold text-white" aria-hidden="true">{i + 1}</span>
              <h3 className="text-lg font-bold"><span className="sr-only">Step {i + 1}: </span>{s.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{s.d}</p></li>))}
        </ol>
        <p className="mt-6"><Link to="/how-it-works" className="inline-flex items-center gap-2 font-semibold text-brand-600 hover:underline dark:text-sun-400">See the details<Arrow /></Link></p>
      </Section>

      <Section tone="soft" eyebrow="Our promise" title="What VIRAL BOOST is, and is not" intro="Promotion works best when everyone can trust the numbers. These rules are not negotiable.">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="panel"><h3 className="mb-4 text-lg font-bold">We do</h3><ul className="grid gap-3">
            <Is yes>Get real people to like, follow, comment on and share your TikTok, YouTube, Instagram, Facebook and X content</Is><Is yes>Verify tasks on our servers before any money is paid</Is>
            <Is yes>Label every statistic as measured here or reported by a platform</Is><Is yes>Connect social accounts read-only with official sign-in</Is></ul></div>
          <div className="panel"><h3 className="mb-4 text-lg font-bold">We never</h3><ul className="grid gap-3">
            <Is yes={false}>Use bots, fake accounts or automation</Is><Is yes={false}>Promise exact numbers on other platforms (real people decide)</Is>
            <Is yes={false}>Ask for your social media passwords</Is><Is yes={false}>Take payments outside the app: every payment stays protected inside VIRAL BOOST</Is></ul></div>
        </div>
      </Section>

      <Section eyebrow="Features" title="Built for creators, businesses and everyday members">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (<article key={f.t} className="panel"><span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-sun-400"><f.i width="1.4em" height="1.4em" /></span>
            <h3 className="text-lg font-bold">{f.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{f.d}</p></article>))}
        </div>
      </Section>

      <Section tone="soft" eyebrow="Add money" title="Add the amount that suits you" intro="Add money to your wallet with MTN MoMo or Airtel Money. Use it to run campaigns, boost items and gift artists. Your balance never expires.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {pk.isLoading && Array.from({ length: 5 }).map((_, i) => <div key={i} className="panel h-36 animate-pulse" aria-hidden="true" />)}
          {pk.data?.packages.map((p) => (
            <article key={p.id} className="panel flex flex-col"><h3 className="font-bold">{p.name}</h3>
              <p className="mt-2 font-display text-3xl font-extrabold">{ugx(p.priceUgx)}</p>
              <p className="mt-auto pt-4 text-sm text-slate-500">Added to your wallet</p></article>))}
        </div>
        <p className="mt-6"><Link to="/coins" className="btn-ghost">How the wallet works<Arrow /></Link></p>
      </Section>

      <Section eyebrow="Trust and safety" title="Built so that you can check our work">
        <div className="grid gap-4 sm:grid-cols-2">
          {TRUST.map((t) => (<article key={t.t} className="panel flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><t.i width="1.4em" height="1.4em" /></span>
            <div><h3 className="text-lg font-bold">{t.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.d}</p></div></article>))}
        </div>
      </Section>

      <Section tone="soft" eyebrow="Plans" title="Free to start, simple to grow" intro="Plans are paid per period. Nothing renews automatically.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pl.data?.plans.map((p) => (<article key={p.id} className="panel"><h3 className="font-bold">{p.name}</h3><p className="mt-1 font-display text-2xl font-extrabold">{p.priceUgx === 0 ? 'Free' : ugx(p.priceUgx)}{p.priceUgx > 0 && <span className="text-sm font-medium text-slate-500"> / {p.interval}</span>}</p>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Up to {p.limits.maxOpenCampaigns} open campaigns{p.limits.analytics === 'advanced' ? ', advanced analytics' : ''}</p></article>))}
        </div>
        <p className="mt-6"><Link to="/pricing" className="btn-ghost">Compare plans<Arrow /></Link></p>
      </Section>

      <Section eyebrow="FAQ" title="Quick answers">
        <div className="grid gap-3 md:grid-cols-2">
          {faq.slice(0, 4).map((f) => (<details key={f.q} className="panel group"><summary className="cursor-pointer list-none font-bold marker:hidden">{f.q}</summary><p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{f.a}</p></details>))}
        </div>
        <p className="mt-6"><Link to="/faq" className="font-semibold text-brand-600 hover:underline dark:text-sun-400">Read all questions →</Link></p>
      </Section>

      <CtaBand title="Ready to grow the honest way?" body="Create a free account, verify your email and claim your welcome reward." secondary={{ to: '/how-it-works', label: 'How it works' }} />
    </>
  );
}
