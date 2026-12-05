import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { btn, btn2, card, input } from '../lib/ui';

interface Item { id: string; title: string; description: string; kind: string; questionCount: number; minSeconds: number; reward: number; inProgress: boolean }
interface Q { id: string; type: 'single' | 'multi' | 'scale' | 'text' | 'attention'; text: string; required: boolean; options?: string[] }
interface Detail { id: string; title: string; description: string; kind: string; minSeconds: number; status: string; startedAt: string | null; questions: Q[] | null }
const msg = (e: unknown) => (e instanceof ApiError ? e.message : 'Network error');

export default function Surveys() {
  const q = useQuery({ queryKey: ['surveys'], queryFn: () => api<{ surveys: Item[] }>('/surveys') });
  return (
    <div className="space-y-3 px-4">
      <h1 className="text-xl font-semibold">Surveys and research</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">Share your honest opinion and earn money. Answers that fail our quality checks are not rewarded.</p>
      {q.data?.surveys.map((s) => (
        <Link key={s.id} to={`/surveys/${s.id}`} className={`${card} block space-y-1`}>
          <span className="flex items-start justify-between gap-2"><b>{s.title}</b><span className="shrink-0 rounded-full bg-brand-500/10 px-3 py-1 text-sm font-semibold text-brand-600">+UGX {s.reward}</span></span>
          <span className="block text-sm text-slate-600 dark:text-slate-300">{s.description}</span>
          <span className="block text-xs text-slate-500">{s.kind === 'market_research' ? 'Market research' : 'Survey'} · {s.questionCount} questions{s.inProgress ? ' · in progress' : ''}</span>
        </Link>))}
      {q.isSuccess && q.data.surveys.length === 0 && <p className="text-sm text-slate-500">No surveys are open right now. Check back soon.</p>}
    </div>
  );
}

export function SurveyRunner() {
  const { id } = useParams(); const nav = useNavigate(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['survey', id], queryFn: () => api<{ survey: Detail }>(`/surveys/${id}`) });
  const [step, setStep] = useState(0); const [ans, setAns] = useState<Record<string, unknown>>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reward: number } | null>(null); const [left, setLeft] = useState(0);
  const s = q.data?.survey;
  useEffect(() => { if (left <= 0) return; const t = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000); return () => clearInterval(t); }, [left]);

  const start = async () => { setErr(''); setBusy(true); try { await api(`/surveys/${id}/start`, { body: {} }); await q.refetch(); } catch (e) { setErr(msg(e)); } finally { setBusy(false); } };
  const submit = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await api<{ reward: number }>(`/surveys/${id}/submit`, { body: { answers: ans } }); setDone({ reward: r.reward });
      for (const k of ['wallet', 'surveys', 'notifications', 'me-overview']) qc.invalidateQueries({ queryKey: [k] });
    } catch (e) { if (e instanceof ApiError && /more time/.test(e.message)) setLeft(5); setErr(msg(e)); } finally { setBusy(false); }
  };
  if (done) return (<div className="space-y-3 px-4"><p className="text-lg font-semibold text-green-700 dark:text-green-400">Thank you. +UGX {done.reward} added to your wallet.</p><button className={btn} onClick={() => nav('/surveys')}>More surveys</button></div>);
  if (!s) return <p className="px-4">{q.isError ? 'This survey is not available.' : 'Loading…'}</p>;
  if (s.status === 'accepted' || s.status === 'rejected') return <div className="space-y-3 px-4"><p>You have already completed this survey.</p><Link to="/surveys" className={btn2}>Back</Link></div>;
  if (!s.questions) return (
    <div className="space-y-3 px-4"><h1 className="text-xl font-semibold">{s.title}</h1><p className="text-sm">{s.description}</p>
      <p className="rounded-xl bg-brand-500/10 p-3 text-sm">Read each question carefully. Rushing or answering at random means no reward.</p>
      {err && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{err}</p>}<button className={`${btn} w-full`} disabled={busy} onClick={start}>{busy ? 'Starting…' : 'Start'}</button></div>);

  const qs = s.questions; const q0 = qs[step]; const last = step === qs.length - 1; const v = ans[q0.id];
  const set = (val: unknown) => setAns({ ...ans, [q0.id]: val });
  const answered = q0.type === 'text' ? typeof v === 'string' && v.trim().length >= (q0.required ? 2 : 0) : q0.type === 'multi' ? Array.isArray(v) && v.length > 0 : v !== undefined;
  const canNext = !q0.required || answered;
  const opt = (i: number, label: string) => {
    const on = q0.type === 'multi' ? Array.isArray(v) && (v as number[]).includes(i) : v === i;
    return <button key={i} role={q0.type === 'multi' ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => q0.type === 'multi' ? set(on ? (v as number[]).filter((x) => x !== i) : [...((v as number[]) ?? []), i]) : set(i)}
      className={`block w-full rounded-xl border px-4 py-3 text-left ${on ? 'border-brand-600 bg-brand-500/10 font-semibold' : 'border-slate-300 dark:border-slate-700'}`}>{label}</button>;
  };
  return (
    <div className="space-y-4 px-4">
      <p className="text-xs text-slate-500">Question {step + 1} of {qs.length}</p>
      <div className="h-1.5 rounded bg-slate-200 dark:bg-slate-800" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={qs.length}><div className="h-1.5 rounded bg-brand-600" style={{ width: `${((step + 1) / qs.length) * 100}%` }} /></div>
      <fieldset className="space-y-2"><legend className="text-lg font-semibold">{q0.text}{!q0.required && <span className="ml-2 text-xs font-normal text-slate-500">(optional)</span>}</legend>
        {(q0.type === 'single' || q0.type === 'attention' || q0.type === 'multi') && <div className="grid gap-2" role={q0.type === 'multi' ? 'group' : 'radiogroup'}>{q0.options!.map((o, i) => opt(i, o))}</div>}
        {q0.type === 'scale' && <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Rating from 1 to 5">{[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={v === n} onClick={() => set(n)} className={`rounded-xl border py-3 font-semibold ${v === n ? 'border-brand-600 bg-brand-500/10' : 'border-slate-300 dark:border-slate-700'}`}>{n}</button>)}</div>}
        {q0.type === 'text' && <textarea className={input} rows={4} maxLength={500} value={(v as string) ?? ''} onChange={(e) => set(e.target.value)} aria-label="Your answer" />}
      </fieldset>
      {err && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{err}</p>}
      <div className="flex gap-2">
        {step > 0 && <button className={`${btn2} flex-1`} onClick={() => setStep(step - 1)}>Back</button>}
        {last ? <button className={`${btn} flex-1`} disabled={!canNext || busy || left > 0} onClick={submit}>{left > 0 ? `Wait ${left}s` : busy ? 'Submitting…' : 'Submit'}</button>
          : <button className={`${btn} flex-1`} disabled={!canNext} onClick={() => { setErr(''); setStep(step + 1); }}>Next</button>}
      </div>
    </div>
  );
}
