import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, card, input } from '../lib/ui';

/** Post a casting call. Posts by approved artists go live at once; others are checked by an admin first. */
export default function CastingNew() {
  const nav = useNavigate();
  const meta = useQuery({ queryKey: ['casting-meta'], staleTime: 3600_000, queryFn: () => api<{ kinds: { id: string; label: string }[] }>('/casting/meta') });
  const [kind, setKind] = useState('dancer'); const [title, setTitle] = useState(''); const [description, setDescription] = useState(''); const [location, setLocation] = useState('');
  const [payType, setPayType] = useState('paid'); const [payUgx, setPayUgx] = useState<number | ''>(''); const [deadline, setDeadline] = useState(''); const [ack, setAck] = useState(false);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState<null | boolean>(null);
  const submit = async () => {
    setErr(''); setBusy(true);
    try { const r = await api<{ live: boolean }>('/casting', { body: { kind, title, description, location, payType, payUgx: payType === 'paid' ? payUgx || null : null, deadline: deadline || null } }); setDone(r.live); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  if (done !== null) return <div className={`${card} space-y-3 text-center`}><p className="font-display text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{done ? 'Your post is live' : 'Sent for approval'}</p><p className="text-sm text-slate-600 dark:text-slate-300">{done ? 'People can apply now. You will be notified of each application.' : 'We check new posters before they go live, usually within a day. You will be notified.'}</p><button className={btn} onClick={() => nav('/my-casting')}>My casting posts</button></div>;
  return (
    <div className={`${card} space-y-4`}>
      <h1 className="font-display text-xl font-extrabold">Post a casting call</h1>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Who are you looking for?</span><select className={input} value={kind} onChange={(e) => setKind(e.target.value)}>{meta.data?.kinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Title</span><input className={input} maxLength={80} placeholder="Six dancers for a music video" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Details</span><textarea className={`${input} min-h-32`} maxLength={1000} placeholder="What the role is, what you need, dates and times. Do not write phone numbers or links: people apply here and you will see their numbers." value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Where</span><input className={input} maxLength={60} placeholder="Entebbe" value={location} onChange={(e) => setLocation(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="mb-1.5 block text-sm font-medium">Pay</span><select className={input} value={payType} onChange={(e) => setPayType(e.target.value)}><option value="paid">Paid</option><option value="negotiable">Negotiable</option><option value="unpaid">Unpaid</option></select></label>
        {payType === 'paid' && <label className="block"><span className="mb-1.5 block text-sm font-medium">Amount (UGX)</span><input className={input} type="number" inputMode="numeric" min={500} value={payUgx} onChange={(e) => setPayUgx(e.target.value === '' ? '' : Math.floor(Number(e.target.value)))} /></label>}
      </div>
      <label className="block"><span className="mb-1.5 block text-sm font-medium">Apply by (optional)</span><input className={input} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>I confirm this is a real opportunity. I will not ask anyone to pay or send money, and it is not an adult role.</span></label>
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
      <button className={`${btn} w-full`} disabled={busy || !ack} onClick={submit}>{busy ? 'Posting…' : 'Post it'}</button>
      <p className="text-center text-xs text-slate-500"><Link to="/my-casting" className="underline">My casting posts</Link></p>
    </div>
  );
}
