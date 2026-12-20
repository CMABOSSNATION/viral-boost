import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { useSeo } from '../../seo/useSeo';
import { Stamp, svgToPng } from '../../components/StampArt';
import { DocView, CERT_H, CERT_W, certSvg } from '../../components/DocView';
import { Cost, PrintRoot, btn, btn2, card, lab, ugx, useAuthed, useBilling, useDocConfig } from '../../components/DocBits';
import { CertificateMaker, SaleMaker, StampStudio } from './DocMakers';
import { KIND_LABEL, STANDING, TONE, WORKFLOW, certType, fmtDateTime, fmtDay, fmtMoney, printDoc, plusDays, saleText, saveBlob, todayKampala, toMinor, verifyLink, type DocRec, type Kind } from '../../lib/docs';

type Tool = 'stamp' | 'invoice' | 'quotation' | 'certificate';
const TOOLS: { id: Tool; title: string; blurb: string; kind?: Kind }[] = [
  { id: 'stamp', title: 'Digital business stamp', blurb: 'Round, oval, square or rectangular stamps with your name, registration details and logo. Transparent PNG, PDF, and saved for reuse.' },
  { id: 'invoice', title: 'Invoice generator', blurb: 'Numbered invoices with automatic totals, discounts, tax, payment instructions, your stamp and signature. Track what is paid.', kind: 'invoice' },
  { id: 'quotation', title: 'Quotation generator', blurb: 'Professional quotations with a validity period and terms. Turn an accepted quotation into an invoice in one tap.', kind: 'quotation' },
  { id: 'certificate', title: 'Certificate generator', blurb: 'Completion, participation, achievement and appreciation certificates with a QR code. Make one, or hundreds from a list.', kind: 'certificate' },
];
const Chip = ({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) => <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[tone]}`}>{children}</span>;
const sale = (d: DocRec) => d.kind !== 'certificate';

// ───────────────────────────── hub ─────────────────────────────
export default function DocsHub({ inApp = false }: { inApp?: boolean }) {
  useSeo('/documents', inApp ? { noindex: true } : undefined);
  const { loggedIn } = useAuthed(); const cfg = useDocConfig(); const bill = useBilling(loggedIn); const b = inApp ? '/my-documents' : '/documents';
  const p = cfg.data?.prices; const trial = cfg.data?.trialTotal ?? 0;
  const cost = p ? `${trial > 0 ? `You get ${trial} free invoice${trial > 1 ? 's' : ''}, ${trial} free quotation${trial > 1 ? 's' : ''} and ${trial} free certificate${trial > 1 ? 's' : ''}. After that ` : ''}${p.invoice === p.quotation && p.quotation === p.certificate ? `each document costs ${ugx(p.invoice)}` : `an invoice costs ${ugx(p.invoice)}, a quotation ${ugx(p.quotation)} and a certificate ${ugx(p.certificate)}`}, paid from your wallet. Designing and previewing is always free; printing, downloading and sharing need a document you have issued. Downloading a stamp costs ${ugx(p.stamp)}.` : '';
  return (
    <div className="wrap py-8">
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{inApp ? 'Business documents' : 'Stamps, invoices, quotations and certificates'}</h1>
      <p className="mt-2 max-w-2xl text-slate-600 dark:text-slate-300">Make professional documents with your own digital stamp and signature. Every invoice, quotation and certificate gets a unique number and a QR code, so anyone can check it on the public <Link className="font-semibold underline" to="/verify">verification page</Link>.</p>
      {cost && <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">{cost}{bill.data && !bill.data.admin ? ` Free left for you: ${bill.data.trialLeft.invoice} invoice, ${bill.data.trialLeft.quotation} quotation, ${bill.data.trialLeft.certificate} certificate. Wallet: ${ugx(bill.data.balance)}.` : ''}</p>}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {TOOLS.map((t) => <li key={t.id} className={card}><h2 className="font-display text-lg font-bold">{t.title}</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.blurb}</p><Link className={`${btn} mt-3 inline-block`} to={`${b}/${t.id}`}>{t.id === 'stamp' ? 'Design a stamp' : `Make ${t.id === 'invoice' ? 'an' : 'a'} ${t.id}`}</Link></li>)}
        <li className={card}><h2 className="font-display text-lg font-bold">Receipts</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Quick sales receipts for shops, salons, landlords and schools, with the same stamp and QR checking.</p><Link className={`${btn2} mt-3 inline-block`} to={inApp ? '/my-receipts' : '/receipts'}>Open receipts</Link></li>
        <li className={card}><h2 className="font-display text-lg font-bold">Verify a document</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Scan the QR code with your phone camera, or type the code printed on the document.</p><Link className={`${btn2} mt-3 inline-block`} to="/verify">Check a code</Link></li>
      </ul>
      {inApp ? <MyDocs /> : <>
        {!loggedIn && <p className="mt-8 rounded-2xl bg-brand-50 p-4 text-sm dark:bg-white/5"><Link to="/login" className="font-semibold text-brand-700 underline dark:text-brand-300">Log in</Link> or <Link to="/register" className="font-semibold text-brand-700 underline dark:text-brand-300">create a free account</Link> to issue numbered documents, save your stamps and keep a history. You can try the stamp designer without an account.</p>}
        {loggedIn && <p className="mt-8 text-sm"><Link className="font-semibold underline" to="/my-documents">Go to my documents</Link></p>}
        <section className="mt-10 max-w-2xl text-sm text-slate-600 dark:text-slate-300"><h2 className="font-display text-lg font-bold text-ink dark:text-white">What a check means</h2>
          <p className="mt-2">The verification page confirms that a document was issued through VIRAL BOOST, that it is unchanged since, and whether it is still valid, expired or revoked. It does not prove that what the issuer wrote is true, and it cannot authenticate a document that was made somewhere else. “Not found” only means we have no such record.</p></section>
      </>}
    </div>
  );
}
export const DocsHubInApp = () => <DocsHub inApp />;

/** One tool on its own page. Public and in-app share the same forms. */
function ToolPage({ tool, inApp }: { tool: Tool; inApp: boolean }) {
  const t = TOOLS.find((x) => x.id === tool)!; const b = inApp ? '/my-documents' : '/documents';
  return (
    <div className="wrap max-w-3xl py-8">
      <p className="text-sm"><Link className="font-semibold underline" to={b}>← All document tools</Link></p>
      <h1 className="mt-2 font-display text-3xl font-extrabold">{t.title}</h1><p className="mt-1 text-slate-600 dark:text-slate-300">{t.blurb}</p>
      <div className="mt-5">{tool === 'stamp' ? <StampStudio inApp={inApp} /> : tool === 'certificate' ? <CertificateMaker inApp={inApp} /> : <SaleMaker kind={tool} inApp={inApp} />}</div>
    </div>
  );
}
export const StampPage = () => <ToolPage tool="stamp" inApp={false} />;
export const InvoicePage = () => <ToolPage tool="invoice" inApp={false} />;
export const QuotationPage = () => <ToolPage tool="quotation" inApp={false} />;
export const CertificatePage = () => <ToolPage tool="certificate" inApp={false} />;
export const StampPageInApp = () => <ToolPage tool="stamp" inApp />;
export const InvoicePageInApp = () => <ToolPage tool="invoice" inApp />;
export const QuotationPageInApp = () => <ToolPage tool="quotation" inApp />;
export const CertificatePageInApp = () => <ToolPage tool="certificate" inApp />;

// ───────────────────────────── my documents ─────────────────────────────
function MyDocs() {
  const [kind, setKind] = useState(''); const [q, setQ] = useState(''); const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['docs-list', kind, q, page], queryFn: () => api<{ items: DocRec[]; hasMore: boolean }>(`/docs?${new URLSearchParams({ ...(kind && { kind }), ...(q && { q }), page: String(page) })}`) });
  return (
    <section className="mt-10" aria-labelledby="my-docs">
      <div className="flex flex-wrap items-end justify-between gap-3"><h2 id="my-docs" className="font-display text-2xl font-extrabold">My documents</h2><a className="text-sm font-semibold underline" href={`/api/docs/export.csv${kind ? `?kind=${kind}` : ''}`}>Download as CSV</a></div>
      <div className="mt-3 flex flex-wrap gap-2"><label className="sr-only" htmlFor="md-kind">Type</label><select id="md-kind" className="field max-w-[11rem]" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}><option value="">All types</option><option value="invoice">Invoices</option><option value="quotation">Quotations</option><option value="certificate">Certificates</option></select>
        <label className="sr-only" htmlFor="md-q">Search</label><input id="md-q" className="field max-w-xs" placeholder="Search number or name" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      {list.isPending && <p className="mt-4 text-slate-500">Loading…</p>}{list.isError && <p role="alert" className="mt-4 text-red-700">Could not load your documents.</p>}
      <ul className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-ink-800">
        {list.data?.items.map((d) => <li key={d.id}><Link to={`/my-documents/${d.id}`} className="flex items-center gap-3 p-3 hover:bg-slate-50 dark:hover:bg-white/5">
          <div className="min-w-0 flex-1"><p className="truncate font-semibold">{d.number} · {d.party}</p><p className="text-xs text-slate-600 dark:text-slate-300">{KIND_LABEL[d.kind]} · {fmtDay(d.issuedAt)}{sale(d) ? ` · ${fmtMoney(d.total, d.currency, d.exp)}` : ''}</p></div>
          <div className="flex shrink-0 flex-col items-end gap-1">{d.standing !== 'valid' ? <Chip tone={STANDING[d.standing].tone}>{STANDING[d.standing].label}</Chip> : d.workflow ? <Chip tone={WORKFLOW[d.workflow]?.tone ?? 'mute'}>{WORKFLOW[d.workflow]?.label ?? d.workflow}</Chip> : <Chip tone="ok">Valid</Chip>}</div></Link></li>)}
        {list.data && !list.data.items.length && <li className="p-4 text-sm text-slate-600 dark:text-slate-300">Nothing here yet. Make your first document above.</li>}
      </ul>
      {list.data && (page > 1 || list.data.hasMore) && <div className="mt-3 flex gap-2"><button className={btn2} disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button><button className={btn2} disabled={!list.data.hasMore} onClick={() => setPage(page + 1)}>Older</button></div>}
    </section>
  );
}

// ───────────────────────────── one document ─────────────────────────────
export function DocPage() {
  const { id } = useParams(); useSeo('/documents', { noindex: true, title: 'Document' }); const qc = useQueryClient(); const bill = useBilling(true); const cfg = useDocConfig();
  const q = useQuery({ queryKey: ['doc', id], queryFn: () => api<{ document: DocRec }>(`/docs/${id}`), retry: false });
  const checks = useQuery({ queryKey: ['doc-checks', id], queryFn: () => api<{ total: number; recent: { result: string; integrity: string; at: string }[] }>(`/docs/${id}/checks`), retry: false });
  const [paid, setPaid] = useState(''); const [due, setDue] = useState(plusDays(todayKampala(), 14)); const [reason, setReason] = useState(''); const [revoking, setRevoking] = useState(false); const [msg, setMsg] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['doc', id] }); qc.invalidateQueries({ queryKey: ['docs-list'] }); qc.invalidateQueries({ queryKey: ['doc-checks', id] }); };
  const act = useMutation({ mutationFn: (v: { path: string; method?: string; body?: unknown }) => api<any>(`/docs/${id}${v.path}`, { method: v.method ?? 'PATCH', body: v.body ?? {} }), onSuccess: (r, v) => { setMsg(''); refresh(); if (v.path === '/convert' && r?.document) window.location.assign(`/my-documents/${r.document.id}`); }, onError: (e) => setMsg((e as Error).message) });
  if (q.isPending) return <div className="wrap py-10 text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="wrap py-10"><p role="alert" className="text-red-700">That document was not found.</p><Link className="underline" to="/my-documents">Back to my documents</Link></div>;
  const d = q.data.document; const url = verifyLink(d.code!); const inv = d.kind === 'invoice'; const quo = d.kind === 'quotation'; const live = d.standing !== 'revoked';
  const png = async () => { try { saveBlob(await svgToPng(certSvg(d, url, 'dl', { w: CERT_W * 2, h: CERT_H * 2 }), CERT_W * 2, CERT_H * 2), `${d.number}.png`); } catch (e) { setMsg((e as Error).message); } };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setMsg('Link copied.'); } catch { setMsg(url); } };
  const wa = `https://wa.me/?text=${encodeURIComponent(sale(d) ? saleText(d, url) : `${certType(d.data.certType).heading} for ${d.party}\nVerify it here: ${url}`)}`;
  return (
    <div className="wrap max-w-3xl py-8">
      <p className="text-sm"><Link className="font-semibold underline" to="/my-documents">← My documents</Link></p>
      <div className="mt-2 flex flex-wrap items-center gap-2"><h1 className="font-display text-2xl font-extrabold">{KIND_LABEL[d.kind]} {d.number}</h1><Chip tone={STANDING[d.standing].tone}>{STANDING[d.standing].label}</Chip>{d.workflow && <Chip tone={WORKFLOW[d.workflow]?.tone ?? 'mute'}>{WORKFLOW[d.workflow]?.label ?? d.workflow}</Chip>}</div>
      {d.standing === 'revoked' && <p role="status" className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-200">Revoked {d.revokedAt ? fmtDateTime(d.revokedAt) : ''}. Anyone who checks it will see “Revoked”.{d.revokedReason ? ` Reason on record: ${d.revokedReason}` : ''}</p>}
      {d.standing === 'expired' && <p role="status" className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">This {d.kind} expired on {d.validUntil ? fmtDay(d.validUntil) : ''}. Anyone who checks it will see “Expired”.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={btn} onClick={() => printDoc(d.kind === 'certificate' ? 'a4-landscape' : 'a4')}>Print or save as PDF</button>
        {d.kind === 'certificate' && <button className={btn2} onClick={png}>Download PNG</button>}
        <a className={btn2} href={wa} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a><button className={btn2} onClick={copy}>Copy verification link</button>
        {sale(d) && <Link className={btn2} to={`/my-documents/${d.kind}?from=${d.id}`}>Duplicate</Link>}
      </div>
      {msg && <p role="status" className="mt-2 text-sm">{msg}</p>}
      <div className="mt-4 overflow-x-auto"><DocView d={d} verifyUrl={url} /></div>
      {inv && live && d.workflow !== 'cancelled' && <section className={`${card} mt-4`} aria-labelledby="pay"><h2 id="pay" className="font-display text-lg font-bold">Payment</h2>
        <p className="mt-1 text-sm">Received {fmtMoney(d.paid, d.currency, d.exp)} of {fmtMoney(d.total, d.currency, d.exp)}. Balance {fmtMoney(d.balance, d.currency, d.exp)}.</p>
        <div className="mt-3 flex flex-wrap gap-2"><label className="sr-only" htmlFor="paid">Total received so far</label><input id="paid" className="field max-w-[12rem]" inputMode="decimal" placeholder="Total received so far" value={paid} onChange={(e) => setPaid(e.target.value)} /><button className={btn2} disabled={!paid.trim() || act.isPending} onClick={() => act.mutate({ path: '/payment', body: { paid: toMinor(paid, d.exp) } }, { onSuccess: () => setPaid('') })}>Save amount</button>
          {d.workflow !== 'paid' && <button className={btn2} disabled={act.isPending} onClick={() => act.mutate({ path: '/payment', body: { paid: d.total } })}>Mark as fully paid</button>}
          {d.workflow !== 'paid' && <button className="text-sm text-red-700 underline" onClick={() => { if (window.confirm('Cancel this invoice? It stays on record as cancelled.')) act.mutate({ path: '/payment', body: { cancel: true } }); }}>Cancel invoice</button>}</div></section>}
      {quo && live && d.workflow !== 'converted' && <section className={`${card} mt-4`} aria-labelledby="qa"><h2 id="qa" className="font-display text-lg font-bold">Customer’s answer</h2>
        <div className="mt-3 flex flex-wrap gap-2">{(['accepted', 'declined', 'open'] as const).map((a) => <button key={a} aria-pressed={d.workflow === a} disabled={act.isPending || d.workflow === a} onClick={() => act.mutate({ path: '/quotation', body: { answer: a } })} className={`rounded-xl px-3.5 py-2 text-sm font-semibold ${d.workflow === a ? 'bg-boost-btn text-white' : 'border border-slate-300 dark:border-white/15'}`}>{a === 'accepted' ? 'Accepted' : a === 'declined' ? 'Declined' : 'Waiting'}</button>)}</div>
        {d.workflow === 'accepted' && <div className="mt-4 border-t border-slate-200 pt-3 dark:border-white/10"><h3 className="font-semibold">Turn it into an invoice</h3><p className="text-xs text-slate-600 dark:text-slate-300">Same customer, items, stamp and terms, with a new invoice number.</p>
          <div className="mt-2 flex flex-wrap items-end gap-2"><div><label className={lab} htmlFor="due">Due date</label><input id="due" type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} /></div><button className={btn} disabled={act.isPending} onClick={() => act.mutate({ path: '/convert', method: 'POST', body: { dueDate: due } })}>Make invoice</button></div>
          <div className="mt-2"><Cost kind="invoice" bill={bill.data} prices={cfg.data?.prices} /></div></div>}</section>}
      {quo && d.workflow === 'converted' && <p className="mt-4 text-sm">This quotation has become an invoice. <Link className="font-semibold underline" to="/my-documents">Find it in your documents</Link>.</p>}
      {d.sourceId && <p className="mt-4 text-sm">Made from <Link className="font-semibold underline" to={`/my-documents/${d.sourceId}`}>the accepted quotation</Link>.</p>}
      <section className={`${card} mt-4`} aria-labelledby="hist"><h2 id="hist" className="font-display text-lg font-bold">Verification history</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Code <b className="tracking-wider">{d.code}</b> · Fingerprint <b>{d.fingerprint}</b>. {checks.data ? `Checked ${checks.data.total} time${checks.data.total === 1 ? '' : 's'}.` : ''}</p>
        <ul className="mt-2 space-y-1 text-sm">{checks.data?.recent.slice(0, 8).map((c, i) => <li key={i}>{fmtDateTime(c.at)} · {c.result}{c.integrity === 'altered' ? ' · record changed' : ''}</li>)}</ul></section>
      {live && <section className={`${card} mt-4`} aria-labelledby="rv"><h2 id="rv" className="font-display text-lg font-bold">Revoke</h2>
        {!revoking ? <><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Issued by mistake or no longer valid? Revoking makes the public check say “Revoked”. The record and its number stay, and this cannot be undone.</p><button className="mt-2 text-sm text-red-700 underline" onClick={() => setRevoking(true)}>Revoke this {d.kind}</button></>
          : <div className="mt-2"><label className={lab} htmlFor="rvr">Reason (kept on record, not shown publicly)</label><input id="rvr" className="field" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /><div className="mt-2 flex gap-2"><button className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={reason.trim().length < 3 || act.isPending} onClick={() => act.mutate({ path: '/revoke', method: 'POST', body: { reason } }, { onSuccess: () => setRevoking(false) })}>Revoke now</button><button className={btn2} onClick={() => setRevoking(false)}>Keep it</button></div></div>}</section>}
      <PrintRoot><DocView d={d} verifyUrl={url} printCopy /></PrintRoot>
    </div>
  );
}

// ───────────────────────────── public verification ─────────────────────────────
const RESULT = {
  valid: { tone: 'ok' as const, title: 'Valid', body: 'This record was issued on VIRAL BOOST and is still in force.' },
  expired: { tone: 'warn' as const, title: 'Expired', body: 'This record was issued on VIRAL BOOST but its validity period has ended.' },
  revoked: { tone: 'bad' as const, title: 'Revoked', body: 'The issuer has withdrawn this record. Do not rely on it.' },
};
export function DocVerify() {
  const { code } = useParams(); useSeo('/verify', code ? { noindex: true, title: 'Verify a document' } : undefined);      // the landing page is searchable; a page for one document's code is not
  const [typed, setTyped] = useState(code ?? ''); const [look, setLook] = useState((code ?? '').replace(/\s/g, '').toUpperCase()); const [fp, setFp] = useState(''); const [fpLook, setFpLook] = useState('');
  const ready = look.length === 12 || look.length === 10;
  const q = useQuery({ queryKey: ['doc-verify', look, fpLook], enabled: ready, retry: false, queryFn: () => api<any>(`/docs/verify/${look}${fpLook ? `?fp=${encodeURIComponent(fpLook)}` : ''}`) });
  const notFound = q.isError && (q.error as ApiError).status === 404; const v = q.data;
  return (
    <div className="wrap max-w-xl py-10">
      <h1 className="font-display text-3xl font-extrabold">Verify a document</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-300">Scan the QR code on the document with your phone camera, or type the code printed under it. This works for invoices, quotations, certificates and receipts made with VIRAL BOOST.</p>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); setLook(typed.replace(/\s/g, '').toUpperCase()); setFpLook(''); setFp(''); }}><label className="sr-only" htmlFor="vc">Document code</label><input id="vc" className="field uppercase tracking-wider" maxLength={14} placeholder="12-character code" value={typed} onChange={(e) => setTyped(e.target.value)} /><button className={btn}>Check</button></form>
      {typed.trim() && look !== typed.replace(/\s/g, '').toUpperCase() && <p className="mt-2 text-xs text-slate-500">Press Check to look it up.</p>}
      {look && !ready && <p role="alert" className="mt-4 text-sm text-red-700">Codes have 12 characters (documents) or 10 characters (receipts). Check what you typed.</p>}
      {ready && q.isPending && <p className="mt-4 text-slate-500">Checking…</p>}
      {notFound && <div role="status" className={`${card} mt-4`}><p className="font-display text-xl font-extrabold text-slate-700 dark:text-slate-200">Not found</p><p className="mt-1 text-sm">There is no VIRAL BOOST record with that code. Check it for typing mistakes. A document made somewhere else cannot be checked here, and “not found” does not by itself prove that a document is false.</p></div>}
      {q.isError && !notFound && <p role="alert" className="mt-4 text-sm text-red-700">{(q.error as Error).message}</p>}
      {v && <div className={`${card} mt-4`} role="status">
        <p className={`font-display text-2xl font-extrabold ${v.status === 'valid' ? 'text-emerald-600' : v.status === 'expired' ? 'text-amber-600' : 'text-red-600'}`}>{RESULT[v.status as keyof typeof RESULT].title}</p>
        <p className="mt-1 text-sm">{v.kindLabel} {v.number}. {RESULT[v.status as keyof typeof RESULT].body}</p>
        {v.integrity === 'altered' && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800 dark:bg-red-500/10 dark:text-red-200">Warning: the stored record does not match its original fingerprint. Do not rely on this document and contact support.</p>}
        <dl className="mt-3 space-y-1 text-sm">
          <Line k="Issued by" v={v.issuer.name} />{v.issuer.address && <Line k="Address" v={v.issuer.address} />}{v.issuer.phone && <Line k="Phone" v={v.issuer.phone} />}
          {v.recipient && <Line k="Issued to" v={v.recipient.name} />}{v.recipient?.certType && <Line k="Type" v={certType(v.recipient.certType).heading} />}
          <Line k="Date issued" v={fmtDay(v.issuedAt)} />{v.validUntil && <Line k={v.kind === 'certificate' ? 'Valid until' : 'Offer valid until'} v={fmtDay(v.validUntil)} />}{v.revokedAt && <Line k="Revoked on" v={fmtDay(v.revokedAt)} />}
          {v.amount && <Line k="Total" v={fmtMoney(v.amount.total, v.amount.currency, v.amount.exp)} />}<Line k="Fingerprint" v={v.fingerprint} />
        </dl>
        {(v.issuer.stamp || v.issuer.stampImage || v.issuer.signature) && <div className="mt-3 flex flex-wrap items-end gap-4"><p className="sr-only">Stamp and signature on record</p>{v.issuer.stamp && <Stamp cfg={v.issuer.stamp} px={96} />}{v.issuer.stampImage && <img src={v.issuer.stampImage} alt="Stamp on record" className="h-24 w-24 rounded border border-slate-200 object-contain dark:border-white/10" />}{v.issuer.signature && <img src={v.issuer.signature} alt="Signature on record" className="h-16 max-w-[10rem] rounded border border-slate-200 bg-white object-contain" />}</div>}
        {(v.issuer.stamp || v.issuer.stampImage || v.issuer.signature) && <p className="mt-1 text-xs text-slate-500">Compare the stamp and signature with the ones on your copy.</p>}
        {v.source === 'document' && <form className="mt-4 border-t border-slate-200 pt-3 dark:border-white/10" onSubmit={(e) => { e.preventDefault(); setFpLook(fp); }}><label className={lab} htmlFor="fp">Fingerprint printed on your copy (optional)</label><div className="flex gap-2"><input id="fp" className="field uppercase" maxLength={16} value={fp} onChange={(e) => setFp(e.target.value)} /><button className={btn2}>Compare</button></div>
          {v.fingerprintMatch === true && <p role="status" className="mt-2 text-sm font-semibold text-emerald-600">The fingerprint matches our record.</p>}{v.fingerprintMatch === false && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">The fingerprint does NOT match. Your copy may have been altered, or the code belongs to a different document.</p>}</form>}
        <p className="mt-4 text-xs text-slate-500">This check confirms the record exists on VIRAL BOOST and is unchanged since it was issued. It does not prove that the issuer’s statements are true, and it says nothing about documents made elsewhere.</p>
      </div>}
    </div>
  );
}
const Line = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>;
