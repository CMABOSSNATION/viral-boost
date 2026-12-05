import { useCallback, useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import type { ActionId, Camp, Config, Task } from '../lib/types';
import { Embed } from '../components/Embed';
import { btn, btn2, card, holdText, input, when } from '../lib/ui';
import { Turnstile } from '../components/Turnstile';
import { appLink } from '../lib/openLink';

const VERB: Record<ActionId, string> = { view: 'Watch', like: 'Like', follow: 'Follow', subscribe: 'Subscribe', comment: 'Comment', share: 'Share', custom: 'Do the task' };
const PLAT: Record<string, string> = { tiktok: 'TikTok', youtube: 'YouTube', spotify: 'Spotify', instagram: 'Instagram', facebook: 'Facebook', x: 'X', website: 'a website', other: 'the web' };

export default function Discover() {
  const cfg = useQuery({ queryKey: ['cfg'], queryFn: () => api<Config>('/campaign-config') });
  const [category, setCategory] = useState(''); const [platform, setPlatform] = useState(''); const [qIn, setQIn] = useState(''); const [q, setQ] = useState('');
  const [sel, setSel] = useState<Camp | null>(null); const [resume, setResume] = useState<{ id: string; title: string } | null>(null);
  const list = useInfiniteQuery({
    queryKey: ['discover', category, platform, q], initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<{ campaigns: Camp[]; nextCursor: string | null }>(
      `/campaigns?limit=12${category ? `&category=${category}` : ''}${platform ? `&platform=${platform}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  const open = useQuery({ queryKey: ['open-tasks'], queryFn: () => api<{ participations: { id: string; title: string; reward_per_completion: number }[] }>('/participations/mine') });
  const items = list.data?.pages.flatMap((p) => p.campaigns) ?? [];
  return (
    <div className="space-y-3 px-4">
      <h1 className="text-xl font-semibold">Discover</h1>
      {open.data?.participations.map((p) => (
        <button key={p.id} onClick={() => setResume({ id: p.id, title: p.title })} className={`${card} w-full border-brand-500 text-left`}>
          <b>Continue: {p.title}</b><span className="block text-sm text-slate-500">You have an open task worth UGX {p.reward_per_completion}</span>
        </button>
      ))}
      <MySubmissions />
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setQ(qIn.trim()); }}>
        <input aria-label="Search campaigns" className={input} placeholder="Search campaigns" value={qIn} onChange={(e) => setQIn(e.target.value)} />
        <button className={btn}>Go</button>
      </form>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="Category" className={input} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{cfg.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select aria-label="Platform" className={input} value={platform} onChange={(e) => setPlatform(e.target.value)}><option value="">All platforms</option>{cfg.data?.platforms.map((p) => <option key={p}>{p}</option>)}</select>
      </div>
      {items.map((c) => (
        <button key={c.id} onClick={() => setSel(c)} className={`${card} block w-full !p-0 overflow-hidden text-left`}>
          {c.mediaUrl && <img src={c.mediaUrl} alt="" loading="lazy" className="h-36 w-full object-cover" />}
          <span className="block space-y-1 p-4">
            <span className="flex items-center justify-between"><b>{c.title}</b><span className="rounded-full bg-brand-500/10 px-3 py-1 text-sm font-semibold text-brand-600">+UGX {c.rewardPerCompletion}</span></span>
            <span className="block line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{c.description}</span>
            <span className="block text-xs text-slate-500"><b>{VERB[c.actionType]}</b> on {PLAT[c.platform] ?? c.platform} · by {c.advertiser} · UGX {c.remaining} budget left{c.endsAt ? ` · ends ${when(c.endsAt)}` : ''}</span>
          </span>
        </button>
      ))}
      {list.isSuccess && items.length === 0 && <p className="text-sm text-slate-500">No campaigns match right now. Check back soon.</p>}
      {list.hasNextPage && <button className={`${btn2} w-full`} onClick={() => list.fetchNextPage()}>Load more</button>}
      {sel && <CampaignSheet camp={sel} cfg={cfg.data} onClose={() => setSel(null)} />}
      {resume && <ResumeSheet id={resume.id} title={resume.title} onClose={() => setResume(null)} />}
    </div>
  );
}

function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/50" onClick={onClose}>
      <div className="mx-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

function CampaignSheet({ camp, cfg, onClose }: { camp: Camp; cfg?: Config; onClose: () => void }) {
  const [task, setTask] = useState<Task | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [ts, setTs] = useState(''); const [tsKey, setTsKey] = useState(0); const [reported, setReported] = useState(false);
  const onToken = useCallback((t: string) => setTs(t), []);
  const start = async () => {
    setErr(''); setBusy(true);
    try { setTask(await api<Task>(`/campaigns/${camp.id}/start`, { body: { turnstileToken: ts || undefined } })); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); setTsKey((k) => k + 1); setTs(''); } finally { setBusy(false); }
  };
  const report = async () => {
    const reason = window.prompt('What is wrong with this campaign?'); if (!reason) return;
    try { await api(`/campaigns/${camp.id}/report`, { body: { reason } }); setReported(true); } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error'); }
  };
  return (
    <Sheet onClose={onClose}>
      {task ? <TaskRunner task={{ ...task, title: camp.title, reward: camp.rewardPerCompletion, actionType: camp.actionType, description: camp.description, platform: camp.platform, embedUrl: camp.embedUrl, targetHandle: camp.targetHandle }} onClose={onClose} /> : (
        <div className="space-y-3">
          <Embed url={camp.embedUrl} platform={camp.platform} title={camp.title} />
          {!camp.embedUrl && camp.mediaUrl && <img src={camp.mediaUrl} alt="" className="max-h-52 w-full rounded-xl object-cover" />}
          <h2 className="text-lg font-semibold">{camp.title}</h2>
          <p className="text-sm">{camp.description}</p>
          <p className="text-xs text-slate-500">{camp.category} · {PLAT[camp.platform] ?? camp.platform} · by {camp.advertiser}</p>
          <div className="rounded-xl bg-brand-500/10 p-3 text-sm">
            <b>{VERB[camp.actionType]}{camp.targetHandle ? ` @${camp.targetHandle}` : ''}</b> on {PLAT[camp.platform] ?? camp.platform} and earn <b>UGX {camp.rewardPerCompletion}</b>.
            <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">
              {camp.actionType === 'view'
                ? `Open it, look properly for ${camp.minSeconds} seconds, then claim.`
                : `Do it with your own account (VIRAL BOOST never acts for you). ${(cfg?.reviewHoldHours ?? 0) <= 0 ? 'You are paid the moment you submit.' : `The advertiser checks your claim and pays you within ${holdText(cfg?.reviewHoldHours ?? 0)}.`} Fake claims can get your account restricted.`}
            </span>
          </div>
          {cfg?.turnstile && <Turnstile key={tsKey} onToken={onToken} />}
          {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
          <button className={`${btn} w-full`} disabled={busy || (!!cfg?.turnstile && !ts)} onClick={start}>{busy ? 'Starting…' : 'Start task'}</button>
          <div className="flex gap-2"><button className={`${btn2} flex-1`} onClick={onClose}>Close</button>
            <button className={`${btn2} flex-1`} disabled={reported} onClick={report}>{reported ? 'Reported' : 'Report'}</button></div>
        </div>
      )}
    </Sheet>
  );
}

function ResumeSheet({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const [task, setTask] = useState<Task | null>(null); const [err, setErr] = useState('');
  useEffect(() => { api<Task>(`/participations/${id}/resume`, { body: {} }).then(setTask).catch((e) => setErr(e instanceof ApiError ? e.message : 'Network error')); }, [id]);
  return <Sheet onClose={onClose}>{task ? <TaskRunner task={{ ...task, title }} onClose={onClose} /> : <p>{err || 'Loading…'}</p>}</Sheet>;
}

function TaskRunner({ task, onClose }: { task: Task; onClose: () => void }) {
  const qc = useQueryClient();
  const [readyAt, setReadyAt] = useState(Date.parse(task.startedAt) + task.minSeconds * 1000);
  const [now, setNow] = useState(Date.now()); const [opened, setOpened] = useState(false);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [reward, setReward] = useState<number | null>(null);
  const [ts, setTs] = useState(''); const [tsKey, setTsKey] = useState(0); const onToken = useCallback((t: string) => setTs(t), []);
  const cfg = useQuery({ queryKey: ['cfg'], queryFn: () => api<Config>('/campaign-config') });
  const act: ActionId = task.actionType ?? 'view'; const def = cfg.data?.actions.find((a) => a.id === act);
  const [confirm, setConfirm] = useState(false); const [text, setText] = useState(''); const [shot, setShot] = useState<string | null>(null); const [pending, setPending] = useState<string | null>(null);
  // Watch / listen tasks on YouTube and Spotify play right here. The clock only runs while this page is on screen.
  const inSite = act === 'view' && ['youtube', 'spotify'].includes(task.platform ?? '') && !!task.embedUrl;
  const [attn, setAttn] = useState(0);
  useEffect(() => { if (inSite) setOpened(true); }, [inSite]);
  useEffect(() => {
    if (!inSite) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') setAttn((a) => a + 1); }, 1000);
    return () => clearInterval(t);
  }, [inSite]);
  const ytAuto = task.platform === 'youtube' && !!cfg.data?.youtubeVerify && ['like', 'subscribe', 'comment'].includes(act);   // checked by Google, no screenshot needed
  const needShot = !!cfg.data?.uploadsEnabled && act !== 'view' && !ytAuto;
  const proofOk = (!needShot || !!shot) && (!def || def.proof === 'none' || (def.proof === 'confirm' && confirm) || (def.proof === 'handle' && text.trim().length >= 2) || (def.proof === 'text' && text.trim().length >= 3));
  const upload = async (file: File) => {
    const fd = new FormData(); fd.append('file', file);
    const res = await fetch('/api/files', { method: 'POST', body: fd, credentials: 'same-origin' }); const d = await res.json().catch(() => ({}));
    if (!res.ok) return setErr(d.error ?? 'Upload failed'); setShot(d.id);
  };
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, []);
  const left = Math.max(0, Math.ceil((readyAt - now) / 1000), inSite ? Math.max(0, task.minSeconds - attn) : 0);
  const claim = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await api<{ reward: number; pending?: boolean; dueAt?: string }>(`/participations/${task.participationId}/complete`,
        { body: { token: task.token, turnstileToken: ts || undefined, confirm: confirm || undefined, proofText: text.trim() || undefined, proofFileId: shot } });
      if (r.pending) setPending(r.dueAt ?? ''); else setReward(r.reward);
      qc.invalidateQueries({ queryKey: ['history'] }); qc.invalidateQueries({ queryKey: ['wallet'] }); qc.invalidateQueries({ queryKey: ['discover'] }); qc.invalidateQueries({ queryKey: ['open-tasks'] }); qc.invalidateQueries({ queryKey: ['notifications'] });
    } catch (e) {
      if (e instanceof ApiError && /Keep exploring/.test(e.message)) setReadyAt(Date.now() + 5000);      // server clock is the authority
      setErr(e instanceof ApiError ? e.message : 'Network error'); setTsKey((k) => k + 1); setTs('');
    } finally { setBusy(false); }
  };
  if (pending !== null) return (<div className="space-y-3"><p className="text-lg font-semibold text-green-700 dark:text-green-400">Submitted for review.</p><p className="text-sm">Your UGX {task.reward} is paid when the advertiser approves it{pending ? ` (automatically by ${when(pending)} if they do not respond)` : ''}. Track it under My submissions.</p><button className={`${btn} w-full`} onClick={onClose}>Done</button></div>);
  if (reward !== null) return (<div className="space-y-3"><p className="text-lg font-semibold text-green-700 dark:text-green-400">+UGX {reward} added to your wallet.</p><button className={`${btn} w-full`} onClick={onClose}>Done</button></div>);
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">{task.title}</h2>
      {act === 'custom' && task.description && <div className="rounded-xl bg-brand-500/10 p-3 text-sm"><p className="mb-1 text-xs font-semibold">What to do</p><p className="whitespace-pre-wrap break-words">{task.description}</p></div>}
      <Embed url={task.embedUrl} platform={task.platform ?? ''} title={task.title ?? ''} />
      {inSite && <p className="rounded-xl bg-brand-500/10 p-3 text-sm">Press <b>play</b> above and keep it playing. Your reward unlocks in <b>{left}s</b>. The timer pauses if you leave this page.</p>}
      {!inSite && <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Tap <b>{act === 'custom' ? 'Open the link' : `Open on ${PLAT[task.platform ?? ''] ?? 'the site'}`}</b> {act === 'custom' ? 'and follow the instructions' : act === 'like' ? 'and like it' : act === 'follow' || act === 'subscribe' ? `and ${act}${task.targetHandle ? ' @' + task.targetHandle : ''}` : act === 'comment' ? 'and write your own comment' : act === 'share' ? 'and share it' : 'and look properly'}.</li>
        <li>Come back here{def && def.proof !== 'none' ? ' and fill in the proof below' : ''}.</li><li>Claim your reward.</li>
      </ol>}
      {!inSite && <a href={appLink(task.destinationUrl, task.platform).href} {...(appLink(task.destinationUrl, task.platform).external ? { target: '_blank' } : {})} rel="noopener noreferrer nofollow" onClick={() => setOpened(true)} className={`${btn} block text-center`}>{act === 'custom' ? 'Open the link' : `Open on ${PLAT[task.platform ?? ''] ?? 'the site'}`}</a>}
      {def?.proof === 'confirm' && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I really did this with my own account.</label>}
      {def?.proof === 'handle' && <label className="block text-xs">Your username on {PLAT[task.platform ?? ''] ?? 'that platform'}<input className={input} value={text} maxLength={41} placeholder="@yourname" onChange={(e) => setText(e.target.value)} /></label>}
      {def?.proof === 'text' && <label className="block text-xs">{act === 'custom' ? 'What did you do? Write a short note or paste your answer' : 'Paste the exact comment you posted'}<textarea className={input} rows={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></label>}
      {needShot && <label className="block text-xs font-medium">Screenshot showing you did it (required)<input type="file" accept="image/*" className="mt-1 block w-full text-sm" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />{shot && <span className="mt-1 block font-semibold text-emerald-600">Screenshot attached</span>}</label>}
      {ytAuto && <p className="rounded-xl bg-brand-500/10 p-3 text-xs">We check this on YouTube for you, so no screenshot is needed. Connect your YouTube account first in <a href="/social" className="font-semibold underline">Social accounts</a>.</p>}
      {cfg.data?.turnstile && <Turnstile key={tsKey} onToken={onToken} />}
      {err && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{err}</p>}
      <button className={`${btn2} w-full`} disabled={busy || !opened || left > 0 || !proofOk || (!!cfg.data?.turnstile && !ts)} onClick={claim}>
        {!opened ? 'Open it first' : left > 0 ? `Claim available in ${left}s` : busy ? 'Checking…' : def && def.proof !== 'none' ? `Submit for UGX ${task.reward ?? ''}` : `Claim UGX ${task.reward ?? ''}`}
      </button>
      <button className="w-full text-sm underline" onClick={onClose}>Finish later (task stays open for a limited time)</button>
    </div>
  );
}

function MySubmissions() {
  const qc = useQueryClient(); const [note, setNote] = useState('');
  const h = useQuery({ queryKey: ['history'], queryFn: () => api<{ items: { id: string; status: string; title: string; actionType: ActionId; platform: string; reward: number; reviewDueAt: string | null; rejectReason: string | null; canDispute: boolean; disputed: boolean }[] }>('/participations/history') });
  const items = h.data?.items ?? [];
  if (items.length === 0) return null;
  const dispute = async (id: string) => { setNote(''); try { await api(`/participations/${id}/dispute`, { body: {} }); qc.invalidateQueries({ queryKey: ['history'] }); } catch (e) { setNote(e instanceof ApiError ? e.message : 'Network error'); } };
  const tone: Record<string, string> = { submitted: 'bg-amber-100 text-amber-800', verified: 'bg-green-100 text-green-800', rejected: 'bg-red-100 text-red-800' };
  const label: Record<string, string> = { submitted: 'Waiting for review', verified: 'Paid', rejected: 'Not approved' };
  return (
    <details className={card}>
      <summary className="cursor-pointer font-medium">My submissions ({items.filter((i) => i.status === 'submitted').length} waiting)</summary>
      {note && <p className="mt-2 text-sm text-red-700" role="alert">{note}</p>}
      <ul className="mt-2 space-y-2">
        {items.map((i) => (
          <li key={i.id} className="border-t border-slate-200 pt-2 text-sm dark:border-slate-800">
            <span className="flex items-start justify-between gap-2"><span>{VERB[i.actionType]}: {i.title}</span><span className={`shrink-0 rounded px-2 text-xs leading-6 ${tone[i.status] ?? ''}`}>{label[i.status]}</span></span>
            <span className="block text-xs text-slate-500">UGX {i.reward}{i.status === 'submitted' && i.reviewDueAt ? ` · paid automatically by ${when(i.reviewDueAt)} if not reviewed` : ''}</span>
            {i.rejectReason && <span className="block text-xs text-red-700 dark:text-red-400">Reason: {i.rejectReason}</span>}
            {i.canDispute && <button className="mt-1 text-xs underline" onClick={() => dispute(i.id)}>Dispute this rejection</button>}
            {i.disputed && <span className="block text-xs text-slate-500">Dispute sent to our team.</span>}
          </li>))}
      </ul>
    </details>
  );
}
