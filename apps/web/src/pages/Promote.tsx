import { Link } from 'react-router-dom';
import type { ComponentType, SVGProps } from 'react';
import { FEATURES } from '../lib/features';
import { PageTitle } from '../components/Ui';
import { Arrow, Chat, Megaphone, MusicWave, Store } from '../components/Icons';

type Ico = ComponentType<SVGProps<SVGSVGElement>>;
const WAYS: { to: string; title: string; text: string; Icon: Ico; tile: string }[] = [
  { to: '/market', title: 'Boost an item', text: 'Open one of your listings and tap Boost to feature it at the top of the marketplace.', Icon: Store, tile: 'from-sky-400 to-blue-600' },
  { to: '/sms', title: 'Send bulk SMS', text: 'Reach customers, parents or members straight on their phones. See the price before you pay.', Icon: Chat, tile: 'from-amber-300 to-orange-500' },
  { to: '/music/upload', title: 'Share your music', text: 'Upload songs free. Fans can stream, download and gift you with mobile money.', Icon: MusicWave, tile: 'from-brand-600 to-brand-600' },
];

/** The Promote tab: every way to get seen on VIRAL BOOST. Social media campaigns are hidden (see lib/features.ts). */
export default function Promote() {
  const ways = FEATURES.socialPromos ? [...WAYS, { to: '/campaigns', title: 'Run a campaign', text: 'Pay members to visit or engage with your link.', Icon: Megaphone, tile: 'from-emerald-400 to-teal-500' }] : WAYS;
  return (
    <div className="space-y-4 px-3 sm:px-5">
      <PageTitle title="Promote" sub="Grow your audience and reach more people." />
      <ul className="grid gap-3">
        {ways.map(({ to, title, text, Icon, tile }) => (
          <li key={to}><Link to={to} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition hover:border-brand-500/50 hover:bg-white/[0.07]">
            <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white ${tile}`}><Icon width="1.6em" height="1.6em" /></span>
            <span className="min-w-0 flex-1"><span className="block font-display text-base font-bold">{title}</span><span className="mt-0.5 block text-sm text-slate-400">{text}</span></span>
            <Arrow className="shrink-0 text-brand-400" /></Link></li>
        ))}
      </ul>
    </div>
  );
}
