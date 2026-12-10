import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { rememberNext } from '../../lib/next';
import { btn, btn2, card, input, ugx, when } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { ShareButton } from '../../components/ShareButton';
import { Stars } from '../../components/Stars';

export interface ReviewView { id: string; rating: number; comment: string | null; reply: string | null; reviewer: string; createdAt: string }
interface Detail { id: string; categoryLabel: string; title: string; description: string; location: string; status: string; mine: boolean; provider: string; phone?: string; providerStats: { completed: number; rating: number | null; reviews: number }; packages: { position: number; name: string; description: string; priceUgx: number; deliveryDays: number }[]; reviews: ReviewView[] }
const days = (n: number) => (n === 0 ? 'Same day' : `${n} day${n === 1 ? '' : 's'}`);

export default function PublicService() {
  const { id = '' } = useParams(); const me = useMe().data; const nav = useNavigate();
  const q = useQuery({ queryKey: ['service', id], queryFn: () => api<Detail>(`/services/${id}`), retry: false });
  const s = q.data;
  useSeo(`/service/${id}`, s ? { title: `${s.title} in ${s.location}`, description: `${s.categoryLabel} by ${s.provider} in ${s.location}, from ${ugx(Math.min(...s.packages.map((p) => p.priceUgx)))}. ${s.description.slice(0, 110)}` } : { title: 'Service', noindex: true });
  const [pick, setPick] = useState(0); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  if (q.isLoading) return <main className="wrap max-w-lg py-16 text-sm text-slate-500">Loading…</main>;
  if (!s) return <main className="wrap max-w-lg space-y-4 py-16 text-center"><h1 className="font-display text-2xl font-extrabold">This service is not available</h1><Link to="/services" className={btn}>Browse services</Link></main>;
  const p = s.packages.find((x) => x.position === pick) ?? s.packages[0];
  const order = async () => {
    setErr(''); setBusy(true);
    try { const r = await api<{ offerId: string }>(`/services/${id}/order`, { body: { position: p.position, note } }); nav(`/gig-offer/${r.offerId}`); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  const report = async () => { if (!window.confirm('Report this service as a scam or not allowed?')) return; try { await api(`/services/${id}/report`, { body: { reason: 'reported by a member' } }); setMsg('Thank you. We will review it.'); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not report'); } };
  return (
    <main className="wrap max-w-lg space-y-4 py-8">
      <p><Link to="/services" className="text-sm font-semibold text-brand-600 underline dark:text-brand-400">All services</Link></p>
      <header><span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{s.categoryLabel}</span><h1 className="mt-2 font-display text-2xl font-extrabold leading-snug">{s.title}</h1>
        <p className="mt-1 text-sm text-slate-500"><Link className="font-semibold underline" to={`/provider/${s.provider}`}>{s.provider}</Link> · {s.location}</p>
        <p className="mt-1 flex flex-wrap items-center gap-3 text-sm"><Stars value={s.providerStats.rating} count={s.providerStats.reviews} /><span className="text-slate-500">{s.providerStats.completed} job{s.providerStats.completed === 1 ? '' : 's'} completed</span></p></header>
      {s.status !== 'active' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">This service is {s.status}. Only you can see it.</p>}
      <p className="whitespace-pre-line text-slate-700 dark:text-slate-200">{s.description}</p>
      <ShareButton path={`/service/${s.id}`} title={s.title} text={`${s.categoryLabel} in ${s.location}`} />
      <section className={`${card} space-y-3`} aria-labelledby="pk"><h2 id="pk" className="font-display text-lg font-extrabold">Packages</h2>
        <div role="radiogroup" aria-label="Choose a package" className="space-y-2">{s.packages.map((x) => (
          <button key={x.position} role="radio" aria-checked={p.position === x.position} onClick={() => setPick(x.position)} className={`block w-full rounded-xl border p-3 text-left ${p.position === x.position ? 'border-brand-600 bg-brand-500/10' : 'border-slate-300 dark:border-white/15'}`}>
            <span className="flex items-center justify-between gap-3"><b>{x.name}</b><b className="font-display tabular-nums">{ugx(x.priceUgx)}</b></span><span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">{x.description}</span><span className="mt-1 block text-xs text-slate-500">Delivery: {days(x.deliveryDays)}</span></button>))}</div>
        {!s.mine && s.status === 'active' && (!me ? <><Link to="/register" onClick={() => rememberNext(`/service/${id}`)} className={`${btn} w-full`}>Create a free account to order</Link><Link to="/login" onClick={() => rememberNext(`/service/${id}`)} className={`${btn2} w-full`}>Sign in</Link></>
          : <><label className="block"><span className="mb-1.5 block text-sm font-medium">Note for the provider (optional)</span><textarea className={`${input} min-h-20`} maxLength={300} placeholder="Date, place, what you need. No phone numbers yet." value={note} onChange={(e) => setNote(e.target.value)} /></label>
            {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
            <button className={`${btn} w-full`} disabled={busy} onClick={order}>{busy ? 'Starting…' : `Order ${p.name}: ${ugx(p.priceUgx)}`}</button>
            <p className="text-xs text-slate-500">You pay into escrow on the next screen. The provider is paid only when you confirm the work is done. Their phone number is shared after you pay.</p></>)}
        {s.mine && <p className="text-sm"><Link to={`/edit-service/${s.id}`} className="font-semibold underline">Edit this service</Link> · <Link to="/my-services" className="underline">My services</Link></p>}
      </section>
      <section aria-labelledby="rv" className="space-y-2"><h2 id="rv" className="font-display text-lg font-extrabold">Reviews</h2>
        {!s.reviews.length && <p className="text-sm text-slate-500">No reviews yet. Reviews come only from customers who paid and completed an order.</p>}
        {s.reviews.map((r) => <Review key={r.id} r={r} />)}</section>
      {me && !s.mine && s.status === 'active' && <button className="text-xs text-slate-500 underline" onClick={report}>Report this service</button>}
      {msg && <p className="text-sm text-slate-500">{msg}</p>}
    </main>
  );
}

export function Review({ r }: { r: ReviewView }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5"><div className="flex items-center justify-between gap-2"><Stars value={r.rating} size={14} /><span className="text-xs text-slate-500">@{r.reviewer} · {when(r.createdAt)}</span></div>
      {r.comment && <p className="mt-1 text-slate-700 dark:text-slate-200">{r.comment}</p>}
      {r.reply && <p className="mt-2 border-l-2 border-brand-500/40 pl-3 text-slate-600 dark:text-slate-300"><b>Reply:</b> {r.reply}</p>}</div>
  );
}
