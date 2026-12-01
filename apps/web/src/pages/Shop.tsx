import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { card, ugx } from '../lib/ui';
import { PaymentSheet } from '../components/PaymentSheet';

interface Pkg { id: string; name: string; coins: number; bonusCoins: number; discountPercent: number; badge: string | null; priceUgx: number; listPriceUgx: number }

export default function Shop() {
  const me = useMe().data;
  const pk = useQuery({ queryKey: ['packages'], queryFn: () => api<{ packages: Pkg[] }>('/packages') });
  const [sel, setSel] = useState<Pkg | null>(null);
  return (
    <div className="space-y-3 px-4">
      <h1 className="text-xl font-semibold">Coin shop</h1>
      {!me?.emailVerified && <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">Verify your email to buy coins.</p>}
      {pk.data?.packages.map((p) => (
        <button key={p.id} disabled={!me?.emailVerified} onClick={() => setSel(p)}
          className={`${card} flex w-full items-center justify-between text-left disabled:opacity-50`}>
          <span>
            <span className="block font-semibold">{p.name} {p.badge && <em className="ml-1 rounded bg-brand-500/10 px-2 text-xs not-italic text-brand-600">{p.badge}</em>}</span>
            <span className="text-2xl font-bold">{p.coins.toLocaleString()} SC</span>
            {p.bonusCoins > 0 && <span className="ml-2 text-sm text-green-700 dark:text-green-400">+{p.bonusCoins} bonus</span>}
          </span>
          <span className="text-right">
            {p.discountPercent > 0 && <span className="block text-xs text-slate-500 line-through">{ugx(p.listPriceUgx)}</span>}
            <span className="font-semibold">{ugx(p.priceUgx)}</span>
          </span>
        </button>
      ))}
      {sel && <PaymentSheet key={sel.id} title={`${sel.name} · ${sel.coins.toLocaleString()} SC`} amountUgx={sel.priceUgx} endpoint="/payments/purchase" extraBody={{ packageId: sel.id }}
        successText={(p) => `${p.coins.toLocaleString()} SC added.`} onClose={() => setSel(null)} />}
    </div>
  );
}
