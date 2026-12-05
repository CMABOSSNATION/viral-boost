import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { compressImage } from '../lib/image';
import { btn, btn2, card, input, ugx } from '../lib/ui';
import { Badge, Field, PageTitle, Section } from '../components/Ui';
import { price, type Listing } from './Market';

export default function MarketSell() {
  const qc = useQueryClient();
  const meta = useQuery({ queryKey: ['market-meta'], queryFn: () => api<{ categories: string[]; boostCost: number; maxPhotos: number; commissionPercent: number; minPrice: number }>('/market/meta'), staleTime: 3600_000 });
  const mine = useQuery({ queryKey: ['market-mine'], queryFn: () => api<{ listings: Listing[] }>('/market/mine') });
  const [f, setF] = useState({ title: '', description: '', price: '' as number | '', category: '', condition: 'used', location: '', phone: '', rules: false });
  const [photos, setPhotos] = useState<File[]>([]); const [previews, setPreviews] = useState<string[]>([]);
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const max = meta.data?.maxPhotos ?? 4; const category = f.category || meta.data?.categories[0] || '';

  const addPhotos = async (files: FileList | null) => {
    if (!files) return; setErr('');
    const room = max - photos.length; const picked = await Promise.all(Array.from(files).slice(0, room).map((x) => compressImage(x)));
    setPhotos((p) => [...p, ...picked]); setPreviews((p) => [...p, ...picked.map((x) => URL.createObjectURL(x))]);
  };
  const dropPhoto = (i: number) => { setPhotos((p) => p.filter((_, k) => k !== i)); setPreviews((p) => p.filter((_, k) => k !== i)); };

  const submit = async () => {
    setErr(''); setOk('');
    if (photos.length === 0) return setErr('Add at least one photo.');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('title', f.title); fd.append('description', f.description); fd.append('price', String(f.price === '' ? '' : f.price)); fd.append('category', category);
      fd.append('condition', f.condition); fd.append('location', f.location); fd.append('phone', f.phone); fd.append('rules', String(f.rules));
      photos.forEach((p) => fd.append('photos', p));
      const res = await fetch('/api/market', { method: 'POST', body: fd, credentials: 'same-origin' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setErr(d.error ?? 'Could not post your item. Please try again.');
      setOk('Your item is live!'); setPhotos([]); setPreviews([]); setF({ ...f, title: '', description: '', price: '', rules: false });
      qc.invalidateQueries({ queryKey: ['market-mine'] }); qc.invalidateQueries({ queryKey: ['market'] });
    } catch { setErr('Network error. Check your connection and try again.'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 px-4">
      <PageTitle title="Sell an item" sub="Free to list. Buyers contact you directly." action={<Link to="/market" className={`${btn2} !px-4 !py-2.5`}>Browse</Link>} />
      <Section title="Photos" desc={`Add 1 to ${max} clear photos. The first one is the cover.`}>
        <div className="flex flex-wrap gap-2">
          {previews.map((p, i) => <div key={p} className="relative h-20 w-20"><img src={p} alt={`Photo ${i + 1}`} className="h-full w-full rounded-lg object-cover" /><button onClick={() => dropPhoto(i)} aria-label={`Remove photo ${i + 1}`} className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-rose-600 text-xs font-bold text-white">×</button></div>)}
          {photos.length < max && <label className="grid h-20 w-20 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-slate-300 text-2xl text-slate-400 dark:border-white/20">+<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} /></label>}
        </div>
      </Section>
      <Section title="Details">
        <Field label="Title"><input className={input} value={f.title} maxLength={80} placeholder="e.g. Samsung Galaxy A14, 64GB" onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Description" hint={`${f.description.length}/1000`}><textarea className={input} rows={4} maxLength={1000} placeholder="Condition, size, what is included, why you are selling" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (UGX)" hint={`At least ${ugx(meta.data?.minPrice ?? 500)}. Buyers pay inside the app.`}><input type="number" inputMode="numeric" min={0} className={input} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
          <Field label="Condition"><select className={input} value={f.condition} onChange={(e) => setF({ ...f, condition: e.target.value })}><option value="new">New</option><option value="used">Used</option><option value="na">Not applicable</option></select></Field>
        </div>
        {meta.data && typeof f.price === 'number' && f.price >= meta.data.minPrice && <p className="rounded-xl bg-brand-500/10 p-3 text-xs">When it sells you receive <b>{ugx(f.price - Math.round((f.price * meta.data.commissionPercent) / 100))}</b> after Viral Boost's {meta.data.commissionPercent}% commission. You are paid after the buyer confirms delivery.</p>}
        <Field label="Category"><select className={input} value={category} onChange={(e) => setF({ ...f, category: e.target.value })}>{meta.data?.categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Location" hint="Town and area, e.g. Kampala, Ntinda"><input className={input} value={f.location} maxLength={60} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
        <Field label="Phone number for delivery" hint="Shared with the buyer only after they have paid, so you can arrange delivery"><input className={input} type="tel" inputMode="tel" value={f.phone} placeholder="07XXXXXXXX" onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.rules} onChange={(e) => setF({ ...f, rules: e.target.checked })} />
          <span>This item is legal, belongs to me, and is not a weapon, drug, stolen or adult item.</span></label>
      </Section>
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" role="status">{ok}</p>}
      <button className={`${btn} w-full !py-3.5`} disabled={busy || !f.rules || photos.length === 0} onClick={submit}>{busy ? 'Posting…' : 'Post item'}</button>

      <section>
        <h2 className="mb-2 px-1 font-display text-base font-bold">Your items</h2>
        {mine.data && mine.data.listings.length === 0 && <p className="px-1 text-sm text-slate-500">Nothing listed yet.</p>}
        <ul className="space-y-2">
          {mine.data?.listings.map((l) => (
            <li key={l.id}><Link to={`/market/${l.id}`} className={`${card} flex items-center gap-3`}>
              {l.cover ? <img src={l.cover} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" /> : <span className="h-14 w-14 shrink-0 rounded-lg bg-slate-100 dark:bg-white/5" />}
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{l.title}</p><p className="text-xs text-slate-500">{price(l.price)} · {l.views} views</p></div>
              <Badge status={l.status === 'active' ? 'active' : l.status === 'sold' ? 'completed' : 'paused'}>{l.status === 'hidden' ? 'Under review' : l.status}</Badge>
            </Link></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
