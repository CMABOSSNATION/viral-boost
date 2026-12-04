import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, ugx, when } from '../lib/ui';
import { Badge, PageTitle } from '../components/Ui';

interface Order {
  id: string; listingId: string; title: string; price: number; status: string; role: 'buyer' | 'seller'; cover: string; createdAt: string; paidAt: string | null;
  autoReleaseAt: string | null; sellerMarkedAt: string | null; completedAt: string | null; disputeReason: string | null; resolutionNote: string | null;
  counterpart: string; contactPhone: string | null; deliveryNote: string | null; commission?: number; sellerAmount?: number;
}
const LABEL: Record<string, Record<string, string>> = {
  buyer: { awaiting_payment: 'Waiting for payment', paid: 'Paid · held safely', completed: 'Completed', disputed: 'Under review', refunded: 'Refunded' },
  seller: { paid: 'Paid · deliver it', completed: 'You were paid', disputed: 'Under review', refunded: 'Refunded to buyer' },
};
const TONE: Record<string, string> = { awaiting_payment: 'pending', paid: 'successful', completed: 'completed', disputed: 'pending', refunded: 'paused' };
const plus = (p: string) => (p.startsWith('256') ? '+' + p : p);

function OrderCard({ o, onChange }: { o: Order; onChange: () => void }) {
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (path: string, body?: object, confirmMsg?: string) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusy(true); setNote('');
    try { await api(`/orders/${o.id}/${path}`, { method: 'POST', body: body ?? {} }); onChange(); } catch (e) { setNote(e instanceof ApiError ? e.message : 'Network error'); } finally { setBusy(false); }
  };
  const report = () => { const reason = window.prompt('What went wrong? (the item did not arrive, is not as described...)'); if (reason && reason.trim().length >= 5) void run('dispute', { reason: reason.trim() }); else if (reason !== null) setNote('Please describe the problem in a few words.'); };
  const buyer = o.role === 'buyer';
  return (
    <li className={`${card} space-y-3`}>
      <div className="flex gap-3">
        <img src={o.cover} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-slate-100 object-cover dark:bg-white/5" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2"><Link to={`/market/${o.listingId}`} className="truncate text-sm font-bold hover:underline">{o.title}</Link><Badge status={TONE[o.status] ?? 'paused'}>{LABEL[o.role][o.status] ?? o.status}</Badge></div>
          <p className="font-display text-sm font-extrabold tabular-nums">{ugx(o.price)}</p>
          <p className="text-xs text-slate-500">{buyer ? 'Seller' : 'Buyer'}: @{o.counterpart} · {when(o.createdAt)}</p>
        </div>
      </div>
      {!buyer && o.sellerAmount !== undefined && o.status !== 'refunded' && <p className="text-xs text-slate-500">You receive <b>{ugx(o.sellerAmount)}</b> (commission {ugx(o.commission ?? 0)}) once the buyer confirms.</p>}
      {o.contactPhone && ['paid', 'completed', 'disputed'].includes(o.status) && (
        <div className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-white/5">
          <p className="text-xs font-semibold text-slate-500">{buyer ? 'Seller contact (to arrange delivery)' : 'Buyer contact and delivery details'}</p>
          <p className="mt-1 font-semibold tabular-nums">{plus(o.contactPhone)}</p>
          {o.deliveryNote && <p className="mt-0.5 text-xs">Deliver to: {o.deliveryNote}</p>}
          {o.status === 'paid' && <a href={`tel:${plus(o.contactPhone)}`} className={`${btn2} mt-2 !py-2 text-sm`}>Call</a>}
        </div>
      )}
      {o.status === 'paid' && buyer && (<>
        <p className="text-xs text-slate-500">{o.sellerMarkedAt ? 'The seller says it was sent. ' : ''}If you do nothing, the seller is paid automatically on {o.autoReleaseAt ? when(o.autoReleaseAt) : 'the due date'}. Report a problem before then.</p>
        <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={busy} onClick={() => run('confirm', {}, 'Confirm you received the item? The seller will be paid.')}>I received it</button>
          <button className={`${btn2} !text-rose-600`} disabled={busy} onClick={report}>Report a problem</button>
        </div>
      </>)}
      {o.status === 'paid' && !buyer && !o.sellerMarkedAt && <button className={btn} disabled={busy} onClick={() => run('sent')}>Mark as sent</button>}
      {o.status === 'paid' && !buyer && o.sellerMarkedAt && <p className="text-xs text-slate-500">Marked as sent. You will be paid when the buyer confirms, or automatically on {o.autoReleaseAt ? when(o.autoReleaseAt) : 'the due date'}.</p>}
      {o.status === 'disputed' && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">Under review. The money stays on hold until we decide. {o.disputeReason ? `Reported: ${o.disputeReason}` : ''}</p>}
      {o.resolutionNote && <p className="text-xs text-slate-500">Note: {o.resolutionNote}</p>}
      {note && <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">{note}</p>}
    </li>
  );
}

export default function Orders() {
  const [role, setRole] = useState<'buying' | 'selling'>('buying'); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders', role], queryFn: () => api<{ orders: Order[] }>(`/orders?role=${role}`), refetchInterval: 30_000 });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['orders'] }); qc.invalidateQueries({ queryKey: ['earnings'] }); qc.invalidateQueries({ queryKey: ['notifications'] }); };
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="My orders" sub="Payments are held safely until delivery is confirmed" action={<Link to="/earnings" className={`${btn2} !px-4 !py-2.5`}>Earnings</Link>} />
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-white/5" role="tablist">
        {(['buying', 'selling'] as const).map((t) => <button key={t} role="tab" aria-selected={role === t} onClick={() => setRole(t)} className={`rounded-xl px-3 py-2.5 text-sm font-semibold capitalize transition ${role === t ? 'bg-white text-brand-700 shadow-sm dark:bg-ink-700 dark:text-white' : 'text-slate-500'}`}>{t === 'buying' ? 'I am buying' : 'I am selling'}</button>)}
      </div>
      {q.isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {q.data && q.data.orders.length === 0 && <div className={`${card} text-center`}><p className="font-display font-bold">No orders yet</p><p className="mt-1 text-sm text-slate-500">{role === 'buying' ? 'Items you buy will show here.' : 'When someone buys your item, it shows here.'}</p><Link to={role === 'buying' ? '/market' : '/market/sell'} className={`${btn2} mt-4`}>{role === 'buying' ? 'Browse the marketplace' : 'Sell an item'}</Link></div>}
      <ul className="space-y-3">{q.data?.orders.map((o) => <OrderCard key={o.id} o={o} onChange={refresh} />)}</ul>
    </div>
  );
}
