import { useState } from 'react';
import AdminMusic, { AdminArtists } from './AdminMusic';
import AdminMarket from './AdminMarket';
import AdminCasting from './AdminCasting';
import AdminGigs from './AdminGigs';
import AdminDocs from './AdminDocs';
import AdminCards from './AdminCards';
import { AdminOrders, AdminWithdrawals } from './AdminMoney';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useMe } from '../lib/auth';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';
import { COLORS, TrendChart } from '../components/Charts';

const TABS = ['Overview', 'Inbox', 'Users', 'Flags', 'Campaigns', 'Reports', 'Referrals', 'Surveys', 'Add-money', 'Rewards', 'Plans', 'Settings', 'Payments', 'Wallets', 'Artists', 'Music', 'Casting', 'Gigs', 'Documents', 'Cards', 'Market', 'Orders', 'Withdrawals'] as const;
type Tab = (typeof TABS)[number];
const msg = (e: unknown) => (e instanceof ApiError ? e.message : 'Network error');

export default function Admin() {
  const me = useMe().data; const [tab, setTab] = useState<Tab>('Overview');
  if (me && me.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return (
    <div className="space-y-4 px-4">
      <h1 className="text-xl font-semibold">Admin</h1>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`shrink-0 rounded-full px-4 py-2 text-sm ${tab === t ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-slate-700'}`}>{t}</button>)}
      </div>
      {tab === 'Overview' && <Overview />}{tab === 'Inbox' && <InboxAdmin />}{tab === 'Surveys' && <SurveysAdmin />}{tab === 'Users' && <UsersAdmin />}{tab === 'Flags' && <FlagsAdmin />}{tab === 'Plans' && <PlansAdmin />}{tab === 'Campaigns' && <CampaignsAdmin />}{tab === 'Reports' && <ReportsAdmin />}{tab === 'Referrals' && <ReferralsAdmin />}{tab === 'Add-money' && <Packages />}{tab === 'Rewards' && <Rewards />}
      {tab === 'Settings' && <Settings />}{tab === 'Payments' && <Payments />}{tab === 'Wallets' && <Coins />}{tab === 'Artists' && <AdminArtists />}{tab === 'Music' && <AdminMusic />}{tab === 'Casting' && <AdminCasting />}{tab === 'Gigs' && <AdminGigs />}{tab === 'Documents' && <AdminDocs />}{tab === 'Cards' && <AdminCards />}{tab === 'Market' && <AdminMarket />}{tab === 'Orders' && <AdminOrders />}{tab === 'Withdrawals' && <AdminWithdrawals />}
    </div>
  );
}

function Overview() {
  const o = useQuery({ queryKey: ['a-overview'], queryFn: () => api<any>('/admin/overview') });
  const an = useQuery({ queryKey: ['a-analytics'], queryFn: () => api<{ series: any[]; countries: { country: string; users: number }[] }>('/admin/analytics') });
  const a = useQuery({ queryKey: ['a-audit'], queryFn: () => api<{ logs: any[] }>('/admin/audit') });
  const d = o.data; const Stat = ({ k, v }: { k: string; v: string | number }) => <div className={card}><p className="text-xs text-slate-500">{k}</p><p className="text-xl font-bold">{v}</p></div>;
  return (
    <div className="space-y-3">
      {d && <div className="grid grid-cols-2 gap-2">
        <Stat k="Users" v={d.users.total} /><Stat k="Verified" v={d.users.verified} /><Stat k="New (7d)" v={d.users.new7d} /><Stat k="Suspended" v={d.users.suspended} />
        <Stat k="Revenue (all)" v={ugx(d.payments.revenueUgx)} /><Stat k="Revenue (month)" v={ugx(d.payments.monthRevenueUgx)} />
        <Stat k="Pending payments" v={d.payments.pending} /><Stat k="Needs review" v={d.payments.needsReview} /><Stat k="Open fraud flags" v={d.openFraudFlags} />
      </div>}
      {an.data && (<>
        <section className={card}><h2 className="mb-2 text-sm font-medium">New users and verified completions (30 days)</h2>
          <TrendChart data={an.data.series} series={[{ key: 'newUsers', label: 'New users', color: COLORS.brand }, { key: 'completions', label: 'Completions', color: COLORS.green }]} /></section>
        <section className={card}><h2 className="mb-2 text-sm font-medium">Revenue per day, UGX (30 days)</h2>
          <TrendChart data={an.data.series} series={[{ key: 'revenueUgx', label: 'Revenue (UGX)', color: COLORS.amber }]} height={150} /></section>
      </>)}
      <div className={`${card} space-y-1`}><p className="text-sm font-medium">Export (CSV, last 90 days, logged in the audit trail)</p>
        <div className="flex flex-wrap gap-2">{['payments', 'ledger', 'users'].map((w) => <a key={w} className={`${btn2} py-2 text-sm`} href={`/api/admin/export/${w}.csv`} download>{w}</a>)}</div></div>
      <h2 className="font-medium">Audit log</h2>
      {a.data?.logs.map((l) => <p key={l.id} className="text-xs"><b>{l.action}</b> {l.target_type}:{String(l.target_id).slice(0, 12)} by {l.actor ?? 'system'} · {when(l.created_at)}</p>)}
    </div>
  );
}

function useSaver(invalidate: string[]) {
  const qc = useQueryClient(); const [note, setNote] = useState('');
  const save = async (fn: () => Promise<unknown>) => { try { await fn(); setNote('Saved'); qc.invalidateQueries({ queryKey: invalidate }); } catch (e) { setNote(msg(e)); } };
  return { note, save };
}

function Packages() {
  const q = useQuery({ queryKey: ['a-packages'], queryFn: () => api<{ packages: any[] }>('/admin/packages') });
  return (
    <div className="space-y-3">
      {q.data?.packages.map((p) => <PkgEditor key={p.id + JSON.stringify(p)} p={p} />)}
      <h2 className="font-medium">New package</h2>
      <PkgEditor p={{ id: '', name: '', coins: 0, bonusCoins: 0, priceUgx: 0, discountPercent: 0, badge: '', isActive: true, sortOrder: 0 }} />
    </div>
  );
}
function PkgEditor({ p }: { p: any }) {
  const [f, setF] = useState(p); const { note, save } = useSaver(['a-packages', 'packages']);
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  const num = (k: string, label: string) => <label className="text-xs">{label}<input type="number" className={input} value={f[k]} onChange={(e) => set(k, Number(e.target.value))} /></label>;
  const body = { name: f.name, coins: f.coins, bonusCoins: f.bonusCoins, priceUgx: f.priceUgx, discountPercent: f.discountPercent, badge: f.badge, isActive: f.isActive, sortOrder: f.sortOrder };
  return (
    <div className={`${card} space-y-2`}>
      <input aria-label="Name" className={input} placeholder="Name" value={f.name} onChange={(e) => set('name', e.target.value)} />
      <div className="grid grid-cols-2 gap-2">{num('coins', 'Wallet credit (UGX)')}{num('bonusCoins', 'Bonus (UGX)')}{num('priceUgx', 'Price (UGX)')}{num('discountPercent', 'Discount %')}{num('sortOrder', 'Order')}
        <label className="text-xs">Badge<input className={input} value={f.badge} onChange={(e) => set('badge', e.target.value)} /></label></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} /> Available for sale</label>
      <button className={btn} onClick={() => save(() => p.id ? api(`/admin/packages/${p.id}`, { method: 'PATCH', body }) : api('/admin/packages', { body }))}>{p.id ? 'Save' : 'Create'}</button>
      {note && <span className="ml-2 text-sm">{note}</span>}
    </div>
  );
}

function Rewards() {
  const q = useQuery({ queryKey: ['a-rewards'], queryFn: () => api<{ rewards: any[] }>('/admin/rewards') });
  return <div className="space-y-3">{q.data?.rewards.map((r) => <RewardRow key={r.key + r.coins + r.dailyCap + r.isActive} r={r} />)}</div>;
}
function RewardRow({ r }: { r: any }) {
  const [coins, setCoins] = useState(r.coins); const [cap, setCap] = useState(r.dailyCap ?? ''); const [on, setOn] = useState(r.isActive);
  const { note, save } = useSaver(['a-rewards', 'rewards']);
  return (
    <div className={`${card} space-y-2`}>
      <p className="font-medium">{r.label} <span className="text-xs text-slate-500">({r.key})</span></p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs">Amount (UGX)<input type="number" className={input} value={coins} onChange={(e) => setCoins(Number(e.target.value))} /></label>
        <label className="text-xs">Daily cap per user (blank = none)<input type="number" className={input} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Active</label>
      <button className={btn} onClick={() => save(() => api(`/admin/rewards/${r.key}`, { method: 'PATCH', body: { coins, isActive: on, dailyCap: cap === '' ? null : Number(cap) } }))}>Save</button>
      {note && <span className="ml-2 text-sm">{note}</span>}
    </div>
  );
}

function Settings() {
  const q = useQuery({ queryKey: ['a-settings'], queryFn: () => api<{ settings: { key: string; value: unknown }[] }>('/admin/settings') });
  return <div className="space-y-3">{q.data?.settings.map((s) => <SettingRow key={s.key + JSON.stringify(s.value)} s={s} />)}
    <p className="text-xs text-slate-500">coin_expiry_days is stored but not enforced yet.</p></div>;
}
function SettingRow({ s }: { s: { key: string; value: unknown } }) {
  const [v, setV] = useState(JSON.stringify(s.value)); const { note, save } = useSaver(['a-settings']);
  return (
    <div className={card}><p className="mb-1 text-sm font-medium">{s.key}</p>
      {s.key === 'social_enabled_platforms' && <p className="mb-1 text-xs text-slate-500">JSON list, e.g. ["youtube","x"]. A platform also needs its credentials set as Worker secrets.</p>}
      <input aria-label={s.key} className={input} value={v} onChange={(e) => setV(e.target.value)} />
      <button className={`${btn} mt-2`} onClick={() => save(async () => api('/admin/settings', { method: 'PATCH', body: { key: s.key, value: JSON.parse(v) } }))}>Save</button>
      {note && <span className="ml-2 text-sm">{note}</span>}</div>
  );
}

function Payments() {
  const [status, setStatus] = useState(''); const [qs, setQs] = useState(''); const [review, setReview] = useState(false);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['a-pay', status, qs, review], queryFn: () => api<{ payments: any[] }>(`/admin/payments?limit=50${status ? `&status=${status}` : ''}${qs ? `&q=${encodeURIComponent(qs)}` : ''}${review ? '&needsReview=1' : ''}`) });
  const rec = useMutation({ mutationFn: (id: string) => api(`/admin/payments/${id}/reconcile`, { body: {} }), onSuccess: () => qc.invalidateQueries({ queryKey: ['a-pay'] }) });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="Filter by status" className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>{['pending', 'successful', 'failed', 'expired', 'cancelled', 'refunded'].map((s) => <option key={s}>{s}</option>)}</select>
        <input aria-label="Reference / phone / user" className={input} placeholder="Reference / phone / user" value={qs} onChange={(e) => setQs(e.target.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} /> Needs review only</label>
      {q.data?.payments.map((p) => (
        <div key={p.id} className={card}>
          <div className="flex justify-between text-sm"><b>{p.reference}</b><span>{p.status}{p.needs_review ? ' ⚠' : ''}</span></div>
          <p className="text-sm">{ugx(p.amount_ugx)} → UGX {p.coins} · {p.phone} · {p.provider_network ?? p.network}</p>
          <p className="text-xs text-slate-500">{when(p.created_at)} · checks {p.check_count}{p.credited_at ? ' · credited' : ''}</p>
          {p.review_note && <p className="text-xs text-red-700 dark:text-red-400">{p.review_note}</p>}
          {p.failure_reason && <p className="text-xs text-slate-500">{p.failure_reason}</p>}
          {['pending', 'expired', 'successful'].includes(p.status) && !p.credited_at && <button className={`${btn2} mt-2 py-2 text-sm`} disabled={rec.isPending} onClick={() => rec.mutate(p.id)}>Verify with LivePay & reconcile</button>}
        </div>
      ))}
    </div>
  );
}

function Coins() {
  const [user, setUser] = useState(''); const [amount, setAmount] = useState(0); const [reason, setReason] = useState(''); const [note, setNote] = useState('');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['a-tx', user], enabled: false, queryFn: () => api<any>(`/admin/coins/transactions?user=${encodeURIComponent(user)}`) });
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); setNote('Done'); q.refetch(); qc.invalidateQueries({ queryKey: ['a-audit'] }); } catch (e) { setNote(msg(e)); } };
  const adjust = () => reason.trim().length >= 5 && amount !== 0 && window.confirm(`${amount > 0 ? 'Add' : 'Remove'} UGX ${Math.abs(amount)} ${amount > 0 ? 'to' : 'from'} ${user}?`)
    ? run(() => api('/admin/coins/adjust', { body: { user, amount, reason, confirm: true } })) : setNote('Need amount and a reason (5+ chars)');
  const reverse = (id: string) => reason.trim().length >= 5 && window.confirm('Reverse this transaction with a compensating entry?')
    ? run(() => api('/admin/coins/reverse', { body: { transactionId: id, reason, confirm: true } })) : setNote('Write a reason (5+ chars) first');
  return (
    <div className="space-y-3">
      <div className="flex gap-2"><input aria-label="Username, email or user id" className={input} placeholder="Username, email or user id" value={user} onChange={(e) => setUser(e.target.value)} /><button className={btn} onClick={() => q.refetch()}>Find</button></div>
      <input aria-label="Reason (required, goes in audit log)" className={input} placeholder="Reason (required, goes in audit log)" value={reason} onChange={(e) => setReason(e.target.value)} />
      {note && <p className="text-sm">{note}</p>}
      {q.data && (<>
        <p className="font-medium">{q.data.user.username} · balance UGX {q.data.balance}</p>
        <div className="flex gap-2"><input type="number" aria-label="Money to add or remove (UGX)" className={input} value={amount} onChange={(e) => setAmount(Number(e.target.value))} placeholder="+/- UGX" /><button className={btn} onClick={adjust}>Adjust</button></div>
        {q.data.transactions.map((t: any) => (
          <div key={t.id} className={`${card} flex items-center justify-between`}>
            <span className="text-sm"><b>{t.amount > 0 ? '+' : ''}{t.amount}</b> {t.type}<br /><span className="text-xs text-slate-500">{t.description} · {when(t.createdAt)}</span></span>
            {t.type !== 'reversal' && <button className={`${btn2} py-2 text-sm`} onClick={() => reverse(t.id)}>Reverse</button>}
          </div>
        ))}
      </>)}
    </div>
  );
}

function CampaignsAdmin() {
  const [status, setStatus] = useState('pending_approval'); const [note, setNote] = useState(''); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['a-camps', status], queryFn: () => api<{ campaigns: any[] }>(`/admin/campaigns${status ? `?status=${status}` : ''}`) });
  const run = async (id: string, what: string, needReason = false) => {
    let body: object = {};
    if (needReason) { const reason = window.prompt('Reason (shown to the advertiser)'); if (!reason || reason.trim().length < 5) return setNote('A reason of 5+ characters is required'); body = { reason }; }
    try { await api(`/admin/campaigns/${id}/${what}`, { body }); setNote('Done'); qc.invalidateQueries({ queryKey: ['a-camps'] }); } catch (e) { setNote(msg(e)); }
  };
  return (
    <div className="space-y-3">
      <select aria-label="Filter by status" className={input} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{['pending_approval', 'active', 'paused', 'completed', 'rejected', 'cancelled', 'draft'].map((s) => <option key={s}>{s}</option>)}</select>
      {note && <p className="text-sm">{note}</p>}
      {q.data?.campaigns.map((c) => (
        <div key={c.id} className={`${card} space-y-1`}>
          <div className="flex justify-between"><b>{c.title}</b><span className="text-xs">{c.status}{c.admin_hold ? ' (hold)' : ''}</span></div>
          <p className="text-sm">{c.description}</p>
          <p className="break-all text-xs">Link: <a className="underline" href={c.destination_url} target="_blank" rel="noopener noreferrer nofollow">{c.destination_url}</a></p>
          <p className="text-xs text-slate-500">by {c.owner} · {c.platform} · budget UGX {c.budget_total} · reward UGX {c.reward_per_completion} · {c.open_reports} open reports · {when(c.created_at)}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {c.status === 'pending_approval' && <><button className={`${btn} py-2 text-sm`} onClick={() => run(c.id, 'approve')}>Approve</button><button className={`${btn2} py-2 text-sm`} onClick={() => run(c.id, 'reject', true)}>Reject</button></>}
            {c.status === 'active' && <button className={`${btn2} py-2 text-sm`} onClick={() => run(c.id, 'hold')}>Pause (hold)</button>}
            {c.status === 'paused' && <button className={`${btn2} py-2 text-sm`} onClick={() => run(c.id, 'release')}>Release hold</button>}
            {['pending_approval', 'active', 'paused'].includes(c.status) && <button className={`${btn2} py-2 text-sm`} onClick={() => window.confirm('Cancel and refund unused budget?') && run(c.id, 'cancel', true)}>Cancel</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

function ReportsAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['a-reports'], queryFn: () => api<{ reports: any[] }>('/admin/reports') });
  const dismiss = async (id: string) => { await api(`/admin/reports/${id}/dismiss`, { body: {} }); qc.invalidateQueries({ queryKey: ['a-reports'] }); };
  return <div className="space-y-3">{q.data?.reports.map((r) => (
    <div key={r.id} className={card}><b>{r.title}</b><p className="text-sm">{r.reason}</p><p className="text-xs text-slate-500">by {r.reporter} · {when(r.created_at)}</p>
      <button className={`${btn2} mt-2 py-2 text-sm`} onClick={() => dismiss(r.id)}>Dismiss</button></div>))}
    {q.data?.reports.length === 0 && <p className="text-sm text-slate-500">No open reports.</p>}</div>;
}

function ReferralsAdmin() {
  const qc = useQueryClient(); const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['a-refs'], queryFn: () => api<{ referrals: any[] }>('/admin/referrals') });
  const decide = async (id: string, approve: boolean) => { try { await api(`/admin/referrals/${id}/decide`, { body: { approve } }); setNote('Done'); qc.invalidateQueries({ queryKey: ['a-refs'] }); } catch (e) { setNote(msg(e)); } };
  return <div className="space-y-3">{note && <p className="text-sm">{note}</p>}{q.data?.referrals.map((r) => (
    <div key={r.referred_id} className={card}><p className="text-sm"><b>{r.referrer}</b> invited <b>{r.referred}</b>{r.flagged ? ' ⚠ same network' : ''}</p><p className="text-xs text-slate-500">{when(r.created_at)}</p>
      <div className="mt-2 flex gap-2"><button className={`${btn} py-2 text-sm`} onClick={() => decide(r.referred_id, true)}>Approve & pay</button><button className={`${btn2} py-2 text-sm`} onClick={() => decide(r.referred_id, false)}>Reject</button></div></div>))}
    {q.data?.referrals.length === 0 && <p className="text-sm text-slate-500">No pending referrals.</p>}</div>;
}

function UsersAdmin() {
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [sel, setSel] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['a-users', term], queryFn: () => api<{ users: any[] }>(`/admin/users?limit=30${term ? `&q=${encodeURIComponent(term)}` : ''}`) });
  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}>
        <input aria-label="Username, email, phone or id" className={input} placeholder="Username, email, phone or id" value={q} onChange={(e) => setQ(e.target.value)} /><button className={btn}>Search</button></form>
      {list.data?.users.map((u) => (
        <div key={u.id} role="button" tabIndex={0} onClick={() => setSel(sel === u.id ? null : u.id)} onKeyDown={(e) => e.key === 'Enter' && setSel(sel === u.id ? null : u.id)} className={`${card} block w-full cursor-pointer text-left`}>
          <span className="flex justify-between"><b>{u.username}</b><span className="text-xs">{u.status}{u.email_verified_at ? '' : ' · unverified'}</span></span>
          <span className="block text-xs text-slate-500">{u.email} · {u.country} · {u.account_type} · UGX {u.balance}</span>
          {sel === u.id && <UserDetail id={u.id} />}
        </div>
      ))}
    </div>
  );
}

function UserDetail({ id }: { id: string }) {
  const qc = useQueryClient(); const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['a-user', id], queryFn: () => api<any>(`/admin/users/${id}`) });
  const act = async (what: 'suspend' | 'restore' | 'verify-email') => {
    let body: object = {};
    if (what === 'suspend') { const reason = window.prompt('Reason for suspension (recorded in the audit log)'); if (!reason || reason.trim().length < 5) return setNote('A reason of 5+ characters is required'); if (!window.confirm('Suspend this user? They will be signed out and their live campaigns paused.')) return; body = { reason, confirm: true }; }
    try { await api(`/admin/users/${id}/${what}`, { body }); setNote('Done'); qc.invalidateQueries({ queryKey: ['a-user', id] }); qc.invalidateQueries({ queryKey: ['a-users'] }); } catch (e) { setNote(msg(e)); }
  };
  const d = q.data; const stop = (e: React.MouseEvent) => e.stopPropagation();
  if (!d) return <span className="mt-2 block text-sm">Loading…</span>;
  return (
    <span className="mt-3 block space-y-2 border-t border-slate-200 pt-2 text-sm dark:border-slate-800" onClick={stop}>
      <span className="block">{d.user.full_name} · joined {when(d.user.created_at)} · roles: {d.roles.join(', ') || 'none'} · sessions {d.activeSessions}</span>
      {d.user.suspended_reason && <span className="block text-red-700 dark:text-red-400">Suspended: {d.user.suspended_reason}</span>}
      <span className="flex flex-wrap gap-2">
        {d.user.status === 'active' && !d.roles.includes('admin') && <button className={`${btn2} py-2 text-sm`} onClick={() => act('suspend')}>Suspend</button>}
        {d.user.status === 'suspended' && <button className={`${btn} py-2 text-sm`} onClick={() => act('restore')}>Restore</button>}
        {!d.user.email_verified_at && d.user.status === 'active' && <button className={`${btn2} py-2 text-sm`} onClick={() => act('verify-email')}>Verify email</button>}
      </span>
      {note && <span className="block">{note}</span>}
      <b className="block">Balance UGX {d.balance}</b>
      {d.flags.length > 0 && <span className="block text-amber-700 dark:text-amber-400">Flags: {d.flags.map((f: any) => `${f.kind} (${f.status})`).join(', ')}</span>}
      <b className="block">Recent activity</b>{d.transactions.slice(0, 6).map((t: any, i: number) => <span key={i} className="block text-xs">{t.amount > 0 ? '+' : ''}{t.amount} · {t.description}</span>)}
      <b className="block">Campaigns</b>{d.campaigns.map((c: any) => <span key={c.id} className="block text-xs">{c.title} · {c.status} · {c.budget_spent}/{c.budget_total}</span>)}
      <b className="block">Payments</b>{d.payments.map((p: any) => <span key={p.reference} className="block text-xs">{p.package_name} · {ugx(p.amount_ugx)} · {p.status}</span>)}
    </span>
  );
}

function FlagsAdmin() {
  const qc = useQueryClient(); const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['a-flags'], queryFn: () => api<{ flags: any[] }>('/admin/flags?status=open') });
  const resolve = async (id: string, status: string) => { try { await api(`/admin/flags/${id}/resolve`, { body: { status } }); qc.invalidateQueries({ queryKey: ['a-flags'] }); } catch (e) { setNote(msg(e)); } };
  return (
    <div className="space-y-3">{note && <p className="text-sm">{note}</p>}
      {q.data?.flags.map((f) => (
        <div key={f.id} className={card}>
          <div className="flex justify-between"><b>{f.kind}</b><span className={`text-xs ${f.severity === 'high' ? 'text-red-700 dark:text-red-400' : ''}`}>{f.severity}</span></div>
          <p className="text-xs text-slate-500">{f.username ?? 'no user'} · {when(f.created_at)}</p><p className="break-all text-xs">{f.detail}</p>
          <div className="mt-2 flex gap-2"><button className={`${btn2} py-2 text-sm`} onClick={() => resolve(f.id, 'dismissed')}>Dismiss</button><button className={`${btn2} py-2 text-sm`} onClick={() => resolve(f.id, 'reviewed')}>Reviewed</button><button className={`${btn} py-2 text-sm`} onClick={() => resolve(f.id, 'actioned')}>Actioned</button></div>
        </div>))}
      {q.data?.flags.length === 0 && <p className="text-sm text-slate-500">No open flags.</p>}</div>
  );
}

function PlansAdmin() {
  const q = useQuery({ queryKey: ['a-plans'], queryFn: () => api<{ plans: any[] }>('/admin/plans') });
  return <div className="space-y-3">{q.data?.plans.map((p) => <PlanRow key={p.id + JSON.stringify(p.limits) + p.priceUgx + p.isActive} p={p} />)}
    <p className="text-xs text-slate-500">Team seats and client workspaces are listed as coming soon and are not enforced yet.</p></div>;
}
function PlanRow({ p }: { p: any }) {
  const [price, setPrice] = useState(p.priceUgx); const [on, setOn] = useState(p.isActive); const [l, setL] = useState(p.limits); const { note, save } = useSaver(['a-plans', 'plans']);
  return (
    <div className={`${card} space-y-2`}>
      <p className="font-medium">{p.name} <span className="text-xs text-slate-500">({p.tier})</span></p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs">Price (UGX / {p.interval})<input type="number" className={input} value={price} onChange={(e) => setPrice(Number(e.target.value))} /></label>
        <label className="text-xs">Open campaigns<input type="number" className={input} value={l.maxOpenCampaigns} onChange={(e) => setL({ ...l, maxOpenCampaigns: Number(e.target.value) })} /></label>
        <label className="text-xs">Analytics<select className={input} value={l.analytics} onChange={(e) => setL({ ...l, analytics: e.target.value })}><option>basic</option><option>advanced</option></select></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={l.exportCsv} onChange={(e) => setL({ ...l, exportCsv: e.target.checked })} /> CSV reports</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={l.priorityReview} onChange={(e) => setL({ ...l, priorityReview: e.target.checked })} /> Priority campaign review</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Available</label>
      <button className={btn} onClick={() => save(() => api(`/admin/plans/${p.id}`, { method: 'PATCH', body: { priceUgx: price, isActive: on, limits: l } }))}>Save</button>{note && <span className="ml-2 text-sm">{note}</span>}
    </div>
  );
}

function InboxAdmin() {
  const qc = useQueryClient(); const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['a-inbox'], queryFn: () => api<{ messages: any[] }>('/admin/contact?status=open') });
  const resolve = async (id: string, status: 'handled' | 'spam') => { try { await api(`/admin/contact/${id}/resolve`, { body: { status } }); qc.invalidateQueries({ queryKey: ['a-inbox'] }); } catch (e) { setNote(msg(e)); } };
  return (
    <div className="space-y-3">{note && <p className="text-sm">{note}</p>}
      {q.data?.messages.map((m) => (
        <div key={m.id} className={card}>
          <div className="flex justify-between"><b>{m.name}</b><span className="text-xs">{m.topic}</span></div>
          <p className="break-all text-xs text-slate-500">{m.email} · {when(m.created_at)}</p><p className="mt-2 whitespace-pre-wrap text-sm">{m.message}</p>
          <div className="mt-2 flex gap-2"><a className={`${btn} py-2 text-sm`} href={`mailto:${m.email}?subject=${encodeURIComponent('Re: your message to VIRAL BOOST')}`}>Reply</a>
            <button className={`${btn2} py-2 text-sm`} onClick={() => resolve(m.id, 'handled')}>Mark handled</button><button className={`${btn2} py-2 text-sm`} onClick={() => resolve(m.id, 'spam')}>Spam</button></div>
        </div>))}
      {q.data?.messages.length === 0 && <p className="text-sm text-slate-500">Inbox is empty.</p>}
    </div>
  );
}

interface DraftQ { type: string; text: string; required: boolean; optionsText: string; correct: number }
const blankQ = (): DraftQ => ({ type: 'single', text: '', required: true, optionsText: '', correct: 1 });

function SurveysAdmin() {
  const qc = useQueryClient(); const [note, setNote] = useState(''); const [res, setRes] = useState<any>(null);
  const [f, setF] = useState({ title: '', description: '', kind: 'survey', maxResponses: 200 }); const [qs, setQs] = useState<DraftQ[]>([blankQ()]);
  const list = useQuery({ queryKey: ['a-surveys'], queryFn: () => api<{ surveys: any[] }>('/admin/surveys') });
  const setQ = (i: number, patch: Partial<DraftQ>) => setQs(qs.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const create = async () => {
    const questions = qs.map((q, i) => {
      const needs = ['single', 'multi', 'attention'].includes(q.type);
      return { id: `q${i + 1}`, type: q.type, text: q.text, required: q.required,
        ...(needs ? { options: q.optionsText.split('\n').map((x) => x.trim()).filter(Boolean) } : {}), ...(q.type === 'attention' ? { correct: q.correct - 1 } : {}) };
    });
    try { await api('/admin/surveys', { body: { ...f, questions } }); setNote('Created as draft. Publish it below.'); setQs([blankQ()]); setF({ ...f, title: '', description: '' }); qc.invalidateQueries({ queryKey: ['a-surveys'] }); } catch (e) { setNote(msg(e)); }
  };
  const status = async (id: string, st: 'active' | 'closed') => { try { await api(`/admin/surveys/${id}/status`, { body: { status: st } }); qc.invalidateQueries({ queryKey: ['a-surveys'] }); } catch (e) { setNote(msg(e)); } };
  return (
    <div className="space-y-3">
      {note && <p className="text-sm">{note}</p>}
      <div className={`${card} space-y-2`}><h2 className="font-medium">New survey or research task</h2>
        <input className={input} placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" />
        <textarea className={input} rows={2} placeholder="Short description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} aria-label="Description" />
        <div className="grid grid-cols-2 gap-2">
          <select className={input} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} aria-label="Kind"><option value="survey">Survey (survey reward)</option><option value="market_research">Market research (research reward)</option></select>
          <input type="number" className={input} value={f.maxResponses} onChange={(e) => setF({ ...f, maxResponses: Number(e.target.value) })} aria-label="Maximum responses" />
        </div>
        {qs.map((q, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <div className="flex gap-2"><select className={input} value={q.type} onChange={(e) => setQ(i, { type: e.target.value })} aria-label={`Question ${i + 1} type`}>{['single', 'multi', 'scale', 'text', 'attention'].map((t) => <option key={t}>{t}</option>)}</select>
              {qs.length > 1 && <button className={`${btn2} shrink-0 py-2 text-sm`} onClick={() => setQs(qs.filter((_, k) => k !== i))}>Remove</button>}</div>
            <input className={input} placeholder={`Question ${i + 1}`} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} aria-label={`Question ${i + 1} text`} />
            {['single', 'multi', 'attention'].includes(q.type) && <textarea className={input} rows={3} placeholder="One option per line (2 to 8)" value={q.optionsText} onChange={(e) => setQ(i, { optionsText: e.target.value })} aria-label={`Question ${i + 1} options`} />}
            {q.type === 'attention' && <label className="text-xs">Correct option number<input type="number" min={1} className={input} value={q.correct} onChange={(e) => setQ(i, { correct: Number(e.target.value) })} /></label>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={q.required} onChange={(e) => setQ(i, { required: e.target.checked })} /> Required</label>
          </div>))}
        <div className="flex gap-2"><button className={btn2} onClick={() => qs.length < 20 && setQs([...qs, blankQ()])}>Add question</button><button className={btn} onClick={create}>Save draft</button></div>
        <p className="text-xs text-slate-500">Attention checks are questions with one obviously correct option (e.g. "Select Weekly"). People who miss them are not rewarded. The answer key is never shown to users.</p>
      </div>
      {list.data?.surveys.map((s) => (
        <div key={s.id} className={card}>
          <div className="flex justify-between"><b>{s.title}</b><span className="text-xs">{s.status}</span></div>
          <p className="text-xs text-slate-500">{s.kind} · {s.accepted}/{s.max_responses} accepted · {s.rejected} rejected · min {s.min_seconds}s</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {s.status !== 'active' && <button className={`${btn} py-2 text-sm`} onClick={() => status(s.id, 'active')}>Publish</button>}
            {s.status === 'active' && <button className={`${btn2} py-2 text-sm`} onClick={() => status(s.id, 'closed')}>Close</button>}
            <button className={`${btn2} py-2 text-sm`} onClick={async () => setRes(await api(`/admin/surveys/${s.id}/results`))}>Results</button>
            <a className={`${btn2} py-2 text-sm`} href={`/api/admin/surveys/${s.id}/export.csv`} download>CSV</a></div>
        </div>))}
      {res && (<div className={`${card} space-y-2`}><div className="flex justify-between"><b>{res.title}: {res.responses} responses</b><button className="text-sm underline" onClick={() => setRes(null)}>Close</button></div>
        {res.questions.map((q: any) => (<div key={q.id} className="text-sm"><p className="font-medium">{q.text}</p>
          {q.options && q.options.map((o: any) => <p key={o.label} className="text-xs">{o.label}: {o.count}</p>)}
          {q.type === 'scale' && <p className="text-xs">Average {q.average ?? 'n/a'} · distribution {q.distribution.join(' / ')}</p>}
          {q.samples && q.samples.map((t: string, i: number) => <p key={i} className="text-xs italic">&ldquo;{t}&rdquo;</p>)}</div>))}
        <p className="text-xs text-slate-500">Anonymous: respondent identities are never shown.</p></div>)}
    </div>
  );
}
