import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, input, ugx } from '../lib/ui';

export interface Pay { id: string; receiptRef: string; kind?: string; package: string; amountUgx: number; coins: number; status: string }
const TERMINAL = ['successful', 'failed', 'expired', 'cancelled', 'refunded'];

/** Mobile-money checkout used for both coin packages and subscription plans. Fulfilment only ever happens server-side
 *  after LivePay verification; this sheet just shows the status. */
export function PaymentSheet({ title, amountUgx, endpoint, extraBody, successText, onClose }: {
  title: string; amountUgx: number; endpoint: string; extraBody: Record<string, unknown>; successText: (p: Pay) => string; onClose: () => void;
}) {
  const [network, setNetwork] = useState<'MTN' | 'AIRTEL'>('MTN');
  const [phone, setPhone] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [payId, setPayId] = useState<string | null>(null);
  const idem = useRef(crypto.randomUUID());     // one key per checkout attempt: double-taps can't create two payments
  const pay = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await api<{ payment: Pay }>(endpoint, { body: { ...extraBody, phoneNumber: phone, network }, headers: { 'Idempotency-Key': idem.current } });
      setPayId(r.payment.id);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/50" onClick={onClose}>
      <div className="mx-auto w-full max-w-2xl rounded-t-3xl bg-white p-5 pb-8 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">{title}</h2>
        {payId ? <Status id={payId} successText={successText} onClose={onClose} onRetry={() => { setPayId(null); idem.current = crypto.randomUUID(); }} /> : (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(['MTN', 'AIRTEL'] as const).map((n) => (
                <button key={n} onClick={() => setNetwork(n)} className={`rounded-xl border px-3 py-3 font-medium ${network === n ? 'border-brand-600 bg-brand-500/10 text-brand-600' : 'border-slate-300 dark:border-slate-700'}`}>{n === 'MTN' ? 'MTN MoMo' : 'Airtel Money'}</button>
              ))}
            </div>
            <input aria-label="Mobile money number e.g. 0771234567" className={input} inputMode="tel" placeholder="Mobile money number e.g. 0771234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
            {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
            <button className={`${btn} w-full`} disabled={busy || phone.length < 9} onClick={pay}>{busy ? 'Sending request…' : `Pay ${ugx(amountUgx)}`}</button>
            <button className={`${btn2} w-full`} onClick={onClose}>Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Status({ id, successText, onClose, onRetry }: { id: string; successText: (p: Pay) => string; onClose: () => void; onRetry: () => void }) {
  const qc = useQueryClient(); const t0 = useRef(Date.now());
  const q = useQuery({
    queryKey: ['pay', id], queryFn: () => api<{ payment: Pay }>(`/payments/${id}`),
    refetchInterval: (query) => (TERMINAL.includes(query.state.data?.payment.status ?? '') ? false : 3000),
  });
  const p = q.data?.payment;
  useEffect(() => {
    if (p?.status === 'successful') for (const k of ['wallet', 'notifications', 'me-overview', 'subscription', 'tx']) qc.invalidateQueries({ queryKey: [k] });
  }, [p?.status, qc]);

  if (p?.status === 'successful') return (<div className="mt-4 space-y-3"><p className="text-lg font-semibold text-green-700 dark:text-green-400">Payment confirmed. {successText(p)}</p><p className="text-xs text-slate-500">Receipt {p.receiptRef}</p><button className={`${btn} w-full`} onClick={onClose}>Done</button></div>);
  if (p && TERMINAL.includes(p.status)) return (<div className="mt-4 space-y-3"><p className="font-semibold text-red-700 dark:text-red-400">{p.status === 'expired' ? 'The payment request expired.' : 'The payment was not completed.'} Nothing was added and this attempt was not charged.</p><button className={`${btn} w-full`} onClick={onRetry}>Try again</button></div>);
  const slow = Date.now() - t0.current > 5 * 60_000;
  return (
    <div className="mt-4 space-y-2">
      <p className="font-semibold">Check your phone and approve the payment prompt.</p>
      <p className="text-sm text-slate-500">{slow ? 'Still waiting. You can close this: it completes automatically once the payment is confirmed.' : 'Waiting for confirmation…'}</p>
      <div className="grid grid-cols-2 gap-3">
        <button className={btn2} onClick={onClose}>Close</button>
        <button className={`${btn2} !text-rose-600`} onClick={async () => { try { await api(`/payments/${id}/cancel`, { method: 'POST', body: {} }); } catch { /* the prompt on your phone can simply be ignored */ } onClose(); }}>Cancel payment</button>
      </div>
      <p className="text-xs text-slate-500">If you cancel, ignore any prompt that still appears on your phone. Only one payment can wait at a time.</p>
    </div>
  );
}
