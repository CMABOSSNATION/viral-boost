import { useCallback, useState, type FormEvent } from 'react';
import site from '../../../site.config.json';
import { api, ApiError } from '../../lib/api';
import { useConfig } from '../../lib/public';
import { useSeo } from '../../seo/useSeo';
import { Turnstile } from '../../components/Turnstile';
import { PageHero } from '../../components/PublicBits';
import { Mail } from '../../components/Icons';

const TOPICS = [['general', 'General question'], ['support', 'Account or payment support'], ['business', 'Advertising for my business'], ['partnership', 'Partnership'], ['press', 'Press'], ['privacy', 'Privacy request']] as const;

export default function Contact() {
  useSeo('/contact'); const cfg = useConfig();
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle'); const [err, setErr] = useState('');
  const [ts, setTs] = useState(''); const [tsKey, setTsKey] = useState(0); const onToken = useCallback((t: string) => setTs(t), []);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setErr(''); setState('sending');
    const d = Object.fromEntries(new FormData(e.currentTarget).entries());
    try { await api('/contact', { body: { ...d, turnstileToken: ts || undefined } }); setState('sent'); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Network error. Please try again.'); setState('idle'); setTsKey((k) => k + 1); setTs(''); }
  };
  const f = 'mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-3 dark:border-white/20 dark:bg-ink-800'; const l = 'block text-sm font-medium';
  return (
    <>
      <PageHero eyebrow="Contact" title="Contact us" intro="Tell us what you need and we will reply by email. For payment problems, include the receipt reference from your Wallet." />
      <div className="wrap grid gap-10 py-14 lg:grid-cols-[1.3fr_0.7fr]">
        {state === 'sent' ? (
          <div className="panel" role="status"><h2 className="text-2xl font-bold">Message sent</h2><p className="mt-2 text-slate-600 dark:text-slate-300">Thank you. We will reply to the email address you gave us.</p></div>
        ) : (
          <form onSubmit={submit} className="panel grid gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className={l} htmlFor="name">Your name</label><input id="name" name="name" required minLength={2} maxLength={80} autoComplete="name" className={f} /></div>
              <div><label className={l} htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="email" className={f} /></div>
            </div>
            <div><label className={l} htmlFor="topic">Topic</label><select id="topic" name="topic" className={f} defaultValue="general">{TOPICS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
            <div><label className={l} htmlFor="message">Message</label><textarea id="message" name="message" required minLength={10} maxLength={2000} rows={6} className={f} /></div>
            {/* Honeypot: invisible to people and assistive tech, irresistible to bots */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            {cfg.data?.turnstile && <Turnstile key={tsKey} onToken={onToken} />}
            {err && <p className="text-sm font-medium text-red-700 dark:text-red-400" role="alert">{err}</p>}
            <button className="btn-primary justify-self-start" disabled={state === 'sending' || (!!cfg.data?.turnstile && !ts)}>{state === 'sending' ? 'Sending…' : 'Send message'}</button>
          </form>)}
        <aside className="grid content-start gap-4">
          <div className="panel"><h2 className="flex items-center gap-2 font-bold"><Mail /> Email</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{site.supportEmail}</p></div>
          <div className="panel"><h2 className="font-bold">Where we are</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{site.location}</p></div>
          <p className="text-xs text-slate-500 dark:text-slate-400">We use your details only to answer your message. See our Privacy Policy.</p>
        </aside>
      </div>
    </>
  );
}
