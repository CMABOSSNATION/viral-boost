import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import type { ActionId, Camp, Config } from '../lib/types';
import { btn, btn2, card, holdText, input, when } from '../lib/ui';
import { Badge, Coins, Field, PageTitle, Section, Stat } from '../components/Ui';
import { Plus } from '../components/Icons';
import { appLink, cleanLink } from '../lib/openLink';
import { DirectPaySheet } from '../components/DirectPay';

const ACTION_WORD: Record<ActionId, string> = { view: 'Visits', like: 'Likes', follow: 'Follows', subscribe: 'Subscribes', comment: 'Comments', share: 'Shares', custom: 'Custom tasks' };
const msg = (e: unknown) => (e instanceof ApiError ? e.message : 'Network error');

export default function MyCampaigns() {
  const qc = useQueryClient(); const [note, setNote] = useState(''); const [paying, setPaying] = useState<Camp | null>(null);
  const q = useQuery({ queryKey: ['mine'], queryFn: () => api<{ campaigns: Camp[] }>('/campaigns/mine') });
  const act = async (id: string, what: 'submit' | 'pause' | 'resume' | 'cancel', confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setNote('');
    try { await api(`/campaigns/${id}/${what}`, { body: {} }); qc.invalidateQueries({ queryKey: ['mine'] }); qc.invalidateQueries({ queryKey: ['wallet'] }); }
    catch (e) { setNote(msg(e)); }
  };
  return (
    <div className="space-y-4 px-4">
      <PageTitle title="My campaigns" sub="Promote your links and track what you spend" action={<Link to="/campaigns/new" className={`${btn} !px-4 !py-2.5`}><Plus width="1.1em" height="1.1em" />New</Link>} />
      {note && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{note}</p>}
      {paying && <DirectPaySheet title="Pay for this campaign" subtitle={paying.title} amountUgx={paying.budgetTotal} endpoint="/pay/campaign" body={{ campaignId: paying.id }} invalidate={['mine']} successText="Your payment arrived and the campaign was submitted for review." onClose={() => setPaying(null)}><p className="rounded-xl bg-brand-500/10 p-3 text-sm">You pay the full budget of <b>UGX {paying.budgetTotal.toLocaleString('en-US')}</b> from your phone. It is locked for this campaign and unused money is refunded to your wallet when it ends.</p></DirectPaySheet>}
      {q.data?.campaigns.map((c) => {
        const spent = c.budgetSpent ?? 0, total = c.budgetTotal, pct = Math.min(100, Math.round((spent / total) * 100));
        return (
          <div key={c.id} className={`${card} space-y-2`}>
            <div className="flex items-start justify-between gap-2"><b className="font-display">{c.title}</b><Badge status={c.status}>{c.status.replace('_', ' ')}{c.adminHold ? ' (hold)' : ''}</Badge></div>
            <p className="text-xs text-slate-500">{ACTION_WORD[c.actionType]} · {c.platform} · reward UGX {c.rewardPerCompletion} · ends {c.endsAt ? when(c.endsAt) : '—'}</p>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Budget spent"><div className="h-2 rounded-full bg-boost" style={{ width: pct + '%' }} /></div>
            <p className="text-xs font-medium">{spent} / UGX {total} spent{(c.budgetReserved ?? 0) > 0 ? ` · ${c.budgetReserved} in progress` : ''}</p>
            {c.rejectionReason && <p className="text-xs text-red-700 dark:text-red-400">Reason: {c.rejectionReason}</p>}
            <div className="flex flex-wrap gap-2">
              {c.status === 'draft' && <><Link to={`/campaigns/${c.id}/edit`} className={`${btn2} py-2 text-sm`}>Edit</Link>
                <button className={`${btn} py-2 text-sm`} onClick={() => act(c.id, 'submit', `Submit for review? UGX ${total} will be locked from your wallet. Unused money is refunded when the campaign ends.`)}>Fund & submit</button>
                <button className={`${btn2} py-2 text-sm`} onClick={() => setPaying(c)}>Pay with mobile money</button></>}
              {c.status === 'active' && <button className={`${btn2} py-2 text-sm`} onClick={() => act(c.id, 'pause')}>Pause</button>}
              {c.status === 'paused' && !c.adminHold && <button className={`${btn2} py-2 text-sm`} onClick={() => act(c.id, 'resume')}>Resume</button>}
              {['draft', 'pending_approval', 'active', 'paused'].includes(c.status) && <button className={`${btn2} py-2 text-sm`} onClick={() => act(c.id, 'cancel', 'Cancel this campaign? Unused budget is returned to your wallet.')}>Cancel</button>}
              {c.status !== 'draft' && c.actionType !== 'view' && <Link to={`/campaigns/${c.id}/review`} className={`${btn} py-2 text-sm`}>Review claims</Link>}
              {c.status !== 'draft' && <Link to={`/campaigns/${c.id}/stats`} className={`${btn2} py-2 text-sm`}>Stats</Link>}
            </div>
          </div>
        );
      })}
      {q.isSuccess && q.data.campaigns.length === 0 && <div className={`${card} text-center`}><p className="font-display font-bold">No campaigns yet</p><p className="mt-1 text-sm text-slate-500">Paste a TikTok, YouTube, Instagram, Facebook or X link and get real people to like, follow, comment or share.</p><Link to="/campaigns/new" className={`${btn} mt-4`}>Create your first campaign</Link></div>}
    </div>
  );
}

export function CampaignForm() {
  const { id } = useParams(); const nav = useNavigate(); const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ['cfg'], queryFn: () => api<Config>('/campaign-config') });
  const existing = useQuery({ queryKey: ['camp', id], enabled: !!id, queryFn: () => api<{ campaign: Camp }>(`/campaigns/${id}`) });
  if (cfg.isLoading || (id && existing.isLoading)) return <p className="px-4">Loading…</p>;
  return cfg.data ? <Form key={existing.data?.campaign.id ?? 'new'} cfg={cfg.data} edit={existing.data?.campaign} id={id} onSaved={() => { qc.invalidateQueries({ queryKey: ['mine'] }); nav('/campaigns'); }} /> : null;
}

function Form({ cfg, edit, id, onSaved }: { cfg: Config; edit?: Camp; id?: string; onSaved: () => void }) {
  const [sp] = useSearchParams(); const qp = sp.get('platform') ?? '';
  // Numeric fields are kept as number | '' so a person can clear the box and type a new value.
  const [f, setF] = useState({
    title: edit?.title ?? sp.get('title') ?? '', description: edit?.description ?? '', categoryId: edit?.categoryId ?? cfg.categories[0]?.id ?? '', actionType: (edit?.actionType ?? (qp ? 'like' : 'view')) as ActionId,
    destinationUrl: edit?.destinationUrl ?? sp.get('url') ?? 'https://', countries: (edit?.targetCountries ?? []).join(', '), audienceCategory: edit?.audienceCategory ?? '',
    budgetTotal: (edit?.budgetTotal ?? 5000) as number | '', reward: (edit?.rewardPerCompletion ?? cfg.rates?.custom ?? 100) as number | '', dailyCap: edit?.dailyCap ?? ('' as number | ''),
    startsAt: edit?.startsAt ? edit.startsAt.slice(0, 16) : '', endsAt: edit?.endsAt ? edit.endsAt.slice(0, 16) : '', mediaFileId: edit?.mediaFileId ?? null as string | null,
  });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [up, setUp] = useState(edit?.mediaUrl ?? '');
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const num = (v: number | '') => (v === '' ? 0 : Number(v));
  const def = cfg.actions.find((a) => a.id === f.actionType);
  const isCustomTask = f.actionType === 'custom'; const fixedRate = cfg.rates?.[f.actionType] ?? def?.minReward ?? 1;   // pay per task is set by the admin
  const reward = isCustomTask ? num(f.reward) : fixedRate, budget = num(f.budgetTotal);
  const cost = reward + Math.ceil((reward * cfg.feePercent) / 100); const completions = cost > 0 ? Math.floor(budget / cost) : 0;
  const rewardErr = isCustomTask && (reward < fixedRate || reward > cfg.rewardMax) ? `Enter an amount between UGX ${fixedRate.toLocaleString('en-US')} and UGX ${cfg.rewardMax.toLocaleString('en-US')}.` : '';
  const budgetErr = budget < cfg.minBudget ? `The minimum budget is UGX ${cfg.minBudget}.` : '';

  const upload = async (file: File) => {
    setErr(''); const fd = new FormData(); fd.append('file', file);
    const res = await fetch('/api/files', { method: 'POST', body: fd, credentials: 'same-origin' }); const d = await res.json().catch(() => ({}));
    if (!res.ok) return setErr(d.error ?? 'Upload failed');
    set('mediaFileId', d.id); setUp(d.url);
  };
  const save = async () => {
    setErr(''); setBusy(true);
    const body = {
      title: f.title, description: f.description, categoryId: f.categoryId, actionType: f.actionType, destinationUrl: cleanLink(f.destinationUrl),
      mediaFileId: f.mediaFileId, targetCountries: f.countries.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean), audienceCategory: f.audienceCategory || null,
      budgetTotal: budget, rewardPerCompletion: isCustomTask ? reward : undefined, dailyCap: f.dailyCap === '' ? null : Number(f.dailyCap),
      startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : undefined, endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : undefined,
    };
    try { await api(id ? `/campaigns/${id}` : '/campaigns', { method: id ? 'PATCH' : 'POST', body }); onSaved(); } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const custom = f.actionType === 'custom';
  const linkLabel = custom ? 'Link members need (page, form, app store or chat)' : def?.needs === 'profile' ? 'Profile or channel link' : def?.needs === 'content' ? 'Video or post link' : 'Link to promote';
  const linkHint = def?.needs === 'profile' ? 'TikTok, Instagram, Facebook, X or YouTube' : def?.needs === 'content' ? 'TikTok, YouTube, Spotify, Instagram, Facebook or X' : 'Any public page, video, post or Spotify song';
  return (
    <div className="space-y-4 px-4">
      <PageTitle title={id ? 'Edit campaign' : 'New campaign'} sub="Tell people what to do and how much you will pay them" />

      <Section title="Basics">
        <Field label="Title"><input className={input} value={f.title} maxLength={80} placeholder="e.g. Watch my new music video" onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label={custom ? 'Instructions for members' : 'Description'} hint={custom ? `Say exactly what to do and what proof you need. ${f.description.length}/500` : `${f.description.length}/500`}><textarea className={input} rows={custom ? 5 : 3} maxLength={500} placeholder={custom ? 'e.g. Install the app, open it, and type the name shown on the first screen.' : 'What is it, and why should people care?'} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
      </Section>

      <Section title="What to promote">
        <Field label="Category"><select className={input} value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}>{cfg.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="What should people do?"><select className={input} value={f.actionType} onChange={(e) => { const a = e.target.value as ActionId; const d = cfg.actions.find((x) => x.id === a); setF((p) => ({ ...p, actionType: a, reward: Math.max(num(p.reward), cfg.rates?.[a] ?? d?.minReward ?? 1) })); }}>
          {cfg.actions.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Field>
        <Field label={linkLabel} hint={linkHint}><input className={input} type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={f.destinationUrl} onChange={(e) => set('destinationUrl', e.target.value)} onBlur={() => set('destinationUrl', cleanLink(f.destinationUrl))} /></Field>
        {cfg.uploadsEnabled && <Field label="Image or short video (optional)"><input type="file" accept="image/*,video/mp4" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500/10 file:px-3 file:py-2 file:font-semibold file:text-brand-600 dark:file:text-brand-400" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          {up && (up.includes('mp4') ? null : <img src={up} alt="" className="mt-2 h-24 rounded-xl" />)}</Field>}
      </Section>

      <Section title="Budget" desc="You pay from your wallet, and only when you submit.">
        <div className="grid grid-cols-2 gap-3">
          {isCustomTask
            ? <Field label="Pay per person (UGX)" hint={`UGX ${fixedRate.toLocaleString('en-US')} to ${cfg.rewardMax.toLocaleString('en-US')}`} error={rewardErr}><input type="number" inputMode="numeric" min={fixedRate} max={cfg.rewardMax} className={input} value={f.reward} onChange={(e) => set('reward', e.target.value === '' ? '' : Number(e.target.value))} /></Field>
            : <div><p className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">Pay per person</p><p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 font-bold tabular-nums dark:border-white/10 dark:bg-white/5">UGX {fixedRate.toLocaleString('en-US')}</p><p className="mt-1.5 text-xs text-slate-500">Set by Viral Boost for this type of task</p></div>}
          <Field label="Total budget" hint={`Minimum UGX ${cfg.minBudget}`} error={budgetErr}><input type="number" inputMode="numeric" min={cfg.minBudget} className={input} value={f.budgetTotal} onChange={(e) => set('budgetTotal', e.target.value === '' ? '' : Number(e.target.value))} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-brand-500/10 p-3.5">
          <div><p className="text-xs font-medium text-slate-500">Cost per approved {def?.label.toLowerCase() ?? 'action'}</p><p className="mt-1"><Coins>{cost}</Coins></p><p className="mt-1 text-xs text-slate-500">UGX {reward.toLocaleString('en-US')} to the member + UGX {(cost - reward).toLocaleString('en-US')} fee</p></div>
          <div><p className="text-xs font-medium text-slate-500">Your budget covers about</p><p className="mt-1 font-display text-2xl font-extrabold tabular-nums">{completions.toLocaleString('en-US')}</p><p className="text-xs text-slate-500">completions</p></div>
        </div>
      </Section>

      <Section title="Targeting and schedule" desc="All optional. Leave blank to reach everyone, starting now.">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Max per day"><input type="number" inputMode="numeric" className={input} value={f.dailyCap} onChange={(e) => set('dailyCap', e.target.value === '' ? '' : Number(e.target.value))} /></Field>
          <Field label="Audience note"><input className={input} value={f.audienceCategory} maxLength={40} onChange={(e) => set('audienceCategory', e.target.value)} /></Field>
        </div>
        <Field label="Target countries" hint="Country codes, separated by commas. Blank means everywhere."><input className={input} placeholder="UG, KE, TZ" autoCapitalize="characters" value={f.countries} onChange={(e) => set('countries', e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Starts"><input type="datetime-local" className={input} value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} /></Field>
          <Field label="Ends" hint="Defaults to 30 days"><input type="datetime-local" className={input} value={f.endsAt} onChange={(e) => set('endsAt', e.target.value)} /></Field>
        </div>
      </Section>

      <p className="px-1 text-xs leading-relaxed text-slate-500">Real members do the action with their own accounts, and are paid automatically the moment they submit, so you have nothing to approve. {cfg.reviewHoldHours > 0 && <>(You can review claims for {holdText(cfg.reviewHoldHours)} before they are paid.) </>}Results depend on real people; nothing is guaranteed. TikTok, YouTube, Instagram, Facebook and X are not affiliated with VIRAL BOOST, and their own rules about promoting accounts apply to you.</p>
      {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
      <button className={`${btn} w-full !py-3.5`} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save draft'}</button>
    </div>
  );
}

export function CampaignStats() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['stats', id], queryFn: () => api<any>(`/campaigns/${id}/analytics`) });
  const t = q.data?.totals;
  return (
    <div className="space-y-3 px-4">
      <Link to="/campaigns" className="inline-block text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400">‹ Back</Link><h1 className="font-display text-2xl font-extrabold">Campaign stats</h1>
      {t && <div className="grid grid-cols-2 gap-2"><Stat k="Views in VIRAL BOOST" v={t.impressions} /><Stat k="Unique visitors" v={t.visitors} /><Stat k="Click-throughs" v={t.clicks} /><Stat k="Approved completions" v={t.completions} /><Stat k="Spend (UGX)" v={t.spend} /></div>}
      {q.data && <p className="text-xs text-slate-500">{q.data.note} Data quality: {q.data.dataQuality}.</p>}
      {q.data?.days.map((d: any) => <div key={d.day} className="flex justify-between border-b border-slate-200 py-1 text-sm dark:border-slate-800"><span>{d.day}</span><span>{d.impressions} views · {d.clicks} clicks · {d.completions} done · UGX {d.spend}</span></div>)}
    </div>
  );
}

interface Sub { id: string; status: string; username: string; proofText: string | null; screenshotUrl: string | null; submittedAt: string; reviewDueAt: string | null; rejectReason: string | null }
export function CampaignReview() {
  const { id } = useParams(); const qc = useQueryClient(); const [note, setNote] = useState(''); const [tab, setTab] = useState<'submitted' | 'decided'>('submitted');
  const camp = useQuery({ queryKey: ['camp', id], queryFn: () => api<{ campaign: Camp }>(`/campaigns/${id}`) });
  const q = useQuery({ queryKey: ['subs', id, tab], queryFn: () => api<{ submissions: Sub[] }>(`/campaigns/${id}/submissions?status=${tab}`) });
  const done = () => { qc.invalidateQueries({ queryKey: ['subs', id] }); qc.invalidateQueries({ queryKey: ['mine'] }); };
  const approve = async (sid: string) => { setNote(''); try { await api(`/submissions/${sid}/approve`, { body: {} }); done(); } catch (e) { setNote(msg(e)); done(); } };
  const reject = async (sid: string) => {
    const reason = window.prompt('Why are you rejecting this? The member will see your reason.'); if (!reason) return;
    setNote(''); try { await api(`/submissions/${sid}/reject`, { body: { reason } }); done(); } catch (e) { setNote(msg(e)); done(); }
  };
  const c = camp.data?.campaign; const act = c ? ACTION_WORD[c.actionType].toLowerCase() : 'claims';
  return (
    <div className="space-y-3 px-4">
      <Link to="/campaigns" className="inline-block text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400">‹ Back</Link><h1 className="font-display text-2xl font-extrabold">Review {act}</h1>
      {c && <p className="text-sm text-slate-600 dark:text-slate-300">{c.title}. <a className="underline" href={appLink(c.destinationUrl ?? "", c.platform).href} {...(appLink(c.destinationUrl ?? "", c.platform).external ? { target: '_blank' } : {})} rel="noopener noreferrer nofollow">Open on {c.platform}</a> to check each claim on your own account: look at your {c.actionType === 'follow' || c.actionType === 'subscribe' ? 'followers' : c.actionType === 'comment' ? 'comments' : c.actionType === 'like' ? 'likes' : 'shares'}, then approve or reject. Unreviewed claims are paid automatically when their timer ends.</p>}
      <div className="flex gap-2"><button className={tab === 'submitted' ? btn : btn2} onClick={() => setTab('submitted')}>Waiting</button><button className={tab === 'decided' ? btn : btn2} onClick={() => setTab('decided')}>Decided</button></div>
      {note && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{note}</p>}
      {q.data?.submissions.map((s) => (
        <div key={s.id} className={`${card} space-y-2`}>
          <p className="text-sm"><b>@{s.username}</b> on VIRAL BOOST{s.proofText ? <> says: <span className="break-words font-medium">{s.proofText}</span></> : ' confirms they did it.'}</p>
          {s.screenshotUrl && <a href={s.screenshotUrl} target="_blank" rel="noopener noreferrer"><img src={s.screenshotUrl} alt="Member's screenshot" loading="lazy" className="max-h-48 rounded-lg" /></a>}
          <p className="text-xs text-slate-500">{when(s.submittedAt)}{s.status === 'submitted' && s.reviewDueAt ? ` · auto-approved ${when(s.reviewDueAt)}` : ` · ${s.status === 'verified' ? 'approved' : 'rejected'}${s.rejectReason ? ': ' + s.rejectReason : ''}`}</p>
          {s.status === 'submitted' && <div className="flex gap-2"><button className={`${btn} flex-1 py-2 text-sm`} onClick={() => approve(s.id)}>Approve</button><button className={`${btn2} flex-1 py-2 text-sm`} onClick={() => reject(s.id)}>Reject</button></div>}
        </div>))}
      {q.isSuccess && q.data.submissions.length === 0 && <p className="text-sm text-slate-500">{tab === 'submitted' ? 'Nothing waiting for review.' : 'No decided claims yet.'}</p>}
    </div>
  );
}
