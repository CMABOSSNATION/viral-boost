import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLogout, useMe } from '../lib/auth';
import { card } from '../lib/ui';
import { PageTitle } from '../components/Ui';
import { Bell, Headset, Logout, Moon, Sun } from '../components/Icons';

const row = 'flex items-center justify-between gap-3 border-b border-slate-100 py-3 text-sm last:border-0 dark:border-white/10';

export default function Settings() {
  const me = useMe().data; const logout = useLogout(); const nav = useNavigate();
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const pick = (d: boolean) => {
    setDark(d); document.documentElement.classList.toggle('dark', d); document.documentElement.style.colorScheme = d ? 'dark' : 'light';
    try { localStorage.setItem('sb-theme', d ? 'dark' : 'light'); } catch { /* storage unavailable */ }
  };
  const seg = (on: boolean) => `inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${on ? 'bg-brand-600 text-white' : 'text-slate-400 hover:bg-white/5'}`;
  return (
    <div className="space-y-4 px-3 sm:px-5">
      <PageTitle title="Settings" sub="Your account and how the app looks." />
      <section className={card} aria-labelledby="acct"><h2 id="acct" className="font-display text-base font-bold">Account</h2>
        <dl className="mt-1">
          <div className={row}><dt className="text-slate-500">Name</dt><dd className="min-w-0 truncate font-medium">{me?.fullName}</dd></div>
          <div className={row}><dt className="text-slate-500">Username</dt><dd className="min-w-0 truncate font-medium">{me?.username}</dd></div>
          <div className={row}><dt className="text-slate-500">Email</dt><dd className="min-w-0 truncate font-medium">{me?.email}{me && !me.emailVerified ? ' (not verified)' : ''}</dd></div>
          <div className={row}><dt className="text-slate-500">Country</dt><dd className="font-medium">{me?.country}</dd></div>
        </dl></section>
      <section className={card} aria-labelledby="look"><h2 id="look" className="font-display text-base font-bold">Appearance</h2>
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-white/5 p-1" role="group" aria-label="Theme">
          <button type="button" aria-pressed={dark} onClick={() => pick(true)} className={seg(dark)}><Moon width="1.1em" height="1.1em" />Dark</button>
          <button type="button" aria-pressed={!dark} onClick={() => pick(false)} className={seg(!dark)}><Sun width="1.1em" height="1.1em" />Light</button>
        </div></section>
      <section className={card}>
        <Link to="/notifications" className={row}><span className="inline-flex items-center gap-2"><Bell width="1.2em" height="1.2em" />Alerts</span><span aria-hidden="true">›</span></Link>
        <Link to="/support" className={row}><span className="inline-flex items-center gap-2"><Headset width="1.2em" height="1.2em" />Support</span><span aria-hidden="true">›</span></Link>
        <button type="button" onClick={async () => { await logout(); nav('/login'); }} className={`${row} w-full text-left`}><span className="inline-flex items-center gap-2 text-rose-400"><Logout width="1.2em" height="1.2em" />Log out</span></button>
      </section>
    </div>
  );
}
