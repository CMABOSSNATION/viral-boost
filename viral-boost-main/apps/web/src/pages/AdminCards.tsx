import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';

interface Stats { byStatus: Record<string, number>; collectedUsd: number; creditedUgx: number; collectedUsd30: number; needsReview: number; enabled: boolean; switchedOn: boolean; rate: number }
interface Row { id: string; usd: number; creditUgx: number; status: string; credited: boolean; owner: string; reference: string; needsReview: boolean; reviewNote: string | null; reversedUgx: number; providerReply: string | null; failureReason: string | null; providerStatus: string | null; checks: number; createdAt: string }
const err = (e: unknown) => (e instanceof ApiError ? e.message : 'Network error');
const put = (key: string, value: unknown) => api('/admin/settings', { method: 'PATCH', body: { key, value } });

/** Admin > Cards: switch, checkout path, USD packages, the UGX credit per dollar, limits, and every card payment. */
export default function AdminCards() {
  const qc = useQueryClient(); const stats = useQuery({ queryKey: ['admin-card-stats'], queryFn: () => api<Stats>('/admin/cards/stats') });
  const settings = useQuery({ queryKey: ['a-settings'], queryFn: () => api<{ settings: { key: string; value: unknown }[] }>('/admin/settings') });
  const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [note, setNote] = useState(''); const [e, setE] = useState('');
  const list = useQuery({ queryKey: ['admin-card-list', status, page], queryFn: () => api<{ items: Row[]; hasMore: boolean }>(`/admin/cards/payments?${new URLSearchParams({ ...(status && { status }), page: String(page) })}`) });
  const get = (k: string, d: unknown) => settings.data?.settings.find((s) => s.key === k)?.value ?? d;
  const s = stats.data;
  const check = async (id: string) => { try { await api(`/admin/cards/payments/${id}/check`, { method: 'POST', body: {} }); qc.invalidateQueries({ queryKey: ['admin-card-list'] }); qc.invalidateQueries({ queryKey: ['admin-card-stats'] }); setE(''); } catch (x) { setE(err(x)); } };
  const reverse = async (r: Row) => {
    const note = window.prompt(`Bank dispute or refund for ${r.owner}'s $${r.usd.toFixed(2)} payment? This takes ${ugx(r.creditUgx - r.reversedUgx)} back out of their wallet as far as it is still there. Reason:`); if (!note || note.trim().length < 3) return;
    try { const out = await api<{ reversedUgx: number; shortfallUgx: number }>(`/admin/cards/payments/${r.id}/reverse`, { method: 'POST', body: { note } }); setNote(`Took back ${ugx(out.reversedUgx)}.${out.shortfallUgx > 0 ? ` ${ugx(out.shortfallUgx)} was already spent or withdrawn: consider suspending the account.` : ''}`); setE(''); qc.invalidateQueries({ queryKey: ['admin-card-list'] }); } catch (x) { setE(err(x)); }
  };
  return (
    <div className="space-y-3">
      {s && <div className="grid grid-cols-2 gap-3">
        <div className={card}><p className="text-xs text-slate-500">Cards are</p><p className={`text-2xl font-bold ${s.enabled ? 'text-emerald-600' : 'text-slate-500'}`}>{s.enabled ? 'ON' : 'OFF'}</p>{!s.enabled && <p className="text-xs text-slate-500">Tick “Accept Visa / Mastercard” below and save.</p>}</div>
        <div className={card}><p className="text-xs text-slate-500">Collected by card</p><p className="text-2xl font-bold">${s.collectedUsd.toFixed(2)}</p><p className="text-xs text-slate-500">${s.collectedUsd30.toFixed(2)} in 30 days · {ugx(s.creditedUgx)} credited</p></div>
        <div className={card}><p className="text-xs text-slate-500">Payments</p><p className="text-sm">{Object.entries(s.byStatus).map(([k, v]) => `${v} ${k}`).join(' · ') || 'None yet'}</p></div>
        <div className={card}><p className="text-xs text-slate-500">Needs review</p><p className={`text-2xl font-bold ${s.needsReview ? 'text-red-600' : ''}`}>{s.needsReview}</p><p className="text-xs text-slate-500">Amount did not match: not credited</p></div>
      </div>}
      {settings.data && <CardSettings get={get} onDone={(m) => { setNote(m); qc.invalidateQueries({ queryKey: ['a-settings'] }); qc.invalidateQueries({ queryKey: ['admin-card-stats'] }); }} />}
      {note && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{note}</p>}
      <div className="flex gap-2"><select aria-label="Status" className={`${input} max-w-[10rem]`} value={status} onChange={(x) => { setStatus(x.target.value); setPage(1); }}><option value="">All payments</option><option value="pending">Pending</option><option value="successful">Successful</option><option value="failed">Failed</option><option value="expired">Expired</option><option value="review">Needs review</option></select></div>
      {e && <p role="alert" className="text-sm text-red-700">{e}</p>}
      {list.data?.items.map((r) => <div key={r.id} className={`${card} space-y-1`}>
        <p className="text-sm font-semibold">${r.usd.toFixed(2)} → {ugx(r.creditUgx)} <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${r.status === 'successful' ? 'bg-emerald-100 text-emerald-800' : r.status === 'pending' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'}`}>{r.status}{r.credited ? ' · credited' : ''}</span></p>
        <p className="text-xs text-slate-500">by {r.owner} · {when(r.createdAt)} · ref {r.reference} · provider says “{r.providerStatus ?? 'nothing yet'}” · {r.checks} checks</p>
        {(r.status === 'failed' || r.providerReply) && r.providerReply && <p className="break-all rounded-lg bg-slate-50 p-2 text-xs dark:bg-white/5"><b>LivePay replied:</b> {r.providerReply}</p>}
        {r.needsReview && <p className="text-xs font-semibold text-red-700">Review: {r.reviewNote}</p>}
        {r.reversedUgx > 0 && <p className="text-xs text-red-700">Taken back: {ugx(r.reversedUgx)}</p>}
        {!r.credited && r.status !== 'failed' && <button className={btn2} onClick={() => check(r.id)}>Ask LivePay again</button>}
        {r.credited && r.reversedUgx < r.creditUgx && <button className="rounded-xl border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-700" onClick={() => reverse(r)}>Reverse (bank dispute or refund)</button>}
      </div>)}
      {list.data && !list.data.items.length && <p className="text-sm text-slate-500">No card payments yet.</p>}
      <div className="flex gap-2"><button className={btn2} disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button><button className={btn2} disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>Older</button></div>
    </div>
  );
}

function CardSettings({ get, onDone }: { get: (k: string, d: unknown) => unknown; onDone: (m: string) => void }) {
  const pk = (get('card_packages_usd', []) as { usd: number; bonusPercent: number }[]).map((p) => `${p.usd}:${p.bonusPercent}`).join(', ');
  const [v, setV] = useState({ on: get('card_enabled', false) === true, path: String(get('card_checkout_path', '')), rate: String(get('card_credit_ugx_per_usd', 2400)), packages: pk, first: String(get('card_first_max_usd', 50)), daily: String(get('card_daily_max_usd', 200)), lock: get('card_lock_withdrawals', true) !== false }); const [e, setE] = useState('');
  const save = useMutation({ mutationFn: async () => {
    const packages = v.packages.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [a, b] = x.split(':'); return { usd: Number(a), bonusPercent: Number(b ?? 0) }; });
    if (!packages.length || packages.some((p) => !Number.isInteger(p.usd) || p.usd < 1 || !Number.isInteger(p.bonusPercent) || p.bonusPercent < 0)) throw new Error('Packages look like: 5:0, 10:0, 50:5 (dollars:bonus percent)');
    for (const [k, x] of [['card_checkout_path', v.path.trim()], ['card_credit_ugx_per_usd', Number(v.rate)], ['card_packages_usd', packages], ['card_first_max_usd', Number(v.first)], ['card_daily_max_usd', Number(v.daily)], ['card_lock_withdrawals', v.lock], ['card_enabled', v.on]] as const) await put(k, x);
  }, onSuccess: () => { setE(''); onDone('Card settings saved.'); }, onError: (x) => setE(err(x)) });
  const f = (label: string, k: 'path' | 'rate' | 'packages' | 'first' | 'daily', hint?: string) => <label className="block text-sm"><span className="font-semibold">{label}</span><input className={`${input} mt-1`} value={v[k]} onChange={(x) => setV({ ...v, [k]: x.target.value })} />{hint && <span className="text-xs text-slate-500">{hint}</span>}</label>;
  return (
    <div className={`${card} space-y-3`}><h2 className="font-semibold">Card settings</h2>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={v.on} onChange={(x) => setV({ ...v, on: x.target.checked })} /> Accept Visa / Mastercard</label>
      {f('Advanced: card path (leave empty)', 'path', 'Cards use the LivePay card endpoint (/card-collection) with the same key as mobile money. Only fill this if LivePay tells you to use a different path.')}
      {f('UGX credited per $1', 'rate', 'Lower than the market rate means international customers pay more per feature, and the 10% + $0.40 card fee is covered.')}
      {f('Packages (dollars:bonus%)', 'packages', 'Example: 5:0, 10:0, 25:0, 50:5, 100:5')}
      <div className="grid grid-cols-2 gap-3">{f('First payment max ($)', 'first')}{f('Per day max ($)', 'daily')}</div>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={v.lock} onChange={(x) => setV({ ...v, lock: x.target.checked })} /> Money added by card cannot be withdrawn</label>
      {e && <p role="alert" className="text-sm text-red-700">{e}</p>}<button className={btn} disabled={save.isPending} onClick={() => save.mutate()}>Save card settings</button></div>
  );
}
