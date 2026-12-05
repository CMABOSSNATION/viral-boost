import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { btn, card, ugx, when } from '../lib/ui';
import { PaymentSheet } from '../components/PaymentSheet';

interface Plan { id: string; name: string; tier: string; priceUgx: number; interval: string; features: string[] }
interface Sub { current: { plan: string; tier: string; planId: string | null; expiresAt: string | null }; history: { plan: string; status: string; from: string; to: string }[] }

export default function Plans() {
  const me = useMe().data;
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<{ plans: Plan[] }>('/plans') });
  const sub = useQuery({ queryKey: ['subscription'], queryFn: () => api<Sub>('/subscriptions/me') });
  const [sel, setSel] = useState<Plan | null>(null);
  const cur = sub.data?.current;
  return (
    <div className="space-y-3 px-4">
      <h1 className="text-xl font-semibold">Plans</h1>
      {cur && <p className="rounded-xl bg-brand-500/10 p-3 text-sm">You are on <b>{cur.plan}</b>{cur.expiresAt ? ` until ${when(cur.expiresAt)}` : ''}.</p>}
      {!me?.emailVerified && <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900">Verify your email to subscribe.</p>}
      {plans.data?.plans.map((p) => {
        const isCur = cur?.planId === p.id;
        return (
          <div key={p.id} className={`${card} space-y-2 ${isCur ? 'border-brand-500' : ''}`}>
            <div className="flex items-baseline justify-between"><b className="text-lg">{p.name}</b><span className="font-semibold">{p.priceUgx === 0 ? 'Free' : `${ugx(p.priceUgx)} / ${p.interval}`}</span></div>
            <ul className="list-inside list-disc text-sm">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
            {p.priceUgx > 0 && <button className={`${btn} w-full`} disabled={!me?.emailVerified} onClick={() => setSel(p)}>
              {isCur ? 'Extend by one period' : cur && cur.tier !== 'free' ? 'Switch to this plan' : 'Subscribe'}</button>}
            {isCur && p.priceUgx === 0 && <p className="text-xs text-slate-500">Your current plan</p>}
          </div>
        );
      })}
      <p className="text-xs text-slate-500">Paying for the same plan again adds another period after the current one. Switching plans starts the new plan immediately and ends the old one (no refund for unused time).</p>
      {sub.data && sub.data.history.length > 0 && (<><h2 className="pt-2 font-medium">History</h2>
        {sub.data.history.map((h, i) => <p key={i} className="text-sm">{h.plan} · {h.status} · {when(h.from)} to {when(h.to)}</p>)}</>)}
      {sel && <PaymentSheet key={sel.id} title={`${sel.name} plan · 1 ${sel.interval}`} amountUgx={sel.priceUgx} endpoint="/subscriptions/subscribe" extraBody={{ planId: sel.id }}
        successText={() => `Your ${sel.name} plan is active.`} onClose={() => setSel(null)} />}
    </div>
  );
}
