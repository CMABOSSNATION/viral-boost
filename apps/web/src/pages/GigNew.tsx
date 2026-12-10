import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, card, input, ugx } from '../lib/ui';

export default function GigNew() {
  const nav = useNavigate();
  const meta = useQuery({ queryKey: ['gig-meta'], staleTime: 3600_000, queryFn: () => api<{ categories: { id: string; label: string }[]; minUgx: number; maxUgx: number }>('/gigs/meta') });
  const [category, setCategory] = useState('home_repair'); const [title, setTitle] = useState(''); const [description, setDescription] = useState(''); const [location, setLocation] = useState('');
  const [budget, setBudget] = useState<number | ''>(''); const [deadline, setDeadline] = useState(''); const [ack, setAck] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setErr(''); setBusy(true);
    try { const r = await api<{ id: string }>('/gigs', { body: { category, title, description, location, budgetUgx: budget, deadline: deadline || null } }); nav(`/gig/${r.id}`); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <div className={`${card} space-y-4`}>
      <h1 className="font-display text-xl font-extrabold">Post a gig</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">Say what you need. Providers send offers and you agree the price online. You only pay when you accept an offer, and your money is held until the work is done.</p>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Category</span><select className={input} value={category} onChange={(e) => setCategory(e.target.value)}>{meta.data?.categories.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Title</span><input className={input} maxLength={80} placeholder="Fix a leaking kitchen sink" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Details</span><textarea className={`${input} min-h-32`} maxLength={1500} placeholder="What needs doing, where, and when. Do not write phone numbers or links: contact details are shared after payment." value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="mb-1.5 block text-sm font-medium">Where</span><input className={input} maxLength={60} placeholder="Entebbe" value={location} onChange={(e) => setLocation(e.target.value)} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-medium">Budget (UGX)</span><input className={input} type="number" inputMode="numeric" min={meta.data?.minUgx ?? 10000} value={budget} onChange={(e) => setBudget(e.target.value === '' ? '' : Math.floor(Number(e.target.value)))} /></label>
      </div>
      {meta.data && <p className="-mt-2 text-xs text-slate-500">Between {ugx(meta.data.minUgx)} and {ugx(meta.data.maxUgx)}.</p>}
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Needed by (optional)</span><input className={input} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>This is a real job. I will pay through VIRAL BOOST only, and it is not illegal, adult, medical or legal advice.</span></label>
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
      <button className={`${btn} w-full`} disabled={busy || !ack || !budget} onClick={submit}>{busy ? 'Posting…' : 'Post gig'}</button>
      <p className="text-center text-xs text-slate-500"><Link to="/my-gigs" className="underline">My gigs</Link></p>
    </div>
  );
}
