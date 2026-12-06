import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { useSeo } from '../../seo/useSeo';
import { rememberNext } from '../../lib/next';
import { btn, btn2, ugx, when } from '../../lib/ui';
import { ShareButton } from '../../components/ShareButton';

interface Item { id: string; title: string; price: number; category: string; condition: string; location: string; status: string; createdAt: string; description: string; seller: string; mine: boolean; canBuy: boolean; photos: string[] }
const COND: Record<string, string> = { new: 'New', used: 'Used', na: '' };

/** An item's own public page: anyone can look at it; buying needs a free account, and payment happens inside the app. */
export default function PublicItem() {
  const { id = '' } = useParams(); const me = useMe().data; const [shot, setShot] = useState(0);
  const q = useQuery({ queryKey: ['public-item', id], queryFn: () => api<Item>(`/market/${id}`), retry: false });
  const d = q.data;
  const price = d ? (d.price >= 500 ? ugx(d.price) : 'Price on request') : '';
  useSeo(`/item/${id}`, d ? { title: `${d.title} (${price})`, description: `${price} · ${d.location}. ${d.description.replace(/\s+/g, ' ').slice(0, 140)}`, noindex: d.status !== 'active' } : { title: 'Item', noindex: !q.isLoading });

  if (q.isLoading) return <main className="wrap max-w-lg py-16 text-sm text-slate-500">Loading…</main>;
  if (!d) return (
    <main className="wrap max-w-lg space-y-4 py-16 text-center"><h1 className="font-display text-2xl font-extrabold">Item not found</h1>
      <p className="text-slate-500">This item is no longer available.</p><Link to="/" className={btn}>Go to VIRAL BOOST</Link></main>
  );
  return (
    <main className="wrap max-w-lg space-y-5 py-8">
      {d.photos.length > 0 && <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5"><img src={d.photos[shot]} alt={d.title} className="aspect-square w-full object-cover" /></div>}
      {d.photos.length > 1 && <div className="flex gap-2">{d.photos.map((p, i) => <button key={p} onClick={() => setShot(i)} aria-label={`Photo ${i + 1}`} className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === shot ? 'border-brand-600' : 'border-transparent'}`}><img src={p} alt="" className="h-full w-full object-cover" /></button>)}</div>}
      <div>
        <p className="font-display text-2xl font-extrabold tabular-nums">{price}</p>
        <h1 className="mt-1 text-lg font-bold">{d.title}</h1>
        <p className="mt-1 text-xs text-slate-500">{[d.category, COND[d.condition], d.location, `Posted ${when(d.createdAt)}`].filter(Boolean).join(' · ')}</p>
        {d.status === 'sold' && <p className="mt-2 inline-block rounded-full bg-slate-200 px-3 py-1 text-xs font-bold dark:bg-white/10">Sold</p>}
      </div>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{d.description}</p>
      <p className="text-sm text-slate-500">Seller: <b>@{d.seller}</b></p>
      <div className="grid grid-cols-2 gap-3">
        {d.status === 'active' && !d.mine
          ? (me ? <Link to={`/market/${d.id}`} className={btn}>Buy now</Link> : <Link to="/register" onClick={() => rememberNext(`/market/${d.id}`)} className={btn}>Sign up to buy</Link>)
          : <Link to={me ? `/market/${d.id}` : '/register'} className={btn2}>{d.mine ? 'Manage your item' : 'Browse more'}</Link>}
        <ShareButton path={`/item/${d.id}`} title={d.title} text={`${price} on VIRAL BOOST`} />
      </div>
      <p className="rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">
        <b>Buy safely:</b> pay inside VIRAL BOOST. Your payment is held until you confirm you received the item. Never pay a seller outside the app.</p>
    </main>
  );
}
