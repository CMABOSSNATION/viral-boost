import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, input, ugx } from '../lib/ui';
import { Turnstile } from './Turnstile';

export interface PayConfig { turnstile: boolean; giftMin: number; giftMax: number; commissionPercent: number; boostUgx: number }
export const usePayConfig = () => useQuery({ queryKey: ['pay-config'], staleTime: 60_000, queryFn: () => api<PayConfig>('/pay/config') });

interface Started { payment: { id: string }; guestToken?: string }
interface View { id: string; status: string; amountUgx: number; delivered: boolean; note: string | null; receiptRef: string }
const DONE = ['successful', 'failed', 'expired', 'cancelled', 'refunded'];

/** Pay straight from MTN MoMo or Airtel Money. No account is needed for gifts. Nothing is delivered until our server has confirmed the payment with LivePay; this sheet only shows the status. */
export function DirectPaySheet({ title, subtitle, amountUgx, endpoint, body, ready = true, successText, invalidate = [], onClose, children }: {
  title: string; subtitle?: string; amountUgx: number; endpoint: string; body: Record<string, unknown>; ready?: boolean; successText: string; invalidate?: string[]; onClose: () => void; children?: ReactNode;
}) {
  const cfg = usePayConfig().data;
  const [network, setNetwork] = useState<'MTN' | 'AIRTEL'>('MTN'); const [phone, setPhone] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [turn, setTurn] = useState('');
  const [started, setStarted] = useState<{ id: string; token?: string } | null>(null);
  const idem = useRef(crypto.randomUUID());                                   // one key per checkout attempt: a double tap cannot send two prompts
  const needsCheck = !!cfg?.turnstile;
  const pay = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await api<Started>(endpoint, { body: { ...body, phoneNumber: phone, network, ...(turn ? { turnstileToken: turn } : {}) }, headers: { 'Idempotency-Key': idem.current } });
      setStarted({ id: r.payment.id, token: r.guestToken });
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="max-h-[92vh] w-full animate-sheet overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 dark:bg-ink-800 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-display text-lg font-extrabold">{title}</h2>{subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}</div>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-300 dark:border-white/15">×</button></div>
        {started ? <Status s={started} successText={successText} invalidate={invalidate} onClose={onClose} onRetry={() => { setStarted(null); idem.current = crypto.randomUUID(); }} /> : (
          <div className="mt-4 space-y-4">
            {children}
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Mobile money network">
              {(['MTN', 'AIRTEL'] as const).map((n) => <button key={n} type="button" aria-pressed={network === n} onClick={() => setNetwork(n)} className={`rounded-xl border px-3 py-3 font-semibold ${network === n ? 'border-brand-600 bg-brand-500/10 text-brand-700 dark:text-brand-400' : 'border-slate-300 dark:border-white/15'}`}>{n === 'MTN' ? 'MTN MoMo' : 'Airtel Money'}</button>)}
            </div>
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Mobile money number</span><input className={input} inputMode="tel" autoComplete="tel" placeholder="0771234567" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
            {needsCheck && <Turnstile onToken={setTurn} />}
            {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
            <button className={`${btn} w-full`} disabled={busy || !ready || phone.replace(/\D/g, '').length < 9 || (needsCheck && !turn)} onClick={pay}>{busy ? 'Sending request…' : `Pay ${ugx(amountUgx)}`}</button>
            <p className="text-xs text-slate-500">You will get a prompt on your phone to approve with your PIN. We never see your PIN. Nothing is taken until you approve.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Status({ s, successText, invalidate, onClose, onRetry }: { s: { id: string; token?: string }; successText: string; invalidate: string[]; onClose: () => void; onRetry: () => void }) {
  const qc = useQueryClient(); const t0 = useRef(Date.now());
  const q = useQuery({
    queryKey: ['direct-pay', s.id], enabled: !!s.token || true, retry: false,
    queryFn: () => api<{ payment: View }>(`/pay/${s.id}`, { headers: s.token ? { 'X-Pay-Token': s.token } : {} }),
    refetchInterval: (query) => (DONE.includes(query.state.data?.payment.status ?? '') ? false : 3000),
  });
  const p = q.data?.payment;
  useEffect(() => { if (p?.status === 'successful') for (const k of ['wallet', 'notifications', 'me-overview', 'tx', 'mine', ...invalidate]) qc.invalidateQueries({ queryKey: [k] }); }, [p?.status, qc, invalidate]);
  if (p?.status === 'successful') return (
    <div className="mt-6 space-y-3 text-center"><p className="font-display text-xl font-extrabold text-emerald-600 dark:text-emerald-400">Payment confirmed</p><p className="text-sm text-slate-600 dark:text-slate-300">{p.note && p.note !== 'submitted' && p.note !== 'boosted' ? 'Your payment was received and added to your wallet.' : successText}</p><p className="text-xs text-slate-500">Receipt {p.receiptRef}</p><button className={`${btn} w-full`} onClick={onClose}>Done</button></div>);
  if (p && DONE.includes(p.status)) return (
    <div className="mt-6 space-y-3"><p className="font-semibold text-red-700 dark:text-red-400">{p.status === 'expired' ? 'The payment request expired.' : 'The payment was not completed.'} Nothing was taken from you.</p><button className={`${btn} w-full`} onClick={onRetry}>Try again</button></div>);
  const slow = Date.now() - t0.current > 5 * 60_000;
  return (
    <div className="mt-6 space-y-3"><p className="font-semibold">Check your phone and approve the payment.</p>
      <p className="text-sm text-slate-500">{q.isError ? 'You can close this. If you approve on your phone, it completes automatically.' : slow ? 'Still waiting. You can close this: it completes automatically once the payment is confirmed.' : 'Waiting for confirmation…'}</p>
      <button className={`${btn2} w-full`} onClick={onClose}>Close</button></div>);
}
