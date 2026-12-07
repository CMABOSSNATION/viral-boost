import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import { useMe } from '../lib/auth';
import { btn, btn2, card, input, ugx, when } from '../lib/ui';
import { useSeo } from '../seo/useSeo';
import { DirectPaySheet } from '../components/DirectPay';
import { SmsIcon } from '../components/SmsPromo';

interface Cfg { available: boolean; unitUgx: number; sender: string; maxRecipients: number; member: boolean }
interface Quote { recipients: number; invalid: number; invalidSamples: string[]; duplicates: number; segments: number; encoding: 'GSM7' | 'UCS2'; characters: number; perPart: number; unitUgx: number; totalUgx: number; text: string }
interface Order { id: string; status: string; message: string; recipients: number; segments: number; totalUgx: number; sentAt: string | null; createdAt: string; refundUgx: number; refundDone: boolean; note: string | null }
const DONE = ['sent', 'partial', 'failed', 'review', 'expired', 'cancelled'];
const LABEL: Record<string, string> = { awaiting_payment: 'Waiting for payment', paid: 'Paid. Sending…', sending: 'Sending…', sent: 'Sent', partial: 'Partly sent', failed: 'Not sent. Refund due', review: 'Being checked', expired: 'Expired' };
const KEY = 'vb-sms-order';
const load = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Bulk SMS for everyone. People with no account pay from mobile money; members can also pay from the wallet. Price is shown before paying and is fixed by our server. */
export default function BulkSms() {
  useSeo('/bulk-sms');
  const qc = useQueryClient(); const me = useMe().data; const member = !!me?.emailVerified;
  const cfg = useQuery({ queryKey: ['sms-config', member], queryFn: () => api<Cfg>('/sms/config') }).data;
  const wallet = useQuery({ queryKey: ['wallet'], enabled: member, queryFn: () => api<{ balance: number }>('/wallet') }).data;
  const [recipients, setRecipients] = useState(''); const [message, setMessage] = useState('');
  const [business, setBusiness] = useState(load('vb-sms-biz')); const [contact, setContact] = useState(load('vb-sms-contact'));
  const [optOut, setOptOut] = useState(true); const [ack, setAck] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null); const [qerr, setQerr] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState<{ id: string; token?: string } | null>(() => { try { const v = sessionStorage.getItem(KEY); return v ? JSON.parse(v) : null; } catch { return null; } });
  const [paying, setPaying] = useState(false);
  const idem = useRef(crypto.randomUUID()); const file = useRef<HTMLInputElement>(null);

  useEffect(() => {                                                       // live price while typing
    if (!recipients.trim() || !message.trim()) { setQuote(null); setQerr(''); return; }
    const t = setTimeout(async () => {
      try { setQuote(await api<Quote>('/sms/quote', { body: { recipients, message, business: business || 'Business', contact: contact || '0700000000', optOut } })); setQerr(''); }
      catch (e) { setQuote(null); setQerr(e instanceof ApiError ? e.message : ''); }
    }, 500);
    return () => clearTimeout(t);
  }, [recipients, message, business, contact, optOut]);

  const ready = !!cfg?.available && !!quote && business.trim().length >= 2 && contact.trim().length >= 9 && ack;
  const place = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await api<{ order: Order; orderToken?: string }>('/sms/orders', { body: { recipients, message, business, contact, optOut }, headers: { 'Idempotency-Key': idem.current } });
      save('vb-sms-biz', business); save('vb-sms-contact', contact);
      const p = { id: r.order.id, token: r.orderToken }; setPlaced(p);
      try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  const reset = () => { setPlaced(null); setRecipients(''); setMessage(''); setAck(false); setQuote(null); idem.current = crypto.randomUUID(); try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } qc.invalidateQueries({ queryKey: ['sms-mine'] }); };
  const readFile = async (f?: File) => { if (!f) return; if (f.size > 1_000_000) { setErr('That file is too large (1 MB maximum).'); return; } const text = await f.text(); setRecipients((r) => (r ? r + '\n' : '') + text); if (file.current) file.current.value = ''; };

  return (
    <div className="wrap max-w-2xl space-y-4 py-6">
      <header className="flex items-center gap-3"><SmsIcon size={56} /><div><h1 className="font-display text-2xl font-extrabold">Bulk SMS</h1><p className="text-sm text-slate-600 dark:text-slate-300">Text many people at once. {cfg ? `${ugx(cfg.unitUgx)} per message part.` : ''} Pay with MTN MoMo, Airtel Money{member ? ' or your wallet' : ', no account needed'}.</p></div></header>
      {cfg && !cfg.available && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200" role="status">Bulk SMS is not open yet. Please check back soon.</p>}

      {placed ? <Placed placed={placed} cfg={cfg} member={member} balance={wallet?.balance} paying={paying} setPaying={setPaying} onNew={reset} /> : (
        <div className={`${card} space-y-4`}>
          <label className="block"><span className="mb-1.5 flex items-center justify-between text-sm font-medium"><span>Phone numbers</span><button type="button" className="font-semibold text-brand-600 dark:text-brand-400" onClick={() => file.current?.click()}>Upload CSV / TXT</button></span>
            <textarea className={`${input} min-h-32 font-mono text-sm`} placeholder={'0771234567\n0701234567\n+256752345678'} value={recipients} onChange={(e) => setRecipients(e.target.value)} />
            <input ref={file} type="file" accept=".csv,.txt,text/plain,text/csv" className="hidden" onChange={(e) => readFile(e.target.files?.[0])} />
            <span className="mt-1 block text-xs text-slate-500">Paste from Excel or WhatsApp, one per line or separated by commas. Up to {cfg?.maxRecipients?.toLocaleString('en-US') ?? '…'} numbers{member ? '' : ' (sign in to send to more)'}. Uganda mobile numbers only.</span></label>
          <label className="block"><span className="mb-1.5 block text-sm font-medium">Message</span><textarea className={`${input} min-h-28`} maxLength={1000} placeholder="Type your message" value={message} onChange={(e) => setMessage(e.target.value)} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Your business name</span><input className={input} maxLength={30} placeholder="Hill School" value={business} onChange={(e) => setBusiness(e.target.value)} /></label>
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Contact number</span><input className={input} inputMode="tel" placeholder="0772000111" value={contact} onChange={(e) => setContact(e.target.value)} /></label>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={optOut} onChange={(e) => setOptOut(e.target.checked)} /><span>Add an opt-out line ("To opt out, contact us on …"). Recommended: people can ask not to be texted.</span></label>
          <p className="text-xs text-slate-500">Your business name and contact number are added to the end of every message so people know who wrote.</p>

          {qerr && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{qerr}</p>}
          {quote && (
            <div className="space-y-2 rounded-2xl bg-slate-50 p-3 text-sm dark:bg-white/5" aria-live="polite">
              <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-2.5 text-[13px] dark:border-white/10 dark:bg-ink-800"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">What people will receive (from {cfg?.sender})</span>{quote.text}</p>
              <p><b>{quote.recipients.toLocaleString('en-US')}</b> numbers · <b>{quote.segments}</b> part{quote.segments === 1 ? '' : 's'} each ({quote.characters} characters, {quote.encoding === 'GSM7' ? 'plain text' : 'Unicode: emoji or special letters make parts shorter'})</p>
              {(quote.invalid > 0 || quote.duplicates > 0) && <p className="text-amber-700 dark:text-amber-300">Skipped: {quote.invalid} not valid{quote.invalidSamples.length ? ` (${quote.invalidSamples.slice(0, 3).join(', ')}…)` : ''}, {quote.duplicates} repeated. You are not charged for them.</p>}
              <p className="font-display text-lg font-extrabold">Total {ugx(quote.totalUgx)}</p>
              <p className="text-xs text-slate-500">{quote.recipients} × {quote.segments} × {ugx(quote.unitUgx)}</p>
            </div>
          )}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>I confirm this is not spam, a scam or anything illegal, and I have the right to text these numbers. I accept the <Link className="underline" to="/terms">Terms</Link>.</span></label>
          {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
          <button className={`${btn} w-full`} disabled={!ready || busy} onClick={place}>{busy ? 'Preparing…' : quote ? `Continue to pay ${ugx(quote.totalUgx)}` : 'Continue'}</button>
        </div>
      )}
      {member && !placed && <History />}
    </div>
  );
}

function Placed({ placed, cfg, member, balance, paying, setPaying, onNew }: { placed: { id: string; token?: string }; cfg?: Cfg; member: boolean; balance?: number; paying: boolean; setPaying: (b: boolean) => void; onNew: () => void }) {
  const qc = useQueryClient(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ['sms-order', placed.id], retry: false,
    queryFn: () => api<{ order: Order }>(`/sms/orders/${placed.id}`, { headers: placed.token ? { 'X-Order-Token': placed.token } : {} }),
    refetchInterval: (query) => (DONE.includes(query.state.data?.order.status ?? '') ? false : 3000),
  });
  const o = q.data?.order;
  const walletPay = async () => {
    setErr(''); setBusy(true);
    try { await api(`/sms/orders/${placed.id}/pay-wallet`, { method: 'POST', body: {} }); for (const k of ['wallet', 'sms-order', 'me-overview']) qc.invalidateQueries({ queryKey: [k] }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Network error. Please try again.'); } finally { setBusy(false); }
  };
  if (q.isError) return <div className={`${card} space-y-3`}><p>We could not find that order.</p><button className={btn} onClick={onNew}>Start a new message</button></div>;
  if (!o) return <div className="h-40 animate-pulse rounded-2xl bg-ink/5 dark:bg-white/5" aria-hidden="true" />;
  const short = member && balance !== undefined && balance < o.totalUgx;
  return (
    <div className={`${card} space-y-4`}>
      <div className="flex items-center justify-between gap-3"><p className="font-display text-lg font-extrabold">{LABEL[o.status] ?? o.status}</p><p className="font-display text-lg font-extrabold">{ugx(o.totalUgx)}</p></div>
      <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-2.5 text-[13px] dark:bg-white/5">{o.message}</p>
      <p className="text-sm text-slate-600 dark:text-slate-300">{o.recipients.toLocaleString('en-US')} numbers · {o.segments} part{o.segments === 1 ? '' : 's'} each</p>
      {o.status === 'awaiting_payment' && (
        <div className="space-y-3">
          <button className={`${btn} w-full`} onClick={() => setPaying(true)}>Pay {ugx(o.totalUgx)} with mobile money</button>
          {member && <button className={`${btn2} w-full`} disabled={busy || short} onClick={walletPay}>{busy ? 'Paying…' : `Pay from my wallet (${ugx(balance ?? 0)})`}</button>}
          {short && <p className="text-xs text-amber-700 dark:text-amber-300">Your wallet is short. Use mobile money, or <Link className="underline" to="/shop">add money</Link>.</p>}
          {err && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
          <p className="text-xs text-slate-500">Nothing is sent until payment is confirmed. The price above is final.</p>
        </div>)}
      {o.status === 'sent' && <p className="text-sm text-emerald-700 dark:text-emerald-400">Handed to the SMS network{o.sentAt ? ` on ${when(o.sentAt)}` : ''}. Delivery depends on each person's phone being on and in network coverage.</p>}
      {['partial', 'failed'].includes(o.status) && <p className="text-sm text-amber-800 dark:text-amber-200">{o.note} {o.refundUgx > 0 && (o.refundDone ? `UGX ${o.refundUgx.toLocaleString('en-US')} was refunded to your wallet.` : `UGX ${o.refundUgx.toLocaleString('en-US')} is owed back to you. Contact us with order ${o.id.slice(0, 8)} and we will refund it to your mobile money.`)}</p>}
      {o.status === 'review' && <p className="text-sm text-amber-800 dark:text-amber-200">{o.note} Keep this reference: <b>{o.id.slice(0, 8)}</b>.</p>}
      {DONE.includes(o.status) && <button className={`${btn} w-full`} onClick={onNew}>Send another</button>}
      {o.status === 'awaiting_payment' && <button className="text-sm text-slate-500 underline" onClick={onNew}>Cancel and start again</button>}
      {paying && o.status === 'awaiting_payment' && <DirectPaySheet title="Pay for your SMS" subtitle={`${o.recipients.toLocaleString('en-US')} numbers`} amountUgx={o.totalUgx} endpoint={`/sms/orders/${placed.id}/pay-momo`} body={{ orderToken: placed.token }}
        invalidate={['sms-order', 'sms-mine']} successText="Payment confirmed. Your messages are being sent." onClose={() => { setPaying(false); qc.invalidateQueries({ queryKey: ['sms-order', placed.id] }); }} />}
    </div>
  );
}

function History() {
  const q = useQuery({ queryKey: ['sms-mine'], queryFn: () => api<{ orders: Order[] }>('/sms/mine') });
  const list = useMemo(() => q.data?.orders ?? [], [q.data]);
  if (!list.length) return null;
  return (
    <section className={card} aria-labelledby="sms-hist"><h2 id="sms-hist" className="font-display text-base font-extrabold">Your recent messages</h2>
      <ul className="mt-2 divide-y divide-slate-200 dark:divide-white/10">{list.map((o) => (
        <li key={o.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0"><span className="block truncate font-medium">{o.message.split('\n')[0]}</span><span className="text-xs text-slate-500">{o.recipients.toLocaleString('en-US')} numbers · {when(o.createdAt)}</span></span><span className="shrink-0 text-right"><b>{ugx(o.totalUgx)}</b><span className="block text-xs text-slate-500">{LABEL[o.status] ?? o.status}</span></span></li>))}</ul></section>
  );
}
