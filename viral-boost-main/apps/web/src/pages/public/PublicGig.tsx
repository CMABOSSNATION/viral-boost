import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { rememberNext } from '../../lib/next';
import { btn, btn2, card, input, ugx, when } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { ShareButton } from '../../components/ShareButton';
import { Stars } from '../../components/Stars';
import type { Gig } from './PublicGigs';

type Detail = Gig & { open: boolean; mine: boolean; offersList: { id: string; priceUgx: number; yourMove: boolean; status: string; counters: number; provider: string; message: string | null; createdAt: string; rating: number | null; reviews: number }[]; myOffer: { id: string; priceUgx: number; yourMove: boolean; status: string } | null; order: { id: string; status: string } | null };

export default function PublicGig() {
  const { id = '' } = useParams(); const me = useMe().data; const qc = useQueryClient();
  const q = useQuery({ queryKey: ['gig', id], queryFn: () => api<Detail>(`/gigs/${id}`), retry: false });
  const g = q.data;
  useSeo(`/gig/${id}`, g ? { title: `${g.title} (${g.location})`, description: `${g.categoryLabel} in ${g.location}. Budget ${ugx(g.budgetUgx)}. ${g.description.slice(0, 120)}` } : { title: 'Gig', noindex: true });
  const [price, setPrice] = useState<number | ''>(''); const [msg, setMsg] = useState(''); const [phone, setPhone] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [note, setNote] = useState('');
  if (q.isLoading) return <main className="wrap max-w-lg py-16 text-sm text-slate-500">Loading…</main>;
  if (!g) return <main className="wrap max-w-lg space-y-4 py-16 text-center"><h1 className="font-display text-2xl font-extrabold">This gig is closed</h1><p className="text-slate-500">It may have been filled or has expired.</p><Link to="/gigs" className={btn}>See open gigs</Link></main>;
  const offer = async () => {
    setErr(''); setBusy(true);
    try { await api(`/gigs/${id}/offers`, { body: { priceUgx: price, message: msg, phone } }); setNote('Offer sent. Follow it in My gigs.'); qc.invalidateQueries({ queryKey: ['gig', id] }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  const report = async () => { if (!window.confirm('Report this gig as a scam or not allowed?')) return; try { await api(`/gigs/${id}/report`, { body: { reason: 'reported by a member' } }); setNote('Thank you. We will review it.'); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not report'); } };
  const close = async () => { if (!window.confirm('Close this gig? No more offers will be accepted.')) return; try { await api(`/gigs/${id}/close`, { body: {} }); qc.invalidateQueries({ queryKey: ['gig', id] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not close'); } };
  return (
    <main className="wrap max-w-lg space-y-4 py-8">
      <p><Link to="/gigs" className="text-sm font-semibold text-brand-600 underline dark:text-brand-400">All gigs</Link></p>
      <header><span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{g.categoryLabel}</span><h1 className="mt-2 font-display text-2xl font-extrabold leading-snug">{g.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{g.location} · Budget <b>{ugx(g.budgetUgx)}</b> · {g.deadline ? `Needed by ${g.deadline}` : `Posted ${when(g.createdAt)}`}{g.poster ? ` · by ${g.poster}` : ''}</p></header>
      {!g.open && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{g.status === 'filled' ? 'This gig has been filled.' : 'This gig is closed.'}</p>}
      <p className="whitespace-pre-line text-slate-700 dark:text-slate-200">{g.description}</p>
      <ShareButton path={`/gig/${g.id}`} title={g.title} text={`${g.categoryLabel} gig in ${g.location}`} />
      {g.mine && (
        <section className={`${card} space-y-3`} aria-labelledby="offers"><h2 id="offers" className="font-display text-lg font-extrabold">Offers ({g.offersList.length})</h2>
          {!g.offersList.length && <p className="text-sm text-slate-500">No offers yet. We will notify you when someone makes one.</p>}
          {g.order && <p className="text-sm"><Link className="font-semibold underline" to={`/gig-offer/${g.offersList.find((o) => o.status === 'accepted')?.id ?? ''}`}>Open the order ({g.order.status.replace('_', ' ')})</Link></p>}
          <ul className="space-y-2">{g.offersList.map((o) => (<li key={o.id}><Link to={`/gig-offer/${o.id}`} className="block rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5"><span className="flex items-center justify-between gap-2"><b>@{o.provider}</b><b className="tabular-nums">{ugx(o.priceUgx)}</b></span><span className="mt-0.5 block"><Stars value={o.rating} count={o.reviews} size={13} /></span><span className="mt-1 line-clamp-2 block text-slate-600 dark:text-slate-300">{o.message}</span><span className="mt-1 block text-xs font-semibold text-brand-600 dark:text-brand-400">{o.status === 'accepted' ? 'Accepted: waiting for payment or in progress' : o.yourMove ? 'Your move: answer this offer' : 'Waiting for the provider'}</span></Link></li>))}</ul>
          {g.open && <button className={`${btn2} !py-2 text-sm`} onClick={close}>Close this gig</button>}
        </section>)}
      {!g.mine && g.open && (
        <section className={`${card} space-y-3`} aria-labelledby="offer">
          <h2 id="offer" className="font-display text-lg font-extrabold">Make an offer</h2>
          {!me ? <><p className="text-sm text-slate-600 dark:text-slate-300">Create a free account to make an offer.</p><Link to="/register" onClick={() => rememberNext(`/gig/${id}`)} className={`${btn} w-full`}>Create a free account</Link><Link to="/login" onClick={() => rememberNext(`/gig/${id}`)} className={`${btn2} w-full`}>Sign in</Link></>
            : g.myOffer ? <p className="text-sm">You made an offer of <b>{ugx(g.myOffer.priceUgx)}</b>. <Link className="font-semibold underline" to={`/gig-offer/${g.myOffer.id}`}>Open it</Link></p>
            : note.startsWith('Offer') ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{note} <Link className="underline" to="/my-gigs">My gigs</Link></p>
            : <>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Your price (UGX)</span><input className={input} type="number" inputMode="numeric" min={10000} value={price} onChange={(e) => setPrice(e.target.value === '' ? '' : Math.floor(Number(e.target.value)))} /></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Why you are right for this</span><textarea className={`${input} min-h-24`} maxLength={500} placeholder="Your experience, when you can start, what is included" value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Your phone number</span><input className={input} inputMode="tel" placeholder="0771234567" value={phone} onChange={(e) => setPhone(e.target.value)} /><span className="mt-1 block text-xs text-slate-500">Shown to the customer only after they pay.</span></label>
              {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
              <button className={`${btn} w-full`} disabled={busy || !price || msg.trim().length < 10 || phone.replace(/\D/g, '').length < 9} onClick={offer}>{busy ? 'Sending…' : 'Send offer'}</button>
              <p className="text-xs text-slate-500">You can negotiate the price. Do not write phone numbers or links in your message.</p></>}
        </section>)}
      {me && g.open && !g.mine && <button className="text-xs text-slate-500 underline" onClick={report}>Report this gig</button>}
      {note && !note.startsWith('Offer') && <p className="text-sm text-slate-500">{note}</p>}
      {err && g.mine && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
    </main>
  );
}
