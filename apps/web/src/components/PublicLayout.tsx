import { PlayerBar } from './PlayerBar';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import site from '../../site.config.json';
import { AdSlot } from './AdSlot';
import { useMe } from '../lib/auth';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { Close as CloseIcon } from './PublicBits';
import { Briefcase, Home, Menu, MusicWave, Store, Docs } from './Icons';
import { BottomNav, type Tab } from './BottomNav';
import { FEATURES } from '../lib/features';

const NAV = [
  { to: '/songs', label: 'Music' }, { to: '/charts', label: 'Charts' }, { to: '/marketplace', label: 'Marketplace' }, { to: '/gigs', label: 'Gigs' }, { to: '/services', label: 'Services' }, { to: '/casting', label: 'Casting' },
  { to: '/documents', label: 'Documents' }, { to: '/receipts', label: 'Receipts' }, { to: '/bulk-sms', label: 'Bulk SMS' },
  { to: '/how-it-works', label: 'How it works' }, { to: '/features', label: 'Features' }, { to: '/coins', label: 'Top up' },
  ...(FEATURES.youtubeVideo ? [{ to: '/video', label: 'Video' }] : []),
  ...(FEATURES.socialPromos ? [{ to: '/pricing', label: 'Pricing' }, { to: '/business', label: 'Business' }, { to: '/creators', label: 'Creators' }] : []),
];
const TABS: Tab[] = [
  { to: '/', label: 'Home', Icon: Home, end: true }, { to: '/songs', label: 'Music', Icon: MusicWave },
  { to: '/marketplace', label: 'Market', Icon: Store }, { to: '/gigs', label: 'Gigs', Icon: Briefcase }, { to: '/tools', label: 'Tools', Icon: Docs },
];
const link = ({ isActive }: { isActive: boolean }) => `rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-ink/5 dark:hover:bg-white/10 ${isActive ? 'text-brand-600 dark:text-sun-400' : ''}`;

export function PublicLayout() {
  const me = useMe().data; const [open, setOpen] = useState(false); const loc = useLocation(); const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { setOpen(false); window.scrollTo({ top: 0 }); }, [loc.pathname]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-ink/10 bg-paper/85 backdrop-blur dark:border-white/10 dark:bg-ink/85">
        <div className="wrap flex h-16 items-center justify-between gap-3">
          <Link to="/" aria-label="VIRAL BOOST home"><Logo /></Link>
          <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">{NAV.map((n) => <NavLink key={n.to} to={n.to} className={link}>{n.label}</NavLink>)}</nav>
          <div className="flex items-center gap-2">
            <span className="hidden sm:block"><ThemeToggle /></span>
            {me ? <Link to="/dashboard" className="btn-primary !px-4 !py-2.5 text-sm">Dashboard</Link> : (<>
              <Link to="/login" className="btn-ghost !px-3.5 !py-2 text-sm">Log in</Link>
              <Link to="/register" className="btn-primary !px-3.5 !py-2 text-sm">Sign up</Link></>)}
            <button ref={btn} type="button" className="hidden h-10 w-10 place-items-center rounded-xl border border-ink/15 sm:grid lg:hidden dark:border-white/20" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
              {open ? <CloseIcon /> : <Menu />}
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-menu" aria-label="Mobile" className="wrap grid gap-1 border-t border-ink/10 py-3 lg:hidden dark:border-white/10">
            {[...NAV, { to: '/faq', label: 'FAQ' }, { to: '/contact', label: 'Contact' }].map((n) => <NavLink key={n.to} to={n.to} className={({ isActive }) => `${link({ isActive })} py-3 text-base`}>{n.label}</NavLink>)}
            {!me && <Link to="/login" className="rounded-lg px-3 py-3 text-base font-medium">Sign in</Link>}
          </nav>
        )}
      </header>
      <main id="main" tabIndex={-1}><Outlet /><AdSlot /></main>
      <Footer />
      <div aria-hidden="true" style={{ height: 'var(--vb-bar-h, 0px)' }} />
      <div aria-hidden="true" className="h-14 md:hidden" />
      <BottomNav tabs={TABS} label="Main" />
      <PlayerBar />
    </>
  );
}

function Footer() {
  const col = 'grid content-start gap-2 text-sm';
  const a = 'text-slate-600 hover:text-ink hover:underline dark:text-slate-300 dark:hover:text-white';
  return (
    <footer className="mt-12 border-t border-ink/10 bg-paper-200/60 dark:border-white/10 dark:bg-ink-800/60">
      <div className="wrap grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo tagline />
          <p className="max-w-xs text-sm text-slate-600 dark:text-slate-300">Free Ugandan music, a protected marketplace, gigs and services, bulk SMS and business documents, all in one app.</p>
          <p className="text-sm font-medium">Pay with MTN Mobile Money or Airtel Money.</p>
        </div>
        <nav aria-label="Product" className={col}><b>Product</b><Link className={a} to="/how-it-works">How it works</Link><Link className={a} to="/features">Features</Link><Link className={a} to="/coins">Top up</Link>{FEATURES.socialPromos && <Link className={a} to="/pricing">Pricing</Link>}{FEATURES.youtubeVideo && <Link className={a} to="/video">Video</Link>}<Link className={a} to="/receipts">Receipts</Link><Link className={a} to="/documents">Documents</Link><Link className={a} to="/verify">Verify a document</Link><Link className={a} to="/login">Log in</Link><Link className={a} to="/register">Sign up free</Link><Link className={a} to="/charts">Weekly chart</Link><Link className={a} to="/gigs">Gigs</Link><Link className={a} to="/services">Services</Link><Link className={a} to="/casting">Casting calls</Link><Link className={a} to="/marketplace">Marketplace</Link><Link className={a} to="/bulk-sms">Bulk SMS</Link></nav>
        <nav aria-label="Solutions" className={col}><b>Solutions</b>{FEATURES.socialPromos && <><Link className={a} to="/business">Business advertising</Link><Link className={a} to="/creators">Creator promotion</Link></>}<Link className={a} to="/faq">FAQ</Link><Link className={a} to="/bulk-sms-uganda">Bulk SMS Uganda</Link><Link className={a} to="/promote-music-uganda">Promote your music</Link><Link className={a} to="/ugandan-music">Ugandan music free</Link><Link className={a} to="/hire-services-uganda">Hire services</Link><Link className={a} to="/earn-with-your-skills-uganda">Earn with your skills</Link><Link className={a} to="/online-marketplace-uganda">Marketplace Uganda</Link>{FEATURES.socialPromos && <><Link className={a} to="/earn-money-online-uganda">Earn online</Link><Link className={a} to="/social-media-marketing-uganda">Social media marketing</Link></>}</nav>
        <nav aria-label="Company" className={col}><b>Company</b><Link className={a} to="/contact">Contact</Link><Link className={a} to="/terms">Terms</Link><Link className={a} to="/privacy">Privacy</Link></nav>
      </div>
      <div className="border-t border-ink/10 dark:border-white/10">
        <div className="wrap space-y-2 py-6 text-xs text-slate-500 dark:text-slate-400">
          <p>© {new Date().getFullYear()} {site.legalName}. Built in {site.location}.</p>
          <p>Payments are processed by licensed mobile-money providers.</p>
        </div>
      </div>
    </footer>
  );
}
