import type { ComponentType, SVGProps } from 'react';
import { NavLink, Link, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useLogout } from '../lib/auth';
import { useSeo } from '../seo/useSeo';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { Bag, Bell, Briefcase, Compass, Home, Logout, Megaphone, MusicWave, Receipt } from './Icons';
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
  const logout = useLogout(); const nav = useNavigate();
  const n = useQuery({ queryKey: ['notifications'], refetchInterval: 60_000,
    queryFn: () => api<{ notifications: Notice[] }>('/notifications') });
  const w = useQuery({ queryKey: ['wallet'], queryFn: () => api<{ balance: number }>('/wallet') });
  const unread = n.data?.notifications.filter((x) => !x.read).length ?? 0;
  const items: Item[] = [
    { to: '/dashboard', label: 'Home', Icon: Home }, { to: '/discover', label: 'Discover', Icon: Compass }, { to: '/music', label: 'Music', Icon: MusicWave },
    { to: '/market', label: 'Market', Icon: Bag }, { to: '/gigs-home', label: 'Gigs', Icon: Briefcase }, { to: '/campaigns', label: 'Promote', Icon: Megaphone }, { to: '/my-receipts', label: 'Receipts', Icon: Receipt }, { to: '/notifications', label: 'Alerts', Icon: Bell, badge: unread },
  ];
  return (
    <div className={`mx-auto min-h-screen max-w-2xl ${current ? 'pb-48' : 'pb-28'}`}><a href="#main" className="skip-link">Skip to content</a>
      <header className="sticky top-0 z-30 mb-5 flex items-center justify-between gap-2 border-b border-slate-200/70 bg-paper/85 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md dark:border-white/10 dark:bg-ink/85">
        <Link to="/dashboard" aria-label="VIRAL BOOST home"><Logo size={30} /></Link>
        <div className="flex items-center gap-2">
          <Link to="/wallet" aria-label={`Wallet balance UGX ${w.data?.balance ?? 0}`} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-sun-500/15 px-3 text-sm font-bold tabular-nums text-sun-800 dark:text-sun-400">
            <span aria-hidden="true" className="text-[10px] font-black">UGX</span>{w.data ? w.data.balance.toLocaleString('en-US') : '—'}
          </Link>
          <ThemeToggle />
          <button onClick={async () => { await logout(); nav('/login'); }} aria-label="Log out" title="Log out" className="grid h-10 w-10 place-items-center rounded-xl border border-ink/15 hover:bg-ink/5 dark:border-white/20 dark:hover:bg-white/10"><Logout /></button>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none"><Outlet /></main>
      <PlayerBar />
      <nav aria-label="App" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-white/10 dark:bg-ink/90">
        <ul className="mx-auto grid max-w-2xl grid-cols-8 px-0.5 pt-1.5">
          {items.map(({ to, label, Icon, badge }) => (
            <li key={to}>
              <NavLink to={to} aria-label={badge ? `${label}, ${badge} unread` : label} className={({ isActive }) => `group flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500'}`}>
                {({ isActive }) => (<>
                  <span className={`relative grid h-8 w-9 place-items-center rounded-full transition ${isActive ? 'bg-brand-500/15' : 'group-hover:bg-slate-100 dark:group-hover:bg-white/5'}`}>
                    <Icon width="1.4em" height="1.4em" />
                    {!!badge && <span className="absolute -right-0.5 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-coral-500 px-1 text-[10px] font-bold leading-none text-white">{badge > 9 ? '9+' : badge}</span>}
                  </span>
                  {label}
                </>)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
