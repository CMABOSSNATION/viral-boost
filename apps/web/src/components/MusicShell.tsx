import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BaseProvider } from '../lib/base';
import { usePlayer } from '../lib/player';
import { BottomNav, type Tab } from './BottomNav';
import { PlayerBar } from './PlayerBar';
import { Compass, Home, MusicWave, Users } from './Icons';

/** The little green music tile used as the app's mark. */
function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" rx="22" fill="#0f7f4e" />
      <ellipse cx="40" cy="68" rx="15" ry="11" fill="#fff" /><rect x="52" y="24" width="6" height="44" fill="#fff" /><path d="M52 24h6l22 14v16L58 40z" fill="#fff" /><circle cx="76" cy="20" r="7" fill="#f5b400" />
    </svg>
  );
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** Viral Boost Music as its own app: green top bar, four bottom tabs, a player that stays on screen, and an Install button when the phone allows it. */
export function MusicShell() {
  const loc = useLocation(); const nav = useNavigate(); const { current } = usePlayer();
  const [ev, setEv] = useState<InstallEvent | null>(null); const [hint, setHint] = useState(false); const standalone = isStandalone();

  // If this page was reached without the music entry page, still point the phone at the music app's own manifest.
  useEffect(() => {
    const mf = document.querySelector<HTMLLinkElement>('link[rel="manifest"]'); const was = mf?.getAttribute('href') ?? null;
    mf?.setAttribute('href', '/music.webmanifest');
    const tc = document.querySelector('meta[name="theme-color"]'); const wasTc = tc?.getAttribute('content') ?? null; tc?.setAttribute('content', '#0f7f4e');
    return () => { if (mf && was) mf.setAttribute('href', was); if (tc && wasTc) tc.setAttribute('content', wasTc); };
  }, []);
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setEv(e as InstallEvent); };
    const done = () => setEv(null);
    window.addEventListener('beforeinstallprompt', on); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done); };
  }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [loc.pathname]);

  const install = async () => { if (!ev) { setHint(true); return; } await ev.prompt(); await ev.userChoice.catch(() => null); setEv(null); };
  const canInstall = !standalone;                                  // the button always works: it installs, or shows how
  const root = ['/m', '/m/', '/m/search', '/m/library', '/m/you'].includes(loc.pathname);
  const tabs: Tab[] = [{ to: '/m', label: 'Home', Icon: Home, end: true }, { to: '/m/search', label: 'Search', Icon: Compass }, { to: '/m/library', label: 'Library', Icon: MusicWave }, { to: '/m/you', label: 'You', Icon: Users }];

  return (
    <BaseProvider value="/m">
      <div className="min-h-screen bg-paper text-slate-900 dark:bg-ink dark:text-slate-100">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] dark:border-white/10 dark:bg-ink">
          {!root && <button onClick={() => nav(-1)} aria-label="Back" className="grid h-9 w-9 place-items-center rounded-full text-slate-700 dark:text-slate-200"><span aria-hidden="true" className="text-xl leading-none">‹</span></button>}
          <NavLink to="/m" className="flex items-center gap-2" aria-label="Viral Boost Music home"><Mark /><span className="text-base font-bold">Viral Boost Music</span></NavLink>
          <div className="flex-1" />
          {canInstall && <button onClick={() => void install()} className="rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-semibold text-white">Install app</button>}
        </header>
        {hint && (
          <div role="status" className="border-b border-slate-200 bg-white px-4 py-3 text-sm dark:border-white/10 dark:bg-ink-800">
            {isIos() ? <>On iPhone: tap the <b>Share</b> button, then <b>Add to Home Screen</b>.</> : <>Open the browser menu (⋮) and choose <b>Install app</b> or <b>Add to Home screen</b>. If you do not see it, make sure you opened this page in Chrome.</>}
            <button onClick={() => setHint(false)} className="ml-2 font-semibold underline">Close</button>
          </div>)}
        <main className={`mx-auto max-w-2xl py-4 ${current ? 'pb-48' : 'pb-24'}`}><Outlet /></main>
        <BottomNav tabs={tabs} label="Music app" />
        <PlayerBar />
      </div>
    </BaseProvider>
  );
}
