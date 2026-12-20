import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useMe } from '../lib/auth';
import { btn, btn2, input, ugx } from '../lib/ui';
import type { Track } from '../lib/player';
import { DirectPaySheet, usePayConfig } from './DirectPay';

const AMOUNTS = [1000, 2000, 5000, 10000];

/** Gift the artist of a song. Anyone can pay straight from MTN MoMo / Airtel Money, signed in or not. Signed-in members can also pay from their wallet. */
export function GiftSheet({ t, onClose }: { t: Track; onClose: () => void }) {
  const qc = useQueryClient(); const me = useMe().data; const cfg = usePayConfig().data;
  const member = !!me?.emailVerified;
  const w = useQuery({ queryKey: ['wallet'], enabled: member, queryFn: () => api<{ balance: number }>('/wallet') });
  const [via, setVia] = useState<'momo' | 'wallet'>('momo');
  const [amount, setAmount] = useState<number | ''>(2000); const [msg, setMsg] = useState(''); const [name, setName] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  const min = cfg?.giftMin ?? 500; const max = cfg?.giftMax ?? 200_000;
  const amt = typeof amount === 'number' ? amount : 0; const valid = Number.isInteger(amt) && amt >= min && amt <= max;
  const bal = w.data?.balance ?? 0; const short = w.data !== undefined && amt > bal;

  const fields = (
    <>
      <div className="grid grid-cols-4 gap-2">{AMOUNTS.map((a) => <button key={a} type="button" onClick={() => setAmount(a)} aria-pressed={amount === a} className={`rounded-xl border px-1 py-3 text-sm font-bold tabular-nums ${amount === a ? 'border-brand-600 bg-brand-500/10 text-brand-700 dark:text-brand-400' : 'border-slate-300 dark:border-white/15'}`}>{a / 1000}K</button>)}</div>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Or enter any amount (UGX)</span><input className={input} type="number" inputMode="numeric" min={min} max={max} value={amount} onChange={(e) => setAmount(e.target.value === '' ? '' : Math.floor(Number(e.target.value)))} /></label>
      {!valid && amount !== '' && <p className="text-xs text-amber-700 dark:text-amber-300">Gifts are between {ugx(min)} and {ugx(max)}.</p>}
      {!member && <label className="block"><span className="mb-1.5 block text-sm font-medium">Your name (optional)</span><input className={input} maxLength={30} placeholder="Shown to the artist" value={name} onChange={(e) => setName(e.target.value)} /></label>}
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Message (optional)</span><input className={input} maxLength={120} placeholder="Love this song!" value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
    </>
  );

  if (via === 'momo' || !member) return (
    <DirectPaySheet title={`Gift ${t.artist}`} subtitle={`for "${t.title}"`} amountUgx={amt} endpoint="/pay/gift" ready={valid} successText={`${t.artist} was told about your gift. Thank you for supporting their music.`}
      body={{ trackId: t.id, amount: amt, message: msg.trim() || undefined, name: member ? undefined : name.trim() || undefined }} onClose={onClose}>
      {member && <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-white/5" role="group" aria-label="How to pay"><button className="rounded-lg bg-white py-2 text-sm font-semibold shadow-sm dark:bg-ink-700" aria-pressed>Mobile money</button><button className="rounded-lg py-2 text-sm font-semibold text-slate-500" onClick={() => setVia('wallet')}>My wallet</button></div>}
      {fields}
      <p className="text-xs text-slate-500">The artist receives the gift minus a small service fee{cfg ? ` (${cfg.commissionPercent}%)` : ''}. No account needed.</p>
    </DirectPaySheet>
  );

  const send = async () => {
    setErr(''); setBusy(true);
    try { await api(`/music/${t.id}/gift`, { method: 'POST', body: { amount: amt, message: msg.trim() || undefined } }); setDone(true); for (const k of ['wallet', 'me-overview', 'tx']) qc.invalidateQueries({ queryKey: [k] }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Gift ${t.artist}`} onClick={onClose}>
      <div className="max-h-[92vh] w-full animate-sheet overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 dark:bg-ink-800 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-display text-lg font-extrabold">Gift {t.artist}</h2><p className="text-sm text-slate-500">for "{t.title}"</p></div>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-300 dark:border-white/15">×</button></div>
        {done ? (
          <div className="mt-6 space-y-3 text-center"><p className="font-display text-xl font-extrabold text-emerald-600 dark:text-emerald-400">Gift sent</p><p className="text-sm text-slate-500">{t.artist} will be notified. Thank you for supporting their music.</p><button className={`${btn} w-full`} onClick={onClose}>Done</button></div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-white/5" role="group" aria-label="How to pay"><button className="rounded-lg py-2 text-sm font-semibold text-slate-500" onClick={() => setVia('momo')}>Mobile money</button><button className="rounded-lg bg-white py-2 text-sm font-semibold shadow-sm dark:bg-ink-700" aria-pressed>My wallet</button></div>
            {fields}
            <p className="text-xs text-slate-500">Your wallet: <b>{ugx(bal)}</b>.</p>
            {short && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">Not enough in your wallet. Pay with <button className="font-semibold underline" onClick={() => setVia('momo')}>mobile money</button> instead, or <Link to="/shop" className="font-semibold underline">add money</Link>.</p>}
            {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
            <div className="grid grid-cols-2 gap-3"><button className={btn2} onClick={onClose}>Cancel</button><button className={btn} disabled={busy || short || !valid} onClick={send}>{busy ? 'Sending…' : `Gift ${ugx(amt)}`}</button></div>
          </div>
        )}
      </div>
    </div>
  );
}
