import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { rememberNext } from '../../lib/next';
import { btn, btn2, card, input, when } from '../../lib/ui';
import { useSeo } from '../../seo/useSeo';
import { ShareButton } from '../../components/ShareButton';
import { payText, type CastPost } from './PublicCasting';

type Detail = CastPost & { open: boolean; mine: boolean; applied: boolean; status: string; rejectReason: string | null };

export default function PublicCastingPost() {
  const { id = '' } = useParams(); const me = useMe().data; const qc = useQueryClient();
  const q = useQuery({ queryKey: ['casting-post', id], queryFn: () => api<Detail>(`/casting/${id}`), retry: false });
  const p = q.data;
  useSeo(`/casting/${id}`, p ? { title: `${p.title} (${p.location})`, description: `${p.kindLabel} wanted in ${p.location}. ${payText(p)}. ${p.description.slice(0, 120)}` } : { title: 'Casting post', noindex: true });
  const [msg, setMsg] = useState(''); const [phone, setPhone] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [note, setNote] = useState('');
  if (q.isLoading) return <main className="wrap max-w-lg py-16 text-sm text-slate-500">Loading…</main>;
  if (!p) return <main className="wrap max-w-lg space-y-4 py-16 text-center"><h1 className="font-display text-2xl font-extrabold">This post is closed</h1><p className="text-slate-500">It may have been filled or has expired.</p><Link to="/casting" className={btn}>See open calls</Link></main>;
  const send = async () => {
    setErr(''); setBusy(true);
    try { await api(`/casting/${id}/apply`, { body: { message: msg, phone } }); setNote('Application sent. The poster will contact you on the number you gave.'); qc.invalidateQueries({ queryKey: ['casting-post', id] }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  const report = async () => { if (!window.confirm('Report this post as a scam or not allowed?')) return; try { await api(`/casting/${id}/report`, { body: { reason: 'reported by a member' } }); setNote('Thank you. We will review it.'); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not report'); } };
  return (
    <main className="wrap max-w-lg space-y-4 py-8">
      <p><Link to="/casting" className="text-sm font-semibold text-brand-600 underline dark:text-brand-400">All casting calls</Link></p>
      <header><span className="rounded-full bg-brand-500/10 px-2.5 py-0.5 text-xs font-semibold text-brand-700 dark:text-brand-400">{p.kindLabel}</span><h1 className="mt-2 font-display text-2xl font-extrabold leading-snug">{p.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{p.location} · {payText(p)} · {p.deadline ? `Apply by ${p.deadline}` : `Posted ${when(p.createdAt)}`}{p.poster ? ` · by ${p.poster}` : ''}</p></header>
      {!p.open && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{p.status === 'pending' ? 'Waiting for approval. It is not public yet.' : p.status === 'rejected' ? `Not approved: ${p.rejectReason ?? ''}` : 'This post is closed.'}</p>}
      <p className="whitespace-pre-line text-slate-700 dark:text-slate-200">{p.description}</p>
      <ShareButton path={`/casting/${p.id}`} title={p.title} text={`${p.kindLabel} wanted in ${p.location}`} />
      {p.open && !p.mine && (
        <section className={`${card} space-y-3`} aria-labelledby="apply">
          <h2 id="apply" className="font-display text-lg font-extrabold">Apply</h2>
          {!me ? <><p className="text-sm text-slate-600 dark:text-slate-300">Create a free account to apply. Your phone number is shown only to the person who posted.</p><Link to="/register" onClick={() => rememberNext(`/casting/${id}`)} className={`${btn} w-full`}>Create a free account</Link><Link to="/login" onClick={() => rememberNext(`/casting/${id}`)} className={`${btn2} w-full`}>Sign in</Link></>
            : p.applied || note.startsWith('Application') ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{note || 'You have applied to this post.'}</p>
            : <>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">About you</span><textarea className={`${input} min-h-24`} maxLength={300} placeholder="Your experience, age range, and why you are right for this role" value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
              <label className="block"><span className="mb-1.5 block text-sm font-medium">Your phone number</span><input className={input} inputMode="tel" placeholder="0771234567" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
              {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
              <button className={`${btn} w-full`} disabled={busy || msg.trim().length < 10 || phone.replace(/\D/g, '').length < 9} onClick={send}>{busy ? 'Sending…' : 'Send application'}</button>
              <p className="text-xs text-slate-500">Never pay anyone to be considered. Real casting is free. If someone asks for money, use Report below.</p></>}
        </section>)}
      {p.mine && <p className="text-sm"><Link to="/my-casting" className="font-semibold underline">See applicants in My casting posts</Link></p>}
      {note && !p.open && <p className="text-sm text-slate-500">{note}</p>}
      {me && p.open && !p.mine && <button className="text-xs text-slate-500 underline" onClick={report}>Report this post</button>}
    </main>
  );
}
