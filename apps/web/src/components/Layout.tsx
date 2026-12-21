import { useEffect, useState, type ComponentType, type SVGProps } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useLogout, useMe } from '../lib/auth';
import { useSeo } from '../seo/useSeo';
import { FEATURES } from '../lib/features';
import { Logo } from './Logo';
import { BottomNav, type Tab } from './BottomNav';
import { Bell, Briefcase, Chat, Compass, Cross, Docs, Gear, Headset, Home, Logout, Megaphone, Menu, MusicWave, Plus, Receipt, Shield, Store, Wallet } from './Icons';
import { usePlayer } from '../lib/player';
import { PlayerBar } from './PlayerBar';

export interface Notice { id: string; type: string; title: string; body: string; read: boolean; createdAt: string }

type Item = { to: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; badge?: number };

export function Layout() {
  return <Shell />;
}

function Shell() {
  const { current } = usePlayer();
  useSeo('/app', { noindex: true, title: 'VIRAL BOOST app' });
  const logout = useLogout(); const nav = useNavigate(); const loc = useLocation(); const me = useMe().data;
  const n = useQuery({ queryKey: ['notifications'], refetchInterval: 60_000, queryFn: () => api<{ notifications: Notice[] }>('/notifications') });
  const w = useQuery({ queryKey: ['wallet'], queryFn: () => api<{ balance: number }>('/wallet') });
  const unread = n.data?.notifications.filter((x) => !x.read).length ?? 0;
  const balance = w.data ? w.data.balance.toLocaleString('en-US') : '–';
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); window.scrollTo({ top: 0 }); }, [loc.pathname]);
  useEffect(() => {
    if (!more) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMore(false); };
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [more]);
  const signOut = async () => { await logout(); nav('/login'); };

  const main: Item[] = [
    { to: '/dashboard', label: 'Home', Icon: Home }, { to: '/music', label: 'Music', Icon: MusicWave },
    { to: '/market', label: 'Market', Icon: Store }, { to: '/gigs-home', label: 'Gigs', Icon: Briefcase },
  ];
  const rest: Item[] = [
    { to: '/discover', label: 'Discover', Icon: Compass }, { to: '/library', label: 'My library', Icon: MusicWave }, { to: '/promote', label: 'Promote', Icon: Megaphone },
    { to: '/sms', label: 'Bulk SMS', Icon: Chat }, { to: '/my-receipts', label: 'Receipts', Icon: Receipt }, { to: '/my-documents', label: 'Documents', Icon: Docs },
    { to: '/notifications', label: 'Alerts', Icon: Bell, badge: unread }, { to: '/wallet', label: 'Wallet', Icon: Wallet },
    ...(FEATURES.withdrawals ? [{ to: '/earnings', label: 'Earnings', Icon: Wallet }] : []),
    { to: '/settings', label: 'Settings', Icon: Gear }, { to: '/support', label: 'Support', Icon: Headset },
    ...(me?.role === 'admin' ? [{ to: '/admin', label: 'Admin', Icon: Shield }] : []),
  ];
  const tabs: Tab[] = [...main.map((i) => ({ to: i.to, label: i.label, Icon: i.Icon })), { label: 'More', Icon: Menu, onClick: () => setMore(true), badge: unread }];
  const row = ({ isActive }: { isActive: boolean }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium ${isActive ? 'bg-brand-600/10 text-brand-700 dark:text-brand-400' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'}`;

  return (
    <div className="min-h-screen bg-paper text-slate-900 dark:bg-ink dark:text-slate-100"><a href="#main" className="skip-link">Skip to content</a>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 pt-[env(safe-area-inset-top)] box-content dark:border-white/10 dark:bg-ink">
        <Link to="/dashboard" aria-label="VIRAL BOOST home" className="shrink-0"><Logo size={32} /></Link>
        <div className="flex-1" />
        <Link to="/wallet" aria-label={`Wallet balance UGX ${balance}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[15px] font-bold tabular-nums text-slate-900 dark:border-white/15 dark:bg-ink-800 dark:text-white">
          <Wallet width="1.2em" height="1.2em" className="text-sun-600 dark:text-sun-400" />UGX {balance}</Link>
        <Link to="/shop" aria-label="Add money" className="grid h-10 w-10 place-items-center rounded-lg bg-brand-600 text-white hover:bg-brand-700"><Plus width="1.3em" height="1.3em" strokeWidth={2.4} /></Link>
      </header>

      <div className="mx-auto flex max-w-5xl">
        <aside aria-label="Menu" className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-56 shrink-0 flex-col gap-1 overflow-y-auto border-r border-slate-200 p-3 md:flex dark:border-white/10">
          <nav aria-label="App" className="grid gap-0.5">
            {[...main, ...rest].map(({ to, label, Icon, badge }) => (
              <NavLink key={to} to={to} aria-label={badge ? `${label}, ${badge} unread` : label} className={row}>
                <Icon width="1.3em" height="1.3em" className="shrink-0" /><span className="min-w-0 flex-1">{label}</span>
                {!!badge && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1.5 text-xs font-bold leading-none text-white">{badge > 9 ? '9+' : badge}</span>}
              </NavLink>))}
          </nav>
          <button type="button" onClick={signOut} className="mt-auto flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5"><Logout width="1.3em" height="1.3em" />Log out</button>
        </aside>
        <main id="main" tabIndex={-1} className={`min-w-0 flex-1 py-4 outline-none ${current ? 'pb-48' : 'pb-24'} md:pb-10`}><Outlet /></main>
      </div>

      {more && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="More">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={() => setMore(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] animate-sheet overflow-y-auto rounded-t-2xl bg-white p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] dark:bg-ink-800">
            <div className="flex items-center justify-between px-2 pb-2"><p className="font-bold">{me?.fullName ?? 'More'}</p>
              <button type="button" onClick={() => setMore(false)} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-lg text-slate-500"><Cross /></button></div>
            <nav aria-label="More" className="grid gap-0.5">
              {rest.map(({ to, label, Icon, badge }) => (
                <NavLink key={to} to={to} className={row}><Icon width="1.3em" height="1.3em" className="shrink-0" /><span className="flex-1">{label}</span>
                  {!!badge && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1.5 text-xs font-bold text-white">{badge}</span>}</NavLink>))}
              <button type="button" onClick={signOut} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5"><Logout width="1.3em" height="1.3em" />Log out</button>
            </nav>
          </div>
        </div>
      )}
      <BottomNav tabs={tabs} label="Main" />
      <PlayerBar />
    </div>
  );
}
