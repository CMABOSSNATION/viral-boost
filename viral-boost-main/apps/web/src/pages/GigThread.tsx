import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';
import { DirectPaySheet } from '../components/DirectPay';
import { StarInput, Stars } from '../components/Stars';

interface Thread { id: string; gigId: string; title: string; role: 'customer' | 'provider'; status: string; priceUgx: number; yourMove: boolean; countersLeft: number; counterpart: string; order: { id: string; status: string } | null;
  messages: { id: string; mine: boolean; kind: string; priceUgx: number | null; body: string; from: string; createdAt: string }[] }
interface Order { id: string; status: string; role: 'customer' | 'provider'; priceUgx: number; contactPhone: string | null; autoReleaseAt: string | null; deliveredAt: string | null; youGetUgx?: number; commissionUgx?: number; disputeReason: string | null; resolutionNote: string | null }
const ORDER_LABEL: Record<string, string> = { awaiting_payment: 'Waiting for payment', paid: 'Paid and held safely', completed: 'Completed', disputed: 'Under review', refunded: 'Refunded', cancelled: 'Cancelled' };

/** One negotiation. Both sides see the same history; the person whose move it is can accept, counter or decline. After an offer is accepted, the same screen runs payment into escrow, delivery and release. */
export default function GigThread() {
  const { id = '' } = useParams(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['gig-thread', id], queryFn: () => api<Thread>(`/gigs/offers/${id}`), retry: false, refetchInterval: 8000 });
  const t = q.data;
  const [price, setPrice] = useState<number | ''>(''); const [cmsg, setCmsg] = useState(''); const [counterOpen, setCounterOpen] = useState(false); const [text, setText] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await fn(); await qc.invalidateQueries({ queryKey: ['gig-thread', id] }); qc.invalidateQueries({ queryKey: ['my-gigs'] }); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); } };
  if (q.isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (!t) return <div className={`${card} space-y-3`}><p>We could not find that offer.</p><Link to="/my-gigs" className={btn}>My gigs</Link></div>;
  const open = t.status === 'open';
  return (
    <div className="space-y-4">
      <p><Link to="/my-gigs" className="text-sm font-semibold text-brand-600 underline dark:text-brand-400">My gigs</Link></p>
      <header><h1 className="font-display text-xl font-extrabold leading-snug"><Link to={`/gig/${t.gigId}`} className="underline">{t.title}</Link></h1><p className="text-sm text-slate-500">With @{t.counterpart} · You are the {t.role}</p></header>
      <div className={`${card} flex items-center justify-between gap-3`}><div><p className="text-xs uppercase tracking-wide text-slate-500">Price on the table</p><p className="font-display text-2xl font-extrabold tabular-nums">{ugx(t.priceUgx)}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize dark:bg-white/10">{t.status}</span></div>

      {t.order && <OrderPanel orderId={t.order.id} onChange={() => qc.invalidateQueries({ queryKey: ['gig-thread', id] })} />}

      <section className="space-y-2" aria-label="Messages">
        {t.messages.map((m) => (
          <div key={m.id} className={m.kind === 'system' ? 'text-center text-xs text-slate-500' : `flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            {m.kind === 'system' ? m.body : <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.mine ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-white/10'}`}>
              {m.priceUgx !== null && <p className="font-display font-extrabold tabular-nums">{m.kind === 'offer' ? 'Offer' : 'Counter'}: {ugx(m.priceUgx)}</p>}<p className="whitespace-pre-wrap">{m.body}</p><p className={`mt-1 text-[11px] ${m.mine ? 'text-white/70' : 'text-slate-500'}`}>{m.mine ? 'You' : `@${m.from}`} · {when(m.createdAt)}</p></div>}
          </div>))}
      </section>

      {open && (
        <div className={`${card} space-y-3`}>
          {t.yourMove ? <>
            <p className="font-semibold">Your move</p>
            <div className="grid grid-cols-2 gap-2"><button className={btn} disabled={busy} onClick={() => { if (window.confirm(`Accept ${ugx(t.priceUgx)}?${t.role === 'customer' ? ' You will then pay into escrow.' : ''}`)) run(() => api(`/gigs/offers/${id}/accept`, { body: {} })); }}>Accept {ugx(t.priceUgx)}</button>
              <button className={btn2} disabled={busy || t.countersLeft < 1} onClick={() => setCounterOpen(!counterOpen)}>Suggest another price</button></div>
            {t.countersLeft < 1 && <p className="text-xs text-slate-500">No more counter-offers. Accept or decline.</p>}
            {counterOpen && t.countersLeft > 0 && <div className="space-y-2"><input className={input} type="number" inputMode="numeric" placeholder="New price (UGX)" value={price} onChange={(e) => setPrice(e.target.value === '' ? '' : Math.floor(Number(e.target.value)))} /><input className={input} maxLength={300} placeholder="Reason (optional)" value={cmsg} onChange={(e) => setCmsg(e.target.value)} />
              <button className={`${btn} w-full`} disabled={busy || !price} onClick={() => run(async () => { await api(`/gigs/offers/${id}/counter`, { body: { priceUgx: price, message: cmsg } }); setCounterOpen(false); setPrice(''); setCmsg(''); })}>Send price</button><p className="text-xs text-slate-500">{t.countersLeft} counter-offer{t.countersLeft === 1 ? '' : 's'} left in total.</p></div>}
          </> : <p className="text-sm text-slate-600 dark:text-slate-300">Waiting for @{t.counterpart} to answer.</p>}
          <button className="text-sm text-slate-500 underline" disabled={busy} onClick={() => { if (window.confirm(t.role === 'provider' ? 'Withdraw your offer?' : 'Decline this offer?')) run(() => api(`/gigs/offers/${id}/decline`, { body: {} })); }}>{t.role === 'provider' ? 'Withdraw offer' : 'Decline offer'}</button>
        </div>)}

      {(open || t.order?.status === 'paid' || t.order?.status === 'disputed' || t.order?.status === 'completed') && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) run(async () => { await api(`/gigs/offers/${id}/messages`, { body: { body: text } }); setText(''); }); }}>
          <input className={input} maxLength={500} placeholder={t.order && ['paid', 'completed', 'disputed'].includes(t.order.status) ? 'Message' : 'Message (no phone numbers or links yet)'} value={text} onChange={(e) => setText(e.target.value)} aria-label="Message" />
          <button className={btn} disabled={busy || !text.trim()}>Send</button>
        </form>)}
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
    </div>
  );
}

function OrderPanel({ orderId, onChange }: { orderId: string; onChange: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['gig-order', orderId], queryFn: () => api<{ order: Order; review: { id: string; rating: number; comment: string | null; reply: string | null } | null }>(`/gigs/orders/${orderId}`), refetchInterval: (query) => (query.state.data?.order.status === 'awaiting_payment' ? 3000 : 15000) });
  const o = q.data?.order; const review = q.data?.review ?? null; const [stars, setStars] = useState(0); const [comment, setComment] = useState(''); const [replyText, setReplyText] = useState(''); const [phone, setPhone] = useState(''); const [pay, setPay] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [reason, setReason] = useState(''); const [dispute, setDispute] = useState(false);
  const wallet = useQuery({ queryKey: ['wallet'], enabled: o?.role === 'customer' && o?.status === 'awaiting_payment', queryFn: () => api<{ balance: number }>('/wallet') }).data;
  const act = async (fn: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await fn(); await qc.invalidateQueries({ queryKey: ['gig-order', orderId] }); for (const k of ['wallet', 'my-gigs']) qc.invalidateQueries({ queryKey: [k] }); onChange(); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); } };
  if (!o) return null;
  const short = wallet !== undefined && wallet.balance < o.priceUgx;
  return (
    <section className={`${card} space-y-3 border-emerald-500/30`} aria-labelledby="escrow">
      <div className="flex items-center justify-between gap-3"><h2 id="escrow" className="font-display text-lg font-extrabold">Escrow: {ORDER_LABEL[o.status] ?? o.status}</h2><b className="tabular-nums">{ugx(o.priceUgx)}</b></div>
      {o.role === 'customer' && o.status === 'awaiting_payment' && (<>
        <p className="text-sm text-slate-600 dark:text-slate-300">Pay now and your money is held safely. The provider is paid only when you confirm the work is done. Their phone number is shared after you pay.</p>
        <button className={`${btn} w-full`} onClick={() => setPay(true)}>Pay {ugx(o.priceUgx)} with mobile money</button>
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-sm font-medium">Or pay from your wallet ({ugx(wallet?.balance ?? 0)})</p><input className={input} inputMode="tel" placeholder="Your phone number (shared with the provider after payment)" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <button className={`${btn2} w-full`} disabled={busy || short || phone.replace(/\D/g, '').length < 9} onClick={() => act(() => api(`/gigs/orders/${orderId}/pay-wallet`, { body: { contactPhone: phone } }))}>{busy ? 'Paying…' : 'Pay from wallet'}</button>{short && <p className="text-xs text-amber-700 dark:text-amber-300">Your wallet is short. Use mobile money.</p>}</div>
        {pay && <DirectPaySheet title="Pay into escrow" subtitle={ugx(o.priceUgx)} amountUgx={o.priceUgx} endpoint={`/gigs/orders/${orderId}/pay-momo`} body={{}} invalidate={['gig-order', 'gig-thread', 'my-gigs']} successText="Payment received and held safely. The provider can start." onClose={() => { setPay(false); qc.invalidateQueries({ queryKey: ['gig-order', orderId] }); onChange(); }} />}
      </>)}
      {o.role === 'provider' && o.status === 'awaiting_payment' && <p className="text-sm text-slate-600 dark:text-slate-300">The customer is paying into escrow. You will be told when it is paid. Do not start before that.</p>}
      {['paid', 'completed', 'disputed'].includes(o.status) && o.contactPhone && <p className="rounded-xl bg-emerald-500/10 p-3 text-sm"><b>{o.role === 'customer' ? 'Provider' : 'Customer'} phone:</b> <a className="font-semibold underline" href={`tel:${o.contactPhone}`}>{o.contactPhone}</a></p>}
      {o.role === 'provider' && o.youGetUgx !== undefined && o.status !== 'awaiting_payment' && <p className="text-xs text-slate-500">You get {ugx(o.youGetUgx)} after the service fee of {ugx(o.commissionUgx ?? 0)}.</p>}
      {o.role === 'provider' && o.status === 'paid' && !o.deliveredAt && <button className={`${btn} w-full`} disabled={busy} onClick={() => act(() => api(`/gigs/orders/${orderId}/delivered`, { body: {} }))}>I have finished the work</button>}
      {o.role === 'provider' && o.status === 'paid' && o.deliveredAt && <p className="text-sm text-slate-600 dark:text-slate-300">Marked as done. Waiting for the customer to confirm{o.autoReleaseAt ? `. If they say nothing, you are paid automatically on ${when(o.autoReleaseAt)}` : ''}.</p>}
      {o.role === 'customer' && o.status === 'paid' && (<>
        <button className={`${btn} w-full`} disabled={busy} onClick={() => { if (window.confirm('Confirm the work is done and pay the provider?')) act(() => api(`/gigs/orders/${orderId}/confirm`, { body: {} })); }}>Work is done: pay the provider</button>
        {!dispute ? <button className="text-sm text-slate-500 underline" onClick={() => setDispute(true)}>Report a problem</button> : <div className="space-y-2"><textarea className={`${input} min-h-20`} maxLength={300} placeholder="What went wrong?" value={reason} onChange={(e) => setReason(e.target.value)} /><button className={`${btn2} w-full`} disabled={busy || reason.trim().length < 5} onClick={() => act(() => api(`/gigs/orders/${orderId}/dispute`, { body: { reason } }))}>Send to review</button></div>}
        {o.autoReleaseAt && <p className="text-xs text-slate-500">If you do not answer, the provider is paid automatically on {when(o.autoReleaseAt)}.</p>}</>)}
      {o.status === 'completed' && (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-white/5">
          {review ? <><p className="text-sm font-medium">{o.role === 'customer' ? 'Your review' : 'Review from the customer'}</p><Stars value={review.rating} size={18} />{review.comment && <p className="text-sm">{review.comment}</p>}
            {review.reply ? <p className="border-l-2 border-brand-500/40 pl-3 text-sm text-slate-600 dark:text-slate-300"><b>Reply:</b> {review.reply}</p>
              : o.role === 'provider' && <div className="space-y-2"><input className={input} maxLength={300} placeholder="Reply to this review" value={replyText} onChange={(e) => setReplyText(e.target.value)} aria-label="Reply" /><button className={`${btn2} !py-2 text-sm`} disabled={busy || replyText.trim().length < 2} onClick={() => act(() => api(`/reviews/${review.id}/reply`, { body: { text: replyText } }))}>Send reply</button></div>}</>
          : o.role === 'customer' ? <><p className="text-sm font-medium">How did it go? Rate the provider</p><StarInput value={stars} onChange={setStars} /><input className={input} maxLength={300} placeholder="Say a few words (optional, no phone numbers)" value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Review comment" />
            <button className={`${btn} w-full`} disabled={busy || !stars} onClick={() => act(() => api('/reviews', { body: { orderId, rating: stars, comment } }))}>Post review</button></>
          : <p className="text-sm text-slate-500">The customer can leave you a review.</p>}
        </div>)}
      {o.status === 'disputed' && <p className="text-sm text-amber-800 dark:text-amber-200">Under review by VIRAL BOOST. The money is held until we decide.{o.disputeReason ? ` Reason given: ${o.disputeReason}` : ''}</p>}
      {o.resolutionNote && <p className="text-sm text-slate-600 dark:text-slate-300">Decision: {o.resolutionNote}</p>}
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
    </section>
  );
}
