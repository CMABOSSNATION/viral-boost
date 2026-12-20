import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { ugx } from '../lib/ui';
import { MusicSpotlight } from '../components/MusicSpotlight';
import { MarketSpotlight } from '../components/MarketPromo';
import { GigsCard } from '../components/GigsPromo';
import { Briefcase, Chat, Docs, MusicWave, Receipt, Store } from '../components/Icons';

const ACTIONS = [
  { to: '/sms', label: 'Send bulk SMS', Icon: Chat }, { to: '/my-receipts', label: 'Issue a receipt', Icon: Receipt }, { to: '/my-documents', label: 'Make a document', Icon: Docs },
  { to: '/post-gig', label: 'Post a gig', Icon: Briefcase }, { to: '/market/sell', label: 'Sell an item', Icon: Store }, { to: '/music/upload', label: 'Upload music', Icon: MusicWave },
];

export default function Dashboard() {
  const me = useMe().data;
  const w = useQuery({ queryKey: ['wallet'], queryFn: () => api<{ balance: number }>('/wallet') });
  const resend = () => api('/auth/resend-verification', { method: 'POST', body: {} });
  return (
    <div className="space-y-6 px-4 sm:px-6">
      <h1 className="text-2xl font-bold">Hi {me?.fullName.split(' ')[0]}</h1>

      {me && !me.emailVerified && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">
          <span>Verify your email to pay, sell and post.</span><button onClick={resend} className="shrink-0 font-semibold underline">Resend link</button>
        </div>
      )}

      <section aria-label="Wallet" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-ink-800">
        <div><p className="text-sm text-slate-500">Wallet balance</p><p className="text-2xl font-bold tabular-nums">{w.data ? ugx(w.data.balance) : '–'}</p></div>
        <Link to="/shop" className="btn-primary !py-2.5 text-[15px]">Add money</Link>
      </section>

      <section aria-labelledby="do">
        <h2 id="do" className="mb-2 text-lg font-bold">What do you want to do?</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ACTIONS.map(({ to, label, Icon }) => (
            <Link key={to} to={to} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-[15px] font-medium hover:border-brand-500 dark:border-white/10 dark:bg-ink-800">
              <Icon width="1.3em" height="1.3em" className="shrink-0 text-brand-600 dark:text-brand-400" />{label}</Link>))}
        </div>
      </section>

      <MusicSpotlight libraryTo="/music" />
      <div className="grid gap-6 lg:grid-cols-2"><MarketSpotlight /><GigsCard to="/gigs-home" /></div>
    </div>
  );
}
