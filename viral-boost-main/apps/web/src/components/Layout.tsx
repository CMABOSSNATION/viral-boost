import { useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useLogout, useMe } from '../lib/auth';
import { useSeo } from '../seo/useSeo';
import { Logo } from './Logo';
import { Bell, Briefcase, ChevronDown, Compass, Crown, Docs, Gear, Headset, Home, Logout, Megaphone, Menu, MusicWave, Store, Wallet } from './Icons';
import { usePlayer } from '../lib/player';
import { PlayerBar } from './PlayerBar';

export interface Notice { id: string; type: string; title: string; body: string; read: boolean; createdAt: string }

type Item = { to: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; badge?: number };

export function Layout() {
  return <Shell />;
}

const initials = (name?: string) => (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'VB';

function Shell() {
  const { current } = usePlayer();
  useSeo('/app', { noindex: true, title: 'VIRAL BOOST app' });
  const logout = useLogout(); const nav = useNavigate(); const loc = useLocation(); const me = useMe().data;
  const n = useQuery({ queryKey: ['notifications'], refetchInterval: 60_000, queryFn: () => api<{ notifications: Notice[] }>('/notifications') });
  const w = useQuery({ queryKey: ['wallet'], queryFn: () => api<{ balance: number }>('/wallet') });
  const unread = n.data?.notifications.filter((x) => !x.read).length ?? 0;
  const balance = w.data ? w.data.balance.toLocaleString('en-US') : '–';
  // The side menu stays open next to the page (as in the design) and can be folded away with the menu button.
  const [menu, setMenu] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth >= 380));
  const [account, setAccount] = useState(false); const accountRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setAccount(false); window.scrollTo({ top: 0 }); }, [loc.pathname]);
  useEffect(() => {
    if (!account) return;
    const away = (e: MouseEvent) => { if (!accountRef.current?.contains(e.target as Node)) setAccount(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAccount(false); };
    document.addEventListener('mousedown', away); window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc); };
  }, [account]);
  const signOut = async () => { await logout(); nav('/login'); };

  const items: Item[] = [
    { to: '/dashboard', label: 'Home', Icon: Home }, { to: '/discover', label: 'Discover', Icon: Compass }, { to: '/music', label: 'Music', Icon: MusicWave },
    { to: '/market', label: 'Market', Icon: Store }, { to: '/gigs-home', label: 'Gigs & Services', Icon: Briefcase }, { to: '/promote', label: 'Promote', Icon: Megaphone },
    { to: '/my-documents', label: 'Docs', Icon: Docs }, { to: '/notifications', label: 'Alerts', Icon: Bell, badge: unread },
  ];
  const row = ({ isActive }: { isActive: boolean }) => `flex items-center gap-2.5 rounded-2xl px-2.5 py-2.5 text-[15px] font-medium leading-tight transition sm:px-3 ${isActive ? 'bg-gradient-to-r from-brand-700 to-brand-500 text-white shadow-glow' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`;

  return (
    <div className="min-h-screen bg-ink text-slate-100"><a href="#main" className="skip-link">Skip to content</a>
      <header className="sticky top-0 z-30 flex h-[4.25rem] items-center gap-2 border-b border-white/10 bg-ink/90 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:gap-3 sm:px-4">
        <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="side-menu" aria-label={menu ? 'Hide menu' : 'Show menu'} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-brand-500/15 text-white transition hover:bg-brand-500/25"><Menu width="1.4em" height="1.4em" /></button>
        <Link to="/dashboard" aria-label="VIRAL BOOST home" className="ml-1 shrink-0"><Logo size={40} /></Link>
        <div className="flex-1" />
        <Link to="/wallet" aria-label={`Wallet balance UGX ${balance}`} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 text-base font-bold tabular-nums text-amber-400 transition hover:bg-amber-500/20">
          <Wallet width="1.35em" height="1.35em" />UGX {balance}</Link>
        <div ref={accountRef} className="relative">
          <button type="button" onClick={() => setAccount(!account)} aria-expanded={account} aria-haspopup="menu" aria-label="Account menu" className="flex items-center gap-1 rounded-full p-0.5 pr-1 hover:bg-white/5">
            <span className="relative grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-fuchsia-500 text-sm font-extrabold text-white ring-2 ring-white/15">{initials(me?.fullName)}
              <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-ink bg-emerald-500" aria-hidden="true" /></span>
            <ChevronDown width="1.1em" height="1.1em" className="text-slate-300" />
          </button>
          {account && (
            <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-56 rounded-2xl border border-white/10 bg-ink-800 p-1.5 shadow-lift">
              <p className="truncate px-3 py-2 text-xs text-slate-400">{me?.email}</p>
              <Link role="menuitem" to="/settings" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm hover:bg-white/10"><Gear width="1.2em" height="1.2em" />Settings</Link>
              <Link role="menuitem" to="/support" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm hover:bg-white/10"><Headset width="1.2em" height="1.2em" />Support</Link>
              <button role="menuitem" type="button" onClick={signOut} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-white/10"><Logout width="1.2em" height="1.2em" />Log out</button>
            </div>
          )}
        </div>
      </header>

      <div className="mx-auto flex max-w-5xl">
        {menu && (
          <aside id="side-menu" aria-label="Menu" className="sticky top-[4.25rem] flex h-[calc(100dvh-4.25rem)] w-[7.9rem] shrink-0 flex-col gap-1 overflow-y-auto border-r border-white/10 bg-ink-800/60 p-2 pb-4 sm:w-60 sm:p-3">
            <nav aria-label="App" className="grid gap-1">
              {items.map(({ to, label, Icon, badge }) => (
                <NavLink key={to} to={to} aria-label={badge ? `${label}, ${badge} unread` : label} className={row}>
                  <Icon width="1.45em" height="1.45em" className="shrink-0" /><span className="min-w-0 flex-1">{label}</span>
                  {!!badge && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-rose-500 px-1.5 text-xs font-bold leading-none text-white">{badge > 9 ? '9+' : badge}</span>}
                </NavLink>
              ))}
            </nav>
            <hr className="my-2 border-white/10" />
            <section aria-label="Wallet" className="rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
              <div className="flex items-center gap-2"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-400"><Wallet width="1.3em" height="1.3em" /></span>
                <p className="min-w-0 text-[11px] leading-tight text-slate-400">Wallet Balance<span className="mt-0.5 block truncate text-lg font-extrabold tabular-nums text-white">UGX {balance}</span></p></div>
              <Link to="/shop" className="mt-2 block rounded-xl bg-brand-600 py-2 text-center text-sm font-bold text-white transition hover:bg-brand-500">Top Up</Link>
            </section>
            <div className="mt-2 grid gap-1">
              <NavLink to="/settings" className={row}><Gear width="1.45em" height="1.45em" className="shrink-0" />Settings</NavLink>
              <NavLink to="/support" className={row}><Headset width="1.45em" height="1.45em" className="shrink-0" />Support</NavLink>
              <button type="button" onClick={signOut} className="flex items-center gap-2.5 rounded-2xl px-2.5 py-2.5 text-left text-[15px] font-medium text-slate-300 transition hover:bg-white/5 hover:text-white sm:px-3"><Logout width="1.45em" height="1.45em" className="shrink-0" />Logout</button>
            </div>
            <Link to="/plans" className="mt-auto flex items-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-left transition hover:bg-amber-500/20">
              <Crown width="1.9em" height="1.9em" className="shrink-0 text-amber-400" /><span className="min-w-0 leading-tight"><span className="block text-sm font-bold text-amber-300">Go Premium</span><span className="block text-[11px] text-amber-100/80">Unlock more features</span></span>
              <span aria-hidden="true" className="ml-auto text-amber-400">›</span></Link>
          </aside>
        )}
        <main id="main" tabIndex={-1} className={`min-w-0 flex-1 py-5 outline-none ${current ? 'pb-48' : 'pb-24'}`}><Outlet /></main>
      </div>
      <PlayerBar offset={false} />
    </div>
  );
}
