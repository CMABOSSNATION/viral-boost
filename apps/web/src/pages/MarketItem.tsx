import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';
import { Flag } from '../components/Icons';
import { ShareButton } from '../components/ShareButton';
import { price, type Listing } from './Market';
import { DirectPaySheet } from '../components/DirectPay';

interface Detail extends Listing { description: string; seller: string; mine: boolean; canBuy: boolean; reserved: boolean; commissionPercent?: number; photos: string[]; boostCost: number; boostDays: number }
const COND: Record<string, string> = { new: 'New', used: 'Used', na: '' };

/** Pay for the item inside Viral Boost with MTN or Airtel. The money is held until the buyer confirms delivery. */
function BuySheet({ d, onClose }: { d: Detail; onClose: () => void }) {
  const nav = useNavigate(); const qc = useQueryClient();
  const [phone, setPhone] = useState(''); const [network, setNetwork] = useState<'MTN' | 'AIRTEL'>('MTN'); const [note, setNote] = useState('');
  const [step, setStep] = useState<'form' | 'waiting' | 'paid' | 'refunded' | 'failed'>('form'); const [orderId, setOrderId] = useState(''); const [paymentId, setPaymentId] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [secs, setSecs] = useState(0);

  const start = async () => {
    setErr(''); setBusy(true);
    try { const r = await api<{ orderId: string; paymentId: string }>('/orders', { method: 'POST', body: { listingId: d.id, phone, network, note } }); setOrderId(r.orderId); setPaymentId(r.paymentId); setStep('waiting'); setSecs(0); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (step !== 'waiting') return;
    const t = setInterval(async () => {
      setSecs((x) => x + 4);
      try {
        const r = await api<{ order: { status: string } }>(`/orders/${orderId}`);
        if (r.order.status === 'paid') { setStep('paid'); qc.invalidateQueries({ queryKey: ['market'] }); qc.invalidateQueries({ queryKey: ['market-item', d.id] }); }
        else if (r.order.status === 'refunded') setStep('refunded');
        else if (r.order.status === 'cancelled') setStep('failed');
      } catch { /* keep waiting */ }
    }, 4000);
    return () => clearInterval(t);
  }, [step, orderId, d.id, qc]);

  const tab = (n: 'MTN' | 'AIRTEL', label: string) => <button type="button" onClick={() => setNetwork(n)} aria-pressed={network === n} className={`rounded-xl border px-3 py-3 text-sm font-semibold ${network === n ? 'border-brand-600 bg-brand-500/10 text-brand-700 dark:text-brand-400' : 'border-slate-300 dark:border-white/15'}`}>{label}</button>;
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label="Buy this item">
      <div className="max-h-[92vh] w-full animate-sheet overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 dark:bg-ink-800 sm:max-w-md sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-display text-lg font-extrabold">Buy securely</h2><p className="text-sm text-slate-500">{d.title}</p></div>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-300 dark:border-white/15">×</button></div>

        {step === 'form' && (<div className="mt-4 space-y-4">
          <div className="rounded-xl bg-brand-500/10 p-3 text-sm"><p className="font-display text-xl font-extrabold tabular-nums">{ugx(d.price)}</p>
            <p className="mt-1 text-xs">No extra fees for you. Your money is held by Viral Boost and only released to the seller after you confirm you received the item.</p></div>
          <div><p className="mb-1.5 text-sm font-medium">Pay with</p><div className="grid grid-cols-2 gap-3">{tab('MTN', 'MTN MoMo')}{tab('AIRTEL', 'Airtel Money')}</div></div>
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Your mobile money number</span><input className={input} type="tel" inputMode="tel" placeholder="07XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Where should it be delivered?</span><textarea className={input} rows={2} maxLength={300} placeholder="Area and landmark, e.g. Ntinda, near the market" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
          <button className={`${btn} w-full !py-3.5`} disabled={busy || phone.trim().length < 9 || note.trim().length < 3} onClick={start}>{busy ? 'Starting…' : `Pay ${ugx(d.price)}`}</button>
        </div>)}

        {step === 'waiting' && (<div className="mt-6 space-y-3 text-center">
          <p className="font-display text-lg font-bold">Approve the payment on your phone</p>
          <p className="text-sm text-slate-500">Enter your mobile money PIN when the prompt appears. This page updates by itself.</p>
          <p className="text-xs text-slate-400" role="status">Waiting… {secs}s</p>
          <button className="mt-2 inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-rose-600 dark:border-white/15" onClick={async () => { try { await api(`/payments/${paymentId}/cancel`, { method: 'POST', body: {} }); } catch { /* ignore */ } setStep('failed'); }}>Cancel payment</button>
          {secs >= 120 && <p className="text-xs text-slate-500">Taking long? You can close this. Your order will appear under <b>My orders</b> as soon as the payment arrives.</p>}
        </div>)}

        {step === 'paid' && (<div className="mt-6 space-y-3 text-center">
          <p className="font-display text-xl font-extrabold text-emerald-600 dark:text-emerald-400">Payment received</p>
          <p className="text-sm text-slate-500">Your money is held safely. You can now see the seller's phone number in My orders to arrange delivery. Tap "I received it" when you have the item.</p>
          <button className={`${btn} w-full`} onClick={() => nav('/orders')}>View my order</button>
        </div>)}

        {step === 'refunded' && (<div className="mt-6 space-y-3 text-center"><p className="font-display text-lg font-bold">Item no longer available</p>
          <p className="text-sm text-slate-500">Someone else bought it first. Your money was added to your wallet and you can withdraw it or use it again.</p>
          <button className={`${btn} w-full`} onClick={() => nav('/earnings')}>Open wallet</button></div>)}

        {step === 'failed' && (<div className="mt-6 space-y-3 text-center"><p className="font-display text-lg font-bold">Payment not completed</p>
          <p className="text-sm text-slate-500">No money was taken. You can try again.</p>
          <button className={`${btn2} w-full`} onClick={() => { setStep('form'); setErr(''); }}>Try again</button></div>)}
      </div>
    </div>
  );
}

export default function MarketItem() {
  const { id } = useParams(); const nav = useNavigate(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['market-item', id], queryFn: () => api<Detail>(`/market/${id}`), retry: false });
  const [shot, setShot] = useState(0); const [note, setNote] = useState(''); const [buying, setBuying] = useState(false); const [boostPay, setBoostPay] = useState(false);
  const d = q.data;
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try { await fn(); setNote(done ?? ''); qc.invalidateQueries({ queryKey: ['market-item', id] }); qc.invalidateQueries({ queryKey: ['market'] }); qc.invalidateQueries({ queryKey: ['market-mine'] }); qc.invalidateQueries({ queryKey: ['wallet'] }); }
    catch (e) { setNote(e instanceof ApiError ? e.message : 'Something went wrong'); }
  };
  if (q.isLoading) return <p className="px-4 text-sm text-slate-500">Loading…</p>;
  if (!d) return <div className="space-y-3 px-4"><p className="text-sm">This item is no longer available.</p><Link to="/market" className={btn2}>Back to marketplace</Link></div>;
  return (
    <div className="space-y-4 px-4">
      <Link to="/market" className="inline-block text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400">‹ Marketplace</Link>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5">
        {d.photos.length > 0 && <img src={d.photos[shot]} alt={d.title} className="aspect-square w-full object-cover" />}
      </div>
      {d.photos.length > 1 && <div className="flex gap-2">{d.photos.map((p, i) => <button key={p} onClick={() => setShot(i)} aria-label={`Photo ${i + 1}`} className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === shot ? 'border-brand-600' : 'border-transparent'}`}><img src={p} alt="" className="h-full w-full object-cover" /></button>)}</div>}
      <div>
        <p className="font-display text-2xl font-extrabold tabular-nums">{price(d.price)}</p>
        <h1 className="mt-1 text-lg font-bold">{d.title}</h1>
        <p className="mt-1 text-xs text-slate-500">{[d.category, COND[d.condition], d.location, `Posted ${when(d.createdAt)}`, `${d.views} views`].filter(Boolean).join(' · ')}</p>
        {d.status === 'sold' && <p className="mt-2 inline-block rounded-full bg-slate-200 px-3 py-1 text-xs font-bold dark:bg-white/10">Sold</p>}
        {d.featured && <p className="mt-2 inline-block rounded-full bg-sun-500 px-3 py-1 text-xs font-extrabold text-ink">Featured</p>}
      </div>
      <ShareButton path={`/item/${d.id}`} title={d.title} text={`${price(d.price)} on VIRAL BOOST`} className={`${btn2} w-full`} />
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{d.description}</p>
      <p className="text-sm text-slate-500">Seller: <b>@{d.seller}</b></p>

      {d.canBuy && <button className={`${btn} w-full !py-3.5 text-base`} onClick={() => setBuying(true)}>Buy now · {ugx(d.price)}</button>}
      {!d.mine && d.status === 'active' && d.reserved && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">Someone is paying for this item right now. Check back in a few minutes.</p>}
      {!d.mine && d.status === 'active' && !d.canBuy && !d.reserved && d.price < 500 && <p className="text-sm text-slate-500">This item has no fixed price, so it cannot be bought in the app.</p>}
      <div className="rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">
        <b>Buy safely:</b> always pay inside Viral Boost. Your payment is held until you confirm you received the item, and you can report a problem before then. Never pay a seller outside the app.
      </div>

      {d.mine && (
        <div className={`${card} space-y-3`}>
          <p className="font-display text-sm font-bold">Manage your item</p>
          {d.commissionPercent !== undefined && <p className="text-xs text-slate-500">When it sells you receive {ugx(d.price - Math.round((d.price * d.commissionPercent) / 100))} ({d.commissionPercent}% commission). The buyer pays inside the app and you are paid after they confirm delivery.</p>}
          <div className="flex flex-wrap gap-2">
            {d.status === 'active' && <button className={btn2} onClick={() => run(() => api(`/market/${id}/status`, { method: 'POST', body: { status: 'sold' } }), 'Marked as sold.')}>Mark as sold</button>}
            {d.status === 'active' && <button className={btn2} onClick={() => setBoostPay(true)}>Boost with mobile money</button>}
            {d.status === 'sold' && <button className={btn2} onClick={() => run(() => api(`/market/${id}/status`, { method: 'POST', body: { status: 'active' } }), 'Item is active again.')}>Relist</button>}
            {d.status === 'active' && <button className={btn} onClick={() => { if (window.confirm(`Feature this item at the top for ${d.boostDays} days for UGX ${d.boostCost}?`)) void run(() => api(`/market/${id}/boost`, { method: 'POST', body: {} }), 'Boosted. Your item is featured.'); }}>Boost · UGX {d.boostCost}</button>}
            <button className={`${btn2} !text-rose-600`} onClick={() => { if (window.confirm('Delete this item permanently?')) void run(() => api(`/market/${id}`, { method: 'DELETE' })).then(() => nav('/market/sell')); }}>Delete</button>
          </div>
        </div>
      )}
      {note && <p className="rounded-xl bg-brand-500/10 p-3 text-sm" role="status">{note}</p>}
      {boostPay && <DirectPaySheet title="Boost this item" subtitle={`Featured at the top for ${d.boostDays} days`} amountUgx={d.boostCost} endpoint="/pay/boost" body={{ listingId: id }} invalidate={['market-item']} successText="Your payment arrived and your item is now featured." onClose={() => setBoostPay(false)} />}
      {buying && <BuySheet d={d} onClose={() => setBuying(false)} />}
      {!d.mine && (
        <button onClick={() => { if (window.confirm('Report this item as a scam, illegal or not allowed?')) void run(() => api(`/market/${id}/report`, { method: 'POST', body: {} }), 'Thanks, we will review it.'); }} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:underline"><Flag width="1em" height="1em" />Report this item</button>
      )}
    </div>
  );
}
