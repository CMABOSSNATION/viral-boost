import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { btn2, card, ugx, when } from '../lib/ui';
import { Badge, BalanceCard } from '../components/Ui';
import { FEATURES } from '../lib/features';

interface Tx { id: string; type: string; amount: number; balanceAfter: number; description: string; receiptRef: string; createdAt: string }
interface Pay { id: string; receiptRef: string; package: string; amountUgx: number; coins: number; network: string | null; phone: string; status: string; createdAt: string }

export default function Wallet() {
  const [tab, setTab] = useState<'activity' | 'payments'>('activity');
  const w = useQuery({ queryKey: ['wallet'], queryFn: () => api<{ balance: number; earned: number; spent: number}>('/wallet') });
  const tx = useInfiniteQuery({
    queryKey: ['tx'], initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<{ transactions: Tx[]; nextCursor: string | null }>(`/wallet/transactions?limit=20${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  const pays = useQuery({ queryKey: ['payments'], enabled: tab === 'payments', queryFn: () => api<{ payments: Pay[] }>('/payments') });
  return (
    <div className="space-y-4 px-4">
      <h1 className="font-display text-2xl font-extrabold">Wallet</h1>
      <BalanceCard label="Wallet balance" balance={w.data?.balance} sub={`Earned ${ugx(w.data?.earned ?? 0)} · Spent ${ugx(w.data?.spent ?? 0)}`}>
        <Link to="/shop" className="inline-flex items-center rounded-xl bg-sun-500 px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-sun-400">Top up</Link>
        {FEATURES.withdrawals && <Link to="/earnings" className="inline-flex items-center rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/25">Withdraw</Link>}
      </BalanceCard>
      <a href="/api/wallet/export.csv" download className="block text-right text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400">Download wallet history (CSV)</a>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-white/5" role="tablist">
        {(['activity', 'payments'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition ${tab === t ? 'bg-white text-brand-700 shadow-sm dark:bg-ink-700 dark:text-white' : 'text-slate-500'}`}>{t === 'activity' ? 'Activity' : 'Payments'}</button>
        ))}
      </div>
      {tab === 'activity' ? (
        <ul className="space-y-2">
          {tx.data?.pages.flatMap((p) => p.transactions).map((t) => (
            <li key={t.id} className={`${card} flex items-center justify-between`}>
              <span><span className="block text-sm font-medium">{t.description}</span><span className="text-xs text-slate-500">{when(t.createdAt)} · {t.type}</span></span>
              <span className={`font-bold tabular-nums ${t.amount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{t.amount > 0 ? '+' : '-'}{Math.abs(t.amount).toLocaleString('en-US')}</span>
            </li>
          ))}
          {tx.data?.pages[0].transactions.length === 0 && <p className="text-sm text-slate-500">No wallet activity yet.</p>}
          {tx.hasNextPage && <button className={`${btn2} w-full`} onClick={() => tx.fetchNextPage()}>Load more</button>}
        </ul>
      ) : (
        <ul className="space-y-2">
          {pays.data?.payments.map((p) => (
            <li key={p.id} className={card}>
              <div className="flex justify-between"><b>{p.package}</b><Badge status={p.status} /></div>
              <p className="text-sm">{ugx(p.amountUgx)} · {p.network ?? ''} {p.phone}</p>
              <p className="text-xs text-slate-500">Receipt {p.receiptRef} · {when(p.createdAt)}</p>
            </li>
          ))}
          {pays.data?.payments.length === 0 && <p className="text-sm text-slate-500">No payments yet.</p>}
        </ul>
      )}
    </div>
  );
}
