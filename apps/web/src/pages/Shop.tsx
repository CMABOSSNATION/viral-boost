import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { card, ugx } from '../lib/ui';
import { PageTitle } from '../components/Ui';
import { PaymentSheet } from '../components/PaymentSheet';
import { CardTopUp } from '../components/CardTopUp';
import { useGeo } from '../lib/geo';

interface Pkg { id: string; name: string; coins: number; bonusCoins: number; discountPercent: number; badge: string | null; priceUgx: number; listPriceUgx: number }

/** Add money to the wallet with MTN MoMo or Airtel Money. The amount paid is the amount credited. */
export default function Shop() {
  const me = useMe().data;
  const pk = useQuery({ queryKey: ['packages'], queryFn: () => api<{ packages: Pkg[] }>('/packages') });
  const w = useQuery({ queryKey: ['wallet'], queryFn: () => api<{ balance: number }>('/wallet') });
  const [sel, setSel] = useState<Pkg | null>(null); const geo = useGeo();
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Add money" sub={w.data ? `Wallet balance: ${ugx(w.data.balance)}` : 'Top up your wallet with mobile money'} />
      {!me?.emailVerified && <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">Verify your email to add money.</p>}
      {geo.international && <CardTopUp />}
      {geo.international && <p className="px-1 text-xs text-slate-500">Prices below are for Uganda and are paid with MTN MoMo or Airtel Money.</p>}
      <div className="grid grid-cols-2 gap-3">
        {pk.data?.packages.map((p) => (
          <button key={p.id} disabled={!me?.emailVerified} onClick={() => setSel(p)} className={`${card} text-left transition hover:border-brand-500/40 disabled:opacity-50`}>
            <span className="block text-xs font-semibold text-slate-500">{p.name}</span>
            <span className="mt-1 block font-display text-xl font-extrabold tabular-nums">{ugx(p.priceUgx)}</span>
          </button>
        ))}
      </div>
      <p className="px-1 text-xs text-slate-500">You pay with MTN MoMo or Airtel Money. The full amount goes into your wallet, and you can use it to buy, hire, boost items, send bulk SMS and gift artists.</p>
      {!geo.international && <CardTopUp />}
      {sel && <PaymentSheet key={sel.id} title={`Add ${ugx(sel.priceUgx)}`} amountUgx={sel.priceUgx} endpoint="/payments/purchase" extraBody={{ packageId: sel.id }}
        successText={() => `${ugx(sel.priceUgx)} added to your wallet.`} onClose={() => setSel(null)} />}
    </div>
  );
}
