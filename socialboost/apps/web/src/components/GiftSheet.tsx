import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, input, ugx } from '../lib/ui';
import type { Track } from '../lib/player';

const AMOUNTS = [1000, 2000, 5000, 10000];

/** Gift money from your wallet to the artist of a song. */
export function GiftSheet({ t, onClose }: { t: Track; onClose: () => void }) {
  const qc = useQueryClient();
  const w = useQuery({ queryKey: ['wallet'], queryFn: () => api<{ balance: number }>('/wallet') });
  const [amount, setAmount] = useState<number | ''>(2000); const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  const bal = w.data?.balance ?? 0; const short = typeof amount === 'number' && w.data !== undefined && amount > bal;

  const send = async () => {
    setErr(''); setBusy(true);
    try {
      await api(`/music/${t.id}/gift`, { method: 'POST', body: { amount: Number(amount), message: msg.trim() || undefined } });
      setDone(true); for (const k of ['wallet', 'me-overview', 'tx']) qc.invalidateQueries({ queryKey: [k] });
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Gift ${t.artist}`} onClick={onClose}>
      <div className="max-h-[92vh] w-full animate-sheet overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 dark:bg-ink-800 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-display text-lg font-extrabold">Gift {t.artist}</h2><p className="text-sm text-slate-500">for "{t.title}"</p></div>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-300 dark:border-white/15">×</button></div>
        {done ? (
          <div className="mt-6 space-y-3 text-center"><p className="font-display text-xl font-extrabold text-emerald-600 dark:text-emerald-400">Gift sent</p>
            <p className="text-sm text-slate-500">{t.artist} will be notified. Thank you for supporting their music.</p><button className={`${btn} w-full`} onClick={onClose}>Done</button></div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-4 gap-2">{AMOUNTS.map((a) => <button key={a} type="button" onClick={() => setAmount(a)} aria-pressed={amount === a} className={`rounded-xl border px-1 py-3 text-sm font-bold tabular-nums ${amount === a ? 'border-brand-600 bg-brand-500/10 text-brand-700 dark:text-brand-400' : 'border-slate-300 dark:border-white/15'}`}>{a >= 1000 ? `${a / 1000}K` : a}</button>)}</div>
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Or enter an amount (UGX)</span><input className={input} type="number" inputMode="numeric" min={500} value={amount} onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))} /></label>
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Message (optional)</span><input className={input} maxLength={120} placeholder="Love this song!" value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
            <p className="text-xs text-slate-500">Your wallet: <b>{ugx(bal)}</b>. The artist receives the gift minus a small service fee.</p>
            {short && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">Not enough money in your wallet. <Link to="/shop" className="font-semibold underline">Add money</Link> first.</p>}
            {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
            <div className="grid grid-cols-2 gap-3"><button className={btn2} onClick={onClose}>Cancel</button>
              <button className={btn} disabled={busy || short || typeof amount !== 'number' || amount < 500} onClick={send}>{busy ? 'Sending…' : `Gift ${typeof amount === 'number' ? ugx(amount) : ''}`}</button></div>
          </div>
        )}
      </div>
    </div>
  );
}
