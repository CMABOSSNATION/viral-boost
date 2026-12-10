import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, input, ugx } from '../lib/ui';

interface Pkg { name: string; description: string; priceUgx: number | ''; deliveryDays: number | '' }
const blank = (name = ''): Pkg => ({ name, description: '', priceUgx: '', deliveryDays: 1 });

/** List a service (or edit one) with up to 3 packages. */
export default function ServiceNew() {
  const { id } = useParams(); const nav = useNavigate();
  const meta = useQuery({ queryKey: ['gig-meta'], staleTime: 3600_000, queryFn: () => api<{ categories: { id: string; label: string }[]; commissionPercent: number; minUgx: number }>('/gigs/meta') });
  const existing = useQuery({ queryKey: ['service', id, 'edit'], enabled: !!id, queryFn: () => api<{ category: string; title: string; description: string; location: string; phone?: string; packages: { name: string; description: string; priceUgx: number; deliveryDays: number }[] }>(`/services/${id}`) });
  const [category, setCategory] = useState('home_repair'); const [title, setTitle] = useState(''); const [description, setDescription] = useState(''); const [location, setLocation] = useState(''); const [phone, setPhone] = useState('');
  const [pk, setPk] = useState<Pkg[]>([blank('Basic')]); const [ack, setAck] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { const e = existing.data; if (e) { setCategory(e.category); setTitle(e.title); setDescription(e.description); setLocation(e.location); setPhone(e.phone ?? ''); setPk(e.packages.map((p) => ({ ...p }))); setAck(true); } }, [existing.data]);
  const setP = (i: number, patch: Partial<Pkg>) => setPk((a) => a.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  const submit = async () => {
    setErr(''); setBusy(true);
    try {
      const body = { category, title, description, location, phone, packages: pk.map((p) => ({ name: p.name, description: p.description, priceUgx: p.priceUgx, deliveryDays: p.deliveryDays })) };
      const r = id ? await api(`/services/${id}`, { method: 'PUT', body }).then(() => ({ id })) : await api<{ id: string }>('/services', { body });
      nav(`/service/${r.id}`);
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  const pct = meta.data?.commissionPercent ?? 10;
  return (
    <div className={`${card} space-y-4`}>
      <h1 className="font-display text-xl font-extrabold">{id ? 'Edit your service' : 'List a service'}</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">Describe what you do and offer up to 3 packages. Customers pay into escrow and you are paid when they confirm. VIRAL BOOST keeps {pct}% of each job.</p>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Category</span><select className={input} value={category} onChange={(e) => setCategory(e.target.value)}>{meta.data?.categories.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Title</span><input className={input} maxLength={80} placeholder="Wedding MC and DJ in Entebbe" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">About your service</span><textarea className={`${input} min-h-32`} maxLength={1500} placeholder="What you do, your experience, what customers get. No phone numbers or links." value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="mb-1.5 block text-sm font-medium">Where you work</span><input className={input} maxLength={60} placeholder="Entebbe" value={location} onChange={(e) => setLocation(e.target.value)} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-medium">Your phone</span><input className={input} inputMode="tel" placeholder="0771234567" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      </div>
      <p className="-mt-2 text-xs text-slate-500">Your phone is shown to a customer only after they pay.</p>
      {pk.map((p, i) => (
        <fieldset key={i} className="space-y-2 rounded-2xl border border-slate-200 p-3 dark:border-white/10"><legend className="px-1 text-sm font-bold">Package {i + 1}</legend>
          <input className={input} maxLength={30} placeholder="Name (Basic, Standard, Premium)" value={p.name} onChange={(e) => setP(i, { name: e.target.value })} aria-label={`Package ${i + 1} name`} />
          <textarea className={`${input} min-h-16`} maxLength={300} placeholder="What is included" value={p.description} onChange={(e) => setP(i, { description: e.target.value })} aria-label={`Package ${i + 1} details`} />
          <div className="grid grid-cols-2 gap-2"><input className={input} type="number" inputMode="numeric" min={10000} placeholder="Price (UGX)" value={p.priceUgx} onChange={(e) => setP(i, { priceUgx: e.target.value === '' ? '' : Math.floor(Number(e.target.value)) })} aria-label={`Package ${i + 1} price`} />
            <input className={input} type="number" inputMode="numeric" min={0} max={90} placeholder="Days to deliver" value={p.deliveryDays} onChange={(e) => setP(i, { deliveryDays: e.target.value === '' ? '' : Math.floor(Number(e.target.value)) })} aria-label={`Package ${i + 1} delivery days`} /></div>
          {typeof p.priceUgx === 'number' && p.priceUgx >= 10000 && <p className="text-xs text-slate-500">You receive {ugx(Math.round(p.priceUgx * (100 - pct) / 100))} after the {pct}% service fee.</p>}
          {pk.length > 1 && <button type="button" className="text-xs text-slate-500 underline" onClick={() => setPk((a) => a.filter((_, k) => k !== i))}>Remove this package</button>}
        </fieldset>))}
      {pk.length < 3 && <button type="button" className={`${btn2} w-full`} onClick={() => setPk((a) => [...a, blank(a.length === 1 ? 'Standard' : 'Premium')])}>Add another package</button>}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>This is a real service I can deliver. I will be paid only through VIRAL BOOST, and it is not illegal, adult, medical or legal advice.</span></label>
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
      <button className={`${btn} w-full`} disabled={busy || !ack} onClick={submit}>{busy ? 'Saving…' : id ? 'Save changes' : 'List my service'}</button>
      <p className="text-center text-xs text-slate-500"><Link to="/my-services" className="underline">My services</Link></p>
    </div>
  );
}
