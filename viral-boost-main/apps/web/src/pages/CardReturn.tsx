import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { card, ugx } from '../lib/ui';
import { PageTitle } from '../components/Ui';

interface P { id: string; usd: number; creditUgx: number; status: 'pending' | 'successful' | 'failed' | 'expired' | 'cancelled'; credited: boolean; checkoutUrl: string | null }

/** Where the card payment page sends people back to. It keeps asking until the provider confirms, because only the confirmation adds money. */
export default function CardReturn() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['card-payment', id], queryFn: () => api<{ payment: P }>(`/cards/${id}`), retry: false, refetchInterval: (s) => (s.state.data?.payment.status === 'pending' || (s.state.data?.payment.status === 'successful' && !s.state.data.payment.credited) ? 3000 : false) });
  const p = q.data?.payment;
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Card payment" sub={p ? `$${p.usd.toFixed(2)}` : ''} />
      {q.isPending && <p className="text-slate-500">Checking your payment…</p>}
      {q.isError && <p role="alert" className="text-red-700">We could not find that payment. <Link className="underline" to="/shop">Back to Add money</Link></p>}
      {p?.status === 'successful' && p.credited && <div className={card} role="status"><p className="font-display text-xl font-extrabold text-emerald-600">Payment received</p><p className="mt-1 text-sm">{ugx(p.creditUgx)} was added to your wallet.</p><p className="mt-3 flex gap-4 text-sm font-semibold"><Link className="underline" to="/wallet">Go to wallet</Link><Link className="underline" to="/my-documents">Make a document</Link></p></div>}
      {p && p.status === 'pending' && <div className={card} role="status" aria-live="polite"><p className="font-display text-lg font-extrabold">Waiting for confirmation…</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">This usually takes a few seconds after you pay. You can leave this page open. If you have not paid yet, open the payment page again.</p>{p.checkoutUrl && <a className="mt-3 inline-block rounded-xl bg-boost-btn px-4 py-2.5 text-sm font-semibold text-white" href={p.checkoutUrl}>Open payment page</a>}</div>}
      {p?.status === 'successful' && !p.credited && <div className={card} role="status"><p className="font-semibold">Payment received. Adding it to your wallet…</p></div>}
      {p && ['failed', 'expired', 'cancelled'].includes(p.status) && <div className={card} role="alert"><p className="font-display text-lg font-extrabold text-red-700">{p.status === 'expired' ? 'This payment expired' : 'The payment was not completed'}</p><p className="mt-1 text-sm">Nothing was added to your wallet. If money left your card, it is returned by your bank, or contact support with the code {p.id.slice(0, 8)}.</p><Link className="mt-3 inline-block underline" to="/shop">Try again</Link></div>}
    </div>
  );
}
