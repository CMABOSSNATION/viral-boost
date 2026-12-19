import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';

interface Stats { kinds: Record<'invoice' | 'quotation' | 'certificate', { count: number; revoked: number }>; feesUgx: number; feesLast30Ugx: number; freeTrialIssued: number; adminIssued: number; checks: { total: number; last24h: number; altered: number }; stamps: { count: number; owners: number; feesUgx: number }; series: { day: string; count: number }[]; prices: Record<string, number>; trialTotal: number; templates: { id: string; label: string; group: string; enabled: boolean }[] }
interface Rec { id: string; kind: string; number: string; code: string; party: string; owner: string; currency: string; exp: number; total: number; standing: string; workflow: string; issuedAt: string; checks: number; feeUgx: number }
const err = (e: unknown) => (e instanceof ApiError ? e.message : 'Network error');
const setSetting = (key: string, value: unknown) => api('/admin/settings', { method: 'PATCH', body: { key, value } });

/** Admin > Documents: statistics, prices and free allowance, templates on or off, every record with revocation, and saved stamps. */
export default function AdminDocs() {
  const qc = useQueryClient(); const [view, setView] = useState<'stats' | 'records' | 'stamps'>('stats'); const [note, setNote] = useState('');
  const stats = useQuery({ queryKey: ['admin-docs-stats'], queryFn: () => api<Stats>('/admin/docs/stats') });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin-docs-stats'] }); qc.invalidateQueries({ queryKey: ['admin-docs-records'] }); qc.invalidateQueries({ queryKey: ['a-settings'] }); };
  const s = stats.data;
  return (
    <div className="space-y-3">
      <div className="flex gap-2">{(['stats', 'records', 'stamps'] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${view === v ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-slate-700'}`}>{v === 'stats' ? 'Pricing and statistics' : v}</button>)}</div>
      {note && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{note}</p>}
      {view === 'stats' && s && <>
        <div className="grid grid-cols-2 gap-3">
          {(['invoice', 'quotation', 'certificate'] as const).map((k) => <div key={k} className={card}><p className="text-xs capitalize text-slate-500">{k}s issued</p><p className="text-2xl font-bold">{s.kinds[k].count}</p><p className="text-xs text-slate-500">{s.kinds[k].revoked} revoked</p></div>)}
          <div className={card}><p className="text-xs text-slate-500">Document revenue</p><p className="text-2xl font-bold">{ugx(s.feesUgx)}</p><p className="text-xs text-slate-500">{ugx(s.feesLast30Ugx)} in 30 days</p></div>
          <div className={card}><p className="text-xs text-slate-500">Free trial / admin issued</p><p className="text-2xl font-bold">{s.freeTrialIssued} / {s.adminIssued}</p></div>
          <div className={card}><p className="text-xs text-slate-500">Public checks</p><p className="text-2xl font-bold">{s.checks.total}</p><p className="text-xs text-slate-500">{s.checks.last24h} in 24 hours{s.checks.altered ? ` · ${s.checks.altered} integrity failures` : ''}</p></div>
          <div className={card}><p className="text-xs text-slate-500">Saved stamps</p><p className="text-2xl font-bold">{s.stamps.count}</p><p className="text-xs text-slate-500">{s.stamps.owners} owners · {ugx(s.stamps.feesUgx)} from downloads</p></div>
        </div>
        {s.series.length > 0 && <div className={card}><p className="text-sm font-semibold">Documents per day (30 days)</p><div className="mt-2 flex h-20 items-end gap-1" role="img" aria-label="Bar chart of documents issued per day">{s.series.map((p) => <div key={p.day} title={`${p.day}: ${p.count}`} className="flex-1 rounded-t bg-brand-600" style={{ height: `${Math.max(6, (p.count / Math.max(...s.series.map((x) => x.count))) * 100)}%` }} />)}</div></div>}
        <Pricing s={s} onDone={(m) => { setNote(m); refresh(); }} />
        <Templates s={s} onDone={(m) => { setNote(m); refresh(); }} />
      </>}
      {view === 'records' && <Records onChange={refresh} />}
      {view === 'stamps' && <Stamps />}
    </div>
  );
}

function Pricing({ s, onDone }: { s: Stats; onDone: (m: string) => void }) {
  const [v, setV] = useState({ doc_free_trial: String(s.trialTotal), doc_price_invoice_ugx: String(s.prices.invoice), doc_price_quotation_ugx: String(s.prices.quotation), doc_price_certificate_ugx: String(s.prices.certificate), doc_price_stamp_ugx: String(s.prices.stamp) }); const [e, setE] = useState('');
  const save = useMutation({ mutationFn: async () => { for (const [k, x] of Object.entries(v)) { const n = Number(x); if (!Number.isInteger(n) || n < 0) throw new Error('Use whole numbers, 0 or more'); await setSetting(k, n); } }, onSuccess: () => { setE(''); onDone('Prices saved. They apply to the next document.'); }, onError: (x) => setE(err(x)) });
  const f = (k: keyof typeof v, label: string) => <label className="block text-sm"><span className="font-semibold">{label}</span><input className={`${input} mt-1`} inputMode="numeric" value={v[k]} onChange={(x) => setV({ ...v, [k]: x.target.value.replace(/\D/g, '') })} /></label>;
  return (
    <div className={`${card} space-y-3`}><h2 className="font-semibold">Prices and free allowance</h2>
      <p className="text-xs text-slate-500">Charged from the user’s wallet after the document has been made. 0 means free. The free allowance is given separately for invoices, quotations and certificates (1 means one free of each). Previewing is always free. Downloading a stamp is unlocked by paying the stamp price once per design. Admins are always free.</p>
      <div className="grid grid-cols-2 gap-3">{f('doc_free_trial', 'Free of EACH type per user')}{f('doc_price_invoice_ugx', 'Invoice (UGX)')}{f('doc_price_quotation_ugx', 'Quotation (UGX)')}{f('doc_price_certificate_ugx', 'Certificate (UGX each)')}{f('doc_price_stamp_ugx', 'Stamp download (UGX)')}</div>
      {e && <p role="alert" className="text-sm text-red-700">{e}</p>}<button className={btn} disabled={save.isPending} onClick={() => save.mutate()}>Save prices</button></div>
  );
}

function Templates({ s, onDone }: { s: Stats; onDone: (m: string) => void }) {
  const [off, setOff] = useState<string[]>(s.templates.filter((t) => !t.enabled).map((t) => t.id)); const [e, setE] = useState('');
  const save = useMutation({ mutationFn: () => setSetting('doc_disabled_templates', off), onSuccess: () => onDone('Templates saved.'), onError: (x) => setE(err(x)) });
  const groups: [string, string][] = [['stamp', 'Stamp templates'], ['certificate', 'Certificate designs'], ['document', 'Invoice and quotation layouts']];
  return (
    <div className={`${card} space-y-3`}><h2 className="font-semibold">Templates</h2><p className="text-xs text-slate-500">Switch a template off to hide it from new documents. Documents already made keep theirs.</p>
      {groups.map(([g, label]) => <fieldset key={g}><legend className="text-sm font-semibold">{label}</legend><div className="mt-1 grid grid-cols-2 gap-1">{s.templates.filter((t) => t.group === g).map((t) => <label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!off.includes(t.id)} onChange={(x) => setOff(x.target.checked ? off.filter((i) => i !== t.id) : [...off, t.id])} />{t.label}</label>)}</div></fieldset>)}
      {e && <p role="alert" className="text-sm text-red-700">{e}</p>}<button className={btn} disabled={save.isPending} onClick={() => save.mutate()}>Save templates</button></div>
  );
}

function Records({ onChange }: { onChange: () => void }) {
  const qc = useQueryClient(); const [kind, setKind] = useState(''); const [status, setStatus] = useState(''); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [e, setE] = useState(''); const [open, setOpen] = useState('');
  const list = useQuery({ queryKey: ['admin-docs-records', kind, status, q, page], queryFn: () => api<{ items: Rec[]; hasMore: boolean }>(`/admin/docs/records?${new URLSearchParams({ ...(kind && { kind }), ...(status && { status }), ...(q && { q }), page: String(page) })}`) });
  const checks = useQuery({ queryKey: ['admin-docs-checks', open], enabled: !!open, queryFn: () => api<{ recent: { result: string; integrity: string; at: string }[] }>(`/admin/docs/records/${open}/checks`) });
  const revoke = async (r: Rec) => { const reason = window.prompt(`Revoke ${r.number} (${r.owner})? It will show as Revoked to anyone who checks it. This cannot be undone. Reason:`); if (!reason || reason.trim().length < 3) return; try { await api(`/admin/docs/records/${r.id}/revoke`, { body: { reason } }); qc.invalidateQueries({ queryKey: ['admin-docs-records'] }); onChange(); setE(''); } catch (x) { setE(err(x)); } };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2"><select aria-label="Type" className={`${input} max-w-[9rem]`} value={kind} onChange={(x) => { setKind(x.target.value); setPage(1); }}><option value="">All types</option><option value="invoice">Invoices</option><option value="quotation">Quotations</option><option value="certificate">Certificates</option></select>
        <select aria-label="Status" className={`${input} max-w-[9rem]`} value={status} onChange={(x) => { setStatus(x.target.value); setPage(1); }}><option value="">Any status</option><option value="valid">In force</option><option value="revoked">Revoked</option></select>
        <input aria-label="Search" className={`${input} max-w-xs`} placeholder="Number, name, code or user" value={q} onChange={(x) => { setQ(x.target.value); setPage(1); }} /></div>
      {e && <p role="alert" className="text-sm text-red-700">{e}</p>}
      {list.data?.items.map((r) => <div key={r.id} className={`${card} space-y-1`}>
        <p className="text-sm font-semibold">{r.number} · {r.party} <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${r.standing === 'valid' ? 'bg-emerald-100 text-emerald-800' : r.standing === 'expired' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'}`}>{r.standing}</span></p>
        <p className="text-xs text-slate-500">{r.kind} · by {r.owner} · {when(r.issuedAt)} · code {r.code} · {r.checks} checks{r.kind !== 'certificate' ? ` · ${r.currency} ${(r.total / 10 ** r.exp).toLocaleString('en-US')}` : ''}{r.feeUgx ? ` · fee ${ugx(r.feeUgx)}` : ''}</p>
        <div className="flex gap-2"><button className={btn2} onClick={() => setOpen(open === r.id ? '' : r.id)}>{open === r.id ? 'Hide checks' : 'Checks'}</button>{r.standing !== 'revoked' && <button className="rounded-xl border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-700" onClick={() => revoke(r)}>Revoke</button>}</div>
        {open === r.id && <ul className="text-xs text-slate-600 dark:text-slate-300">{checks.data?.recent.map((c, i) => <li key={i}>{when(c.at)} · {c.result}{c.integrity === 'altered' ? ' · INTEGRITY FAILED' : ''}</li>)}{checks.data && !checks.data.recent.length && <li>Never checked.</li>}</ul>}
      </div>)}
      {list.data && !list.data.items.length && <p className="text-sm text-slate-500">No records.</p>}
      <div className="flex gap-2"><button className={btn2} disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button><button className={btn2} disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>Older</button></div>
    </div>
  );
}

function Stamps() {
  const qc = useQueryClient(); const [page, setPage] = useState(1); const [e, setE] = useState('');
  const list = useQuery({ queryKey: ['admin-docs-stamps', page], queryFn: () => api<{ items: { id: string; name: string; owner: string; shape: string; business: string; createdAt: string }[]; hasMore: boolean }>(`/admin/docs/stamps?page=${page}`) });
  const del = async (id: string, name: string) => { if (!window.confirm(`Delete the stamp “${name}”? Documents already made keep their stamp.`)) return; try { await api(`/admin/docs/stamps/${id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['admin-docs-stamps'] }); setE(''); } catch (x) { setE(err(x)); } };
  return (
    <div className="space-y-3">{e && <p role="alert" className="text-sm text-red-700">{e}</p>}
      {list.data?.items.map((s) => <div key={s.id} className={`${card} flex items-center justify-between gap-3`}><p className="min-w-0 text-sm"><b className="block truncate">{s.business || s.name}</b><span className="text-xs text-slate-500">{s.name} · {s.shape} · by {s.owner} · {when(s.createdAt)}</span></p><button className="shrink-0 text-sm text-red-700 underline" onClick={() => del(s.id, s.name)}>Delete</button></div>)}
      {list.data && !list.data.items.length && <p className="text-sm text-slate-500">No saved stamps.</p>}
      <div className="flex gap-2"><button className={btn2} disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button><button className={btn2} disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>Older</button></div></div>
  );
}
