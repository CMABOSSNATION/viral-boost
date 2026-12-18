import { ReceiptsCard } from '../components/ReceiptsPromo';
import { DocsCard } from '../components/DocsPromo';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { card, when } from '../lib/ui';
import { BalanceCard, Stat } from '../components/Ui';
import { Bag, Bolt, Chart, Chevron, Coin, Compass, Clipboard, Link2, Megaphone, Note, Users, Wallet } from '../components/Icons';
import { COLORS, TrendChart } from '../components/Charts';
import { MusicSpotlight } from '../components/MusicSpotlight';
import { SmsCard } from '../components/SmsPromo';
import { GigsCard } from '../components/GigsPromo';

interface Overview {
  balance: number; pendingCoins: number; earned30: number; spent30: number; series: { day: string; earned: number; spent: number }[];
  campaigns: { active: number; completed: number; pending: number; drafts: number }; completedTasks: number;
  recent: { id: string; type: string; amount: number; description: string; created_at: string }[];
  socialAccounts: { platform: string; handle: string | null; status: string }[]; unreadNotifications: number; plan: { name: string; tier: string; expiresAt: string | null };
}

const LINKS = [
  { to: '/discover', label: 'Earn money', hint: 'Complete tasks', Icon: Compass },
  { to: '/campaigns/new', label: 'Promote', hint: 'Start a campaign', Icon: Megaphone },
  { to: '/shop', label: 'Add money', hint: 'MTN or Airtel', Icon: Coin },
  { to: '/referrals', label: 'Invite friends', hint: 'Earn together', Icon: Users },
  { to: '/analytics', label: 'Analytics', hint: 'Campaign results', Icon: Chart },
  { to: '/surveys', label: 'Surveys', hint: 'Quick paid research', Icon: Clipboard },
  { to: '/social', label: 'Social accounts', hint: 'Connect read-only', Icon: Link2 },
  { to: '/plans', label: 'Plans', hint: 'More campaigns', Icon: Bolt },
  { to: '/wallet', label: 'Wallet', hint: 'History and payments', Icon: Wallet },
  { to: '/music/upload', label: 'Upload music', hint: 'Share your songs free', Icon: Note },
  { to: '/market/sell', label: 'Sell an item', hint: 'List it free', Icon: Bag },
  { to: '/orders', label: 'My orders', hint: 'Buying and selling', Icon: Bag },
  { to: '/earnings', label: 'Withdraw', hint: 'Cash out to mobile money', Icon: Wallet },
];
const h2 = 'font-display text-base font-bold';

export default function Dashboard() {
  const me = useMe().data;
  const o = useQuery({ queryKey: ['me-overview'], queryFn: () => api<Overview>('/me/overview') }).data;
  const rewards = useQuery({ queryKey: ['rewards'], queryFn: () => api<{ rewards: { key: string; label: string; coins: number }[] }>('/rewards') });
  const resend = () => api('/auth/resend-verification', { method: 'POST', body: {} });
  return (
    <div className="space-y-5 px-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="text-sm text-slate-500">Welcome back</p><h1 className="truncate font-display text-2xl font-extrabold">{me?.fullName.split(' ')[0]}</h1></div>
        {o && <Link to="/plans" className="shrink-0 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1.5 text-xs font-semibold text-brand-600">{o.plan.name} plan</Link>}
      </div>
      <MusicSpotlight libraryTo="/music" />
      <GigsCard to="/gigs-home" />
      <ReceiptsCard to="/my-receipts" saved="/my-receipts" />
      <DocsCard to="/my-documents" mine="/my-documents" verify="/verify" />
      <SmsCard to="/sms" />
      {!me?.emailVerified && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-300/60 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">
          <span>Verify your email to unlock rewards and purchases.</span><button onClick={resend} className="shrink-0 font-semibold underline">Resend link</button>
        </div>
      )}
      <BalanceCard label="Wallet balance" balance={o?.balance} sub={o ? `UGX ${o.pendingCoins.toLocaleString('en-US')} pending in open tasks` : undefined}>
        <Link to="/shop" className="inline-flex items-center rounded-xl bg-sun-500 px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-sun-400">Add money</Link>
        <Link to="/discover" className="inline-flex items-center rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/25">Earn money</Link>
      </BalanceCard>

      <div className="grid grid-cols-2 gap-3">
        {LINKS.slice(0, 4).map(({ to, label, hint, Icon }) => (
          <Link key={to} to={to} className={`${card} group flex items-center gap-3 transition hover:border-brand-500/40`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400"><Icon width="1.35em" height="1.35em" /></span>
            <span className="min-w-0"><span className="block truncate text-sm font-bold">{label}</span><span className="block truncate text-xs text-slate-500">{hint}</span></span>
          </Link>
        ))}
      </div>

      {o && (<>
        <div className="grid grid-cols-2 gap-3">
          <Stat k="Earned, 30 days" v={`+UGX ${o.earned30.toLocaleString('en-US')}`} tone="up" /><Stat k="Spent, 30 days" v={`UGX ${o.spent30.toLocaleString('en-US')}`} tone="down" />
          <Stat k="Active campaigns" v={o.campaigns.active} /><Stat k="Completed campaigns" v={o.campaigns.completed} />
        </div>
        <section className={card}>
          <h2 className={`${h2} mb-2`}>Money earned and spent</h2>
          <TrendChart data={o.series} series={[{ key: 'earned', label: 'Earned', color: COLORS.green }, { key: 'spent', label: 'Spent', color: COLORS.red }]} />
        </section>
        <section className={card}>
          <div className="mb-1 flex items-center justify-between"><h2 className={h2}>Recent activity</h2><Link to="/wallet" className="inline-flex items-center text-xs font-semibold text-brand-600">All<Chevron width="1em" height="1em" /></Link></div>
          {o.recent.length === 0 && <p className="py-3 text-sm text-slate-500">Nothing yet. Start with Discover to earn your first money.</p>}
          {o.recent.map((t) => <div key={t.id} className="flex items-center justify-between gap-3 border-b border-slate-100 py-2.5 text-sm last:border-0 dark:border-white/10"><span className="min-w-0">{t.description}<span className="block text-xs text-slate-500">{when(t.created_at)}</span></span><b className={`shrink-0 tabular-nums ${t.amount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{t.amount > 0 ? '+' : ''}{t.amount}</b></div>)}
        </section>
      </>)}

      <section>
        <h2 className={`${h2} mb-2 px-1`}>More tools</h2>
        <div className="grid grid-cols-2 gap-3">
          {LINKS.slice(4).map(({ to, label, hint, Icon }) => (
            <Link key={to} to={to} className={`${card} flex items-center gap-3 transition hover:border-brand-500/40`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"><Icon width="1.35em" height="1.35em" /></span>
              <span className="min-w-0"><span className="block truncate text-sm font-bold">{label}</span><span className="block truncate text-xs text-slate-500">{hint}</span></span>
            </Link>
          ))}
          {me?.role === 'admin' && <Link to="/admin" className={`${card} col-span-2 text-center text-sm font-bold`}>Admin console</Link>}
        </div>
      </section>

      <section className={card}>
        <h2 className={`${h2} mb-1`}>Ways to earn</h2>
        <ul className="text-sm">{rewards.data?.rewards.map((r) => <li key={r.key} className="flex items-center justify-between gap-3 border-b border-slate-100 py-2.5 last:border-0 dark:border-white/10"><span>{r.label}</span><b className="shrink-0 tabular-nums text-sun-700 dark:text-sun-400">+UGX {r.coins}</b></li>)}</ul>
      </section>

      {o && o.socialAccounts.length > 0 && (
        <section className={card}>
          <h2 className={`${h2} mb-1`}>Connected social accounts</h2>
          {o.socialAccounts.map((s) => <p key={s.platform} className="text-sm">{s.platform} {s.handle ?? ''} · {s.status}</p>)}
        </section>
      )}
    </div>
  );
}
