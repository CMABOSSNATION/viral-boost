import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';
import { Badge, Field, PageTitle, Section } from '../components/Ui';

interface Earnings {
  balance: number; minWithdrawal: number; commissionPercent: number;
  history: { id: string; amount_ugx: number; type: string; description: string | null; created_at: string }[];
  withdrawals: { id: string; amount_ugx: number; phone: string; network: string; status: string; note: string | null; created_at: string }[];
}
const TYPE: Record<string, string> = { reward: 'Earned', spend: 'Spent', purchase: 'Money added', refund: 'Refund', bonus: 'Bonus', admin_adjustment: 'Adjustment', reversal: 'Reversal', expiry: 'Expired' };

export default function EarningsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['earnings'], queryFn: () => api<Earnings>('/money/earnings') });
  const [amount, setAmount] = useState<number | ''>(''); const [phone, setPhone] = useState(''); const [network, setNetwork] = useState<'MTN' | 'AIRTEL'>('MTN');
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const d = q.data;
  const withdraw = async () => {
    setErr(''); setOk(''); setBusy(true);
    try { await api('/money/withdrawals', { method: 'POST', body: { amount: Number(amount), phone, network } }); setOk('Withdrawal requested. You will be notified when it is paid.'); setAmount(''); qc.invalidateQueries({ queryKey: ['earnings'] }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  const tab = (n: 'MTN' | 'AIRTEL', label: string) => <button type="button" onClick={() => setNetwork(n)} aria-pressed={network === n} className={`rounded-xl border px-3 py-3 text-sm font-semibold ${network === n ? 'border-brand-600 bg-brand-500/10 text-brand-700 dark:text-brand-400' : 'border-slate-300 dark:border-white/15'}`}>{label}</button>;
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Withdraw" sub="Your wallet balance, in Uganda shillings" action={<Link to="/orders" className={`${btn2} !px-4 !py-2.5`}>Orders</Link>} />
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0f5132] via-[#14804a] to-[#1fa463] p-5 text-white shadow-lift">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full border-[16px] border-white/10" />
        <p className="relative text-sm font-medium text-white/80">Wallet balance</p>
        <p className="relative mt-1.5 font-display text-[2.4rem] font-extrabold leading-none tabular-nums">{d ? ugx(d.balance) : '—'}</p>
        {d && <p className="relative mt-2 text-sm text-white/80">Minimum withdrawal {ugx(d.minWithdrawal)}</p>}
      </section>

      <Section title="Withdraw to mobile money" desc="Requests are checked and paid by our team, usually within a day.">
        <div className="grid grid-cols-2 gap-3">{tab('MTN', 'MTN MoMo')}{tab('AIRTEL', 'Airtel Money')}</div>
        <Field label="Amount (UGX)"><input type="number" inputMode="numeric" className={input} min={d?.minWithdrawal} value={amount} onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))} /></Field>
        <Field label="Mobile money number"><input type="tel" inputMode="tel" className={input} placeholder="07XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
        {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" role="status">{ok}</p>}
        <button className={`${btn} w-full !py-3.5`} disabled={busy || !amount || phone.trim().length < 9 || !d || Number(amount) > d.balance} onClick={withdraw}>{busy ? 'Requesting…' : 'Request withdrawal'}</button>
      </Section>

      {d && d.withdrawals.length > 0 && (
        <section className={card}>
          <h2 className="font-display text-base font-bold">Your withdrawals</h2>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">{d.withdrawals.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0"><b className="tabular-nums">{ugx(w.amount_ugx)}</b><span className="block truncate text-xs text-slate-500">{w.network} · {w.phone} · {when(w.created_at)}{w.note ? ` · ${w.note}` : ''}</span></span>
              <Badge status={w.status === 'paid' ? 'successful' : w.status === 'rejected' ? 'rejected' : 'pending'}>{w.status === 'pending' ? 'Waiting for approval' : w.status}</Badge>
            </li>))}</ul>
        </section>
      )}

      <section className={card}>
        <h2 className="font-display text-base font-bold">Wallet history</h2>
        {d && d.history.length === 0 && <p className="py-3 text-sm text-slate-500">No activity yet. Money you earn from tasks, sales and gifts shows here.</p>}
        <ul className="mt-1 divide-y divide-slate-100 dark:divide-white/10">{d?.history.map((h) => (
          <li key={h.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0">{TYPE[h.type] ?? h.type}<span className="block truncate text-xs text-slate-500">{h.description} · {when(h.created_at)}</span></span>
            <b className={`shrink-0 tabular-nums ${h.amount_ugx > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{h.amount_ugx > 0 ? '+' : ''}{h.amount_ugx.toLocaleString('en-US')}</b>
          </li>))}</ul>
      </section>
    </div>
  );
}
