import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../lib/api';
import { btn } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';

/** The page behind "Stop these emails". Asks once, then stops the task reminder emails. */
export default function Unsubscribe() {
  useSeo('/unsubscribe', { noindex: true, title: 'Stop task emails' });
  const [sp] = useSearchParams(); const u = sp.get('u') ?? ''; const t = sp.get('t') ?? '';
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'bad'>('ask'); const [err, setErr] = useState('');
  const go = async () => {
    setState('busy');
    try { await api('/reminders/unsubscribe', { body: { u, t } }); setState('done'); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); setState('bad'); }
  };
  return (
    <main className="wrap max-w-md space-y-4 py-16 text-center">
      <h1 className="font-display text-2xl font-extrabold">{state === 'done' ? 'You are unsubscribed' : 'Stop task emails?'}</h1>
      {state === 'done' ? <p className="text-slate-600 dark:text-slate-300">We will not send you task reminder emails any more. You can turn them back on any time in Notifications after you sign in.</p>
        : <><p className="text-slate-600 dark:text-slate-300">You will stop getting the daily email about new tasks. Your account and earnings are not affected.</p>
          {state === 'bad' && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
          <button className={`${btn} w-full`} disabled={state === 'busy' || !u || !t} onClick={go}>{state === 'busy' ? 'Working…' : 'Yes, stop the emails'}</button></>}
      <p><Link to="/" className="text-sm underline">Back to VIRAL BOOST</Link></p>
    </main>
  );
}
