import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { DirectPaySheet } from './DirectPay';
import { btn, ugx } from './DocBits';
import type { DocRec } from '../lib/docs';

export type GuestKind = 'invoice' | 'quotation' | 'certificate' | 'stamp';
interface Result { status: string; document?: DocRec; stampUnlocked?: boolean }

/** Pay once with MTN MoMo or Airtel Money and get the document (or the stamp download) with no account. Nothing is made until the server has verified the payment. */
export function GuestDocPay({ kind, data, price, label, disabled, onDone }: { kind: GuestKind; data: unknown; price: number; label: string; disabled?: boolean; onDone: (r: Result) => void }) {
  const [order, setOrder] = useState<{ id: string; token: string } | null>(null); const [sheet, setSheet] = useState(false); const [err, setErr] = useState('');
  const make = useMutation({
    mutationFn: () => api<{ orderId: string; amountUgx: number; orderToken: string }>('/docs/guest/orders', { body: { kind, data } }),
    onSuccess: (o) => { setErr(''); setOrder({ id: o.orderId, token: o.orderToken }); setSheet(true); },
    onError: (e) => setErr(e instanceof ApiError ? e.message : 'Could not start the payment'),
  });
  const poll = useQuery({ queryKey: ['doc-guest', order?.id], enabled: !!order, retry: false, refetchInterval: 3000, queryFn: () => api<Result>(`/docs/guest/orders/${order!.id}`, { headers: { 'X-Order-Token': order!.token } }) });
  useEffect(() => { if (poll.data && (poll.data.document || poll.data.stampUnlocked)) { onDone(poll.data); setOrder(null); setSheet(false); } }, [poll.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <button type="button" className={`${btn} w-full`} disabled={disabled || make.isPending} onClick={() => (order ? setSheet(true) : make.mutate())}>{make.isPending ? 'Please wait…' : `Pay ${ugx(price)} and get your ${label}`}</button>
      <p className="mt-1 text-center text-xs text-slate-600 dark:text-slate-300">MTN MoMo or Airtel Money. No account needed.</p>
      {err && <p role="alert" className="mt-1 text-sm text-red-700">{err}</p>}
      {sheet && order && <DirectPaySheet title={`Pay for your ${label}`} amountUgx={price} endpoint={`/docs/guest/orders/${order.id}/pay-momo`} body={{ orderToken: order.token }} successText="Payment received. Your document is being made." onClose={() => setSheet(false)} />}
    </div>
  );
}
