import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { card, ugx } from '../lib/ui';

interface Cfg { enabled: boolean; packages: { usd: number; bonusPercent: number; creditUgx: number }[]; firstMaxUsd: number; dailyMaxUsd: number; lockWithdrawals: boolean }

/** Visa / Mastercard top-up in US dollars. It shows nothing at all until an admin switches cards on. The card is typed on the payment provider's page, never here. */
export function CardTopUp() {
  const me = useMe().data; const cfg = useQuery({ queryKey: ['card-config'], queryFn: () => api<Cfg>('/cards/config'), staleTime: 60_000 });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState<number | null>(null);
  const pay = useMutation({ mutationFn: (usd: number) => api<{ checkoutUrl: string }>('/cards/checkout', { method: 'POST', body: { usd } }), onMutate: (usd) => { setErr(''); setBusy(usd); }, onSuccess: (r) => window.location.assign(r.checkoutUrl), onError: (e) => { setBusy(null); setErr((e as Error).message); } });
  const c = cfg.data; if (!c?.enabled || !c.packages.length) return null;
  return (
    <section className={`${card} space-y-3`} aria-labelledby="card-top">
      <div><h2 id="card-top" className="font-display text-lg font-extrabold">Pay with card (Visa or Mastercard)</h2>
        <p className="text-xs text-slate-600 dark:text-slate-300">For customers outside Uganda. You pay in US dollars on a secure payment page, and we never see your card details.</p></div>
      <div className="grid grid-cols-2 gap-3">
        {c.packages.map((p) => <button key={p.usd} disabled={!me?.emailVerified || pay.isPending} onClick={() => pay.mutate(p.usd)} className="rounded-2xl border border-slate-200 p-3 text-left transition hover:border-brand-500/40 disabled:opacity-50 dark:border-white/10">
          <span className="block font-display text-xl font-extrabold tabular-nums">${p.usd}</span>
          <span className="block text-xs text-slate-600 dark:text-slate-300">adds {ugx(p.creditUgx)}{p.bonusPercent > 0 ? ` (includes ${p.bonusPercent}% bonus)` : ''}</span>
          {busy === p.usd && <span className="mt-1 block text-xs font-semibold text-brand-600">Opening payment page…</span>}
        </button>)}
      </div>
      {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      <p className="text-xs text-slate-500">Your first card payment can be up to ${c.firstMaxUsd}; after that up to ${c.dailyMaxUsd} a day. {c.lockWithdrawals ? 'Money added by card can be spent on VIRAL BOOST but cannot be withdrawn. ' : ''}If your bank disputes a payment, the matching credit can be removed from your wallet.</p>
    </section>
  );
}
