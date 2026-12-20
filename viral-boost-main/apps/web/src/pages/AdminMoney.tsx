import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, ugx, when } from '../lib/ui';

interface AOrder { id: string; title: string; price: number; commission: number; sellerAmount: number; status: string; buyer: string; seller: string; buyerPhone: string; sellerPhone: string; paidAt: string | null; disputedAt: string | null; disputeReason: string | null; deliveryNote: string; sellerMarkedAt: string | null }
const pill = (on: boolean) => `shrink-0 rounded-full px-4 py-2 text-sm font-semibold capitalize ${on ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/15'}`;

/** Admin: decide disputes. "Release" pays the seller; "Refund" returns the money to the buyer's earnings wallet. */
export function AdminOrders() {
  const qc = useQueryClient(); const [status, setStatus] = useState('disputed'); const [err, setErr] = useState('');
  const q = useQuery({ queryKey: ['admin-orders', status], queryFn: () => api<{ orders: AOrder[] }>(`/admin/orders?status=${status}`) });
  const resolve = async (id: string, action: 'release' | 'refund') => {
    const note = window.prompt(action === 'release' ? 'Pay the seller. Add a note (optional):' : 'Refund the buyer. Add a note (optional):');
    if (note === null) return;
    try { await api(`/admin/orders/${id}/resolve`, { method: 'POST', body: { action, note: note || undefined } }); setErr(''); qc.invalidateQueries({ queryKey: ['admin-orders'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto">{['disputed', 'paid', 'completed', 'refunded'].map((s) => <button key={s} onClick={() => setStatus(s)} className={pill(status === s)}>{s}</button>)}</div>
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      {q.data?.orders.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      {q.data?.orders.map((o) => (
        <div key={o.id} className={`${card} space-y-2 text-sm`}>
          <p className="font-bold">{o.title} · {ugx(o.price)}</p>
          <p className="text-xs text-slate-500">Buyer @{o.buyer} ({o.buyerPhone}) · Seller @{o.seller} (+{o.sellerPhone}) · seller receives {ugx(o.sellerAmount)}, commission {ugx(o.commission)}</p>
          <p className="text-xs text-slate-500">Paid {o.paidAt ? when(o.paidAt) : '—'} · {o.sellerMarkedAt ? 'seller marked as sent' : 'not marked as sent'} · deliver to: {o.deliveryNote}</p>
          {o.disputeReason && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">Buyer says: {o.disputeReason}</p>}
          {['disputed', 'paid'].includes(o.status) && <div className="flex flex-wrap gap-2"><button className={`${btn} !py-2 text-sm`} onClick={() => resolve(o.id, 'release')}>Pay the seller</button><button className={`${btn2} !py-2 text-sm`} onClick={() => resolve(o.id, 'refund')}>Refund the buyer</button></div>}
        </div>
      ))}
    </div>
  );
}

interface AWithdrawal { id: string; amount: number; phone: string; network: string; status: string; note: string | null; createdAt: string; username: string; fullName: string }

/** Admin: withdrawals. Pay by hand from your LivePay dashboard, then tap "Mark paid". "Reject" returns the money to the member. */
export function AdminWithdrawals() {
  const qc = useQueryClient(); const [status, setStatus] = useState('pending'); const [err, setErr] = useState('');
  const q = useQuery({ queryKey: ['admin-withdrawals', status], queryFn: () => api<{ withdrawals: AWithdrawal[] }>(`/admin/withdrawals?status=${status}`) });
  const act = async (id: string, action: 'paid' | 'reject') => {
    const note = window.prompt(action === 'paid' ? 'Confirm you have paid this by mobile money. Add a note (optional):' : 'Reject and return the money to the member. Add a reason:');
    if (note === null) return;
    try { await api(`/admin/withdrawals/${id}`, { method: 'POST', body: { action, note: note || undefined } }); setErr(''); qc.invalidateQueries({ queryKey: ['admin-withdrawals'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto">{['pending', 'paid', 'rejected'].map((s) => <button key={s} onClick={() => setStatus(s)} className={pill(status === s)}>{s}</button>)}</div>
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      {q.data?.withdrawals.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      {q.data?.withdrawals.map((w) => (
        <div key={w.id} className={`${card} space-y-2 text-sm`}>
          <p className="font-bold">{ugx(w.amount)} to {w.phone} ({w.network})</p>
          <p className="text-xs text-slate-500">@{w.username} · {w.fullName} · requested {when(w.createdAt)}{w.note ? ` · ${w.note}` : ''}</p>
          {w.status === 'pending' && <div className="flex flex-wrap gap-2"><button className={`${btn} !py-2 text-sm`} onClick={() => act(w.id, 'paid')}>Mark paid</button><button className={`${btn2} !py-2 text-sm !text-rose-600`} onClick={() => act(w.id, 'reject')}>Reject</button></div>}
        </div>
      ))}
    </div>
  );
}
