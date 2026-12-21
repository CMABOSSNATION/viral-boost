import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { useSeo } from '../../seo/useSeo';
import { Stamp, stampPng, stampPngFit } from '../../components/StampArt';
import { DocView, certSvg } from '../../components/DocView';
import { GuestDocPay } from '../../components/GuestDocPay';
import { GuestDocResult } from '../../components/GuestDocResult';
import { Cost, PrintRoot, btn, btn2, card, lab, ugx, useAuthed, useBilling, useDocConfig, useStamps } from '../../components/DocBits';
import {
  CERT_TEMPLATES, CERT_TYPES, CURRENCIES, DOC_TEMPLATES, INK, STAMP_BORDERS, STAMP_FONTS, STAMP_SHAPES, STAMP_TEMPLATES, calc, expOf, imageToDataUrl, logoToDataUrl, newStamp, parseNames, plusDays, printDoc, read, saveBlob,
  signatureToDataUrl, todayKampala, toMinor, write, type Biz, type DocRec, type Kind, type StampCfg,
} from '../../lib/docs';

const RECEIPT_BIZ = 'vbr.business.v1.biz';          // the Receipts tool's saved business details: shared so nobody types them twice
const BIZ = 'vbd.biz.v1', STAMP_DRAFT = 'vbd.stamp.v1';
const EMPTY_BIZ: Biz = { name: '', address: '', phone: '', email: '', taxId: '', website: '', logo: '', signature: '', signatory: '', signatoryTitle: '' };
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null)) as Partial<T>;
const Field = ({ id, label, children, wide }: { id: string; label: string; children: React.ReactNode; wide?: boolean }) => <div className={wide ? 'sm:col-span-2' : ''}><label className={lab} htmlFor={id}>{label}</label>{children}</div>;
const Err = ({ e }: { e: unknown }) => e ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-200">{(e as Error).message}{(e as ApiError).status === 402 && <> <Link to="/shop" className="font-semibold underline">Add money</Link></>}</p> : null;
const base = (inApp: boolean) => (inApp ? '/my-documents' : '/documents');

/** Business name, contact lines, logo and signature. Starts from what you used last time, or from your Receipts details. */
function useBiz() {
  const { loggedIn } = useAuthed();
  const [biz, setBiz] = useState<Biz>(() => ({ ...EMPTY_BIZ, ...read<Partial<Biz>>(RECEIPT_BIZ, {}), ...read<Partial<Biz>>(BIZ, {}) }));
  const profile = useQuery({ queryKey: ['receipt-profile'], enabled: loggedIn, queryFn: () => api<{ profile: any }>('/receipts/profile') });
  useEffect(() => { const p = profile.data?.profile?.business; if (p && !biz.name) setBiz((b) => ({ ...EMPTY_BIZ, ...p, ...b, name: p.name ?? b.name })); }, [profile.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { write(BIZ, biz); }, [biz]);
  return [biz, setBiz] as const;
}
function BizFields({ biz, setBiz, org = false }: { biz: Biz; setBiz: (b: Biz) => void; org?: boolean }) {
  const [err, setErr] = useState(''); const set = (k: keyof Biz) => (e: React.ChangeEvent<HTMLInputElement>) => setBiz({ ...biz, [k]: e.target.value });
  const pick = (k: 'logo' | 'signature', fn: (f: File) => Promise<string>) => async (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { setErr(''); setBiz({ ...biz, [k]: await fn(f) }); } catch (x) { setErr((x as Error).message); } };
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Field id="b-name" label={org ? 'Organisation name *' : 'Business name *'} wide><input id="b-name" className="field" maxLength={80} autoComplete="organization" value={biz.name} onChange={set('name')} /></Field>
      {!org && <><Field id="b-ph" label="Phone"><input id="b-ph" className="field" inputMode="tel" maxLength={30} value={biz.phone} onChange={set('phone')} /></Field><Field id="b-em" label="Email"><input id="b-em" className="field" type="email" maxLength={80} value={biz.email} onChange={set('email')} /></Field></>}
      <Field id="b-ad" label="Address" wide><input id="b-ad" className="field" maxLength={160} value={biz.address} onChange={set('address')} /></Field>
      {!org && <Field id="b-tax" label="TIN / Tax ID (optional)"><input id="b-tax" className="field" maxLength={40} value={biz.taxId} onChange={set('taxId')} /></Field>}
      <Field id="b-sg" label="Authorised signatory (name)"><input id="b-sg" className="field" maxLength={60} value={biz.signatory} onChange={set('signatory')} /></Field>
      <Field id="b-st" label="Signatory title"><input id="b-st" className="field" maxLength={60} placeholder="Director" value={biz.signatoryTitle} onChange={set('signatoryTitle')} /></Field>
      <div><label className={lab} htmlFor="b-logo">Logo</label><input id="b-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={pick('logo', logoToDataUrl)} className="text-sm" />{biz.logo && <button type="button" className="ml-2 text-xs underline" onClick={() => setBiz({ ...biz, logo: '' })}>Remove</button>}</div>
      <div><label className={lab} htmlFor="b-sig">Signature picture</label><input id="b-sig" type="file" accept="image/png,image/jpeg,image/webp" onChange={pick('signature', signatureToDataUrl)} className="text-sm" />{biz.signature && <button type="button" className="ml-2 text-xs underline" onClick={() => setBiz({ ...biz, signature: '' })}>Remove</button>}<p className="mt-1 text-xs text-slate-600 dark:text-slate-300">A photo of your signature on white paper works well.</p></div>
      {err && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{err}</p>}
    </div>
  );
}

/** Which stamp goes on the document: none, one of your saved stamps, or the design currently open in the stamp studio. */
function StampPicker({ value, onChange, loggedIn, inApp }: { value: string; onChange: (v: string, cfg: StampCfg | null) => void; loggedIn: boolean; inApp: boolean }) {
  const stamps = useStamps(loggedIn); const draft = read<StampCfg | null>(STAMP_DRAFT, null);
  const list = stamps.data?.stamps ?? [];
  const pick = (v: string) => onChange(v, v === 'draft' ? draft : list.find((s) => s.id === v)?.config ?? null);
  useEffect(() => { if (value && value !== 'none') pick(value); }, [stamps.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div><label className={lab} htmlFor="stamp-pick">Digital stamp</label>
      <select id="stamp-pick" className="field" value={value} onChange={(e) => pick(e.target.value)}>
        <option value="none">No stamp</option>{draft?.line1 && <option value="draft">Design from the stamp studio ({draft.line1})</option>}{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">No stamp yet? <Link className="font-semibold underline" to={`${base(inApp)}/stamp`}>Design one</Link> and save it to use it here.</p></div>
  );
}

// ───────────────────────────── stamp studio ─────────────────────────────
export function StampStudio({ inApp = false }: { inApp?: boolean }) {
  useSeo('/documents/stamp', inApp ? { noindex: true } : undefined);
  const { loggedIn } = useAuthed(); const qc = useQueryClient(); const cfgQ = useDocConfig();
  const [cfg, setCfg] = useState<StampCfg>(() => ({ ...newStamp(), ...read<Partial<StampCfg>>(STAMP_DRAFT, {}) }));
  const [name, setName] = useState('My stamp'); const [editing, setEditing] = useState(''); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const stamps = useStamps(loggedIn); const bill = useBilling(loggedIn); const price = cfgQ.data?.prices.stamp ?? 0; const [savedKey, setSavedKey] = useState('');
  const current = stamps.data?.stamps.find((x) => x.id === editing); const dirty = !!editing && JSON.stringify(cfg) !== savedKey; const [gKey, setGKey] = useState(() => read<string>('vbd.stampunlock.v1', ''));
  const unlocked = (!!current?.unlocked && !dirty) || (!loggedIn && !!gKey && gKey === JSON.stringify(clean(cfg)));   // downloads open only for a saved design that has been paid for (or is free for you)
  const unlock = useMutation({ mutationFn: () => api(`/docs/stamps/${editing}/unlock`, { method: 'POST', body: {} }), onSuccess: () => { setMsg('Unlocked. You can download this stamp now.'); qc.invalidateQueries({ queryKey: ['docs-stamps'] }); qc.invalidateQueries({ queryKey: ['docs-billing'] }); }, onError: (e) => setMsg((e as Error).message) });
  useEffect(() => { write(STAMP_DRAFT, cfg); }, [cfg]);
  const set = <K extends keyof StampCfg>(k: K, v: StampCfg[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const off = new Set((cfgQ.data ? STAMP_TEMPLATES.filter((t) => !cfgQ.data!.templates.some((x) => x.id === t.id)) : []).map((t) => t.id));
  const templates = STAMP_TEMPLATES.filter((t) => !off.has(t.id));
  const applyTemplate = (id: string) => { const t = STAMP_TEMPLATES.find((x) => x.id === id)!; setCfg((c) => ({ ...c, ...t.preset, template: id })); };
  const ready = cfg.line1.trim().length > 0;
  const save = useMutation({
    mutationFn: () => (editing ? api<{ stamp: { id: string } }>(`/docs/stamps/${editing}`, { method: 'PUT', body: { name, config: clean(cfg) } }) : api<{ stamp: { id: string } }>('/docs/stamps', { method: 'POST', body: { name, config: clean(cfg) } })),
    onSuccess: (r) => { setEditing(r.stamp.id); setSavedKey(JSON.stringify(cfg)); setMsg('Saved. You can pick it when you make invoices, quotations and certificates.'); qc.invalidateQueries({ queryKey: ['docs-stamps'] }); }, onError: (e) => setMsg((e as Error).message),
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/docs/stamps/${id}`, { method: 'DELETE' }), onSuccess: (_r, id) => { if (id === editing) setEditing(''); qc.invalidateQueries({ queryKey: ['docs-stamps'] }); } });
  const logo = async (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { setErr(''); set('logo', await imageToDataUrl(f, 120, 11_500)); } catch (x) { setErr((x as Error).message); } };
  const png = async () => { try { setErr(''); saveBlob(await stampPng(cfg, 1200), `${cfg.line1.trim().replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() || 'stamp'}-stamp.png`); } catch (x) { setErr((x as Error).message); } };
  const forReceipts = async () => {
    setErr(''); setMsg(''); const u = await stampPngFit(cfg).catch(() => null);
    if (!u) return setErr('This design is too detailed for receipts. Remove the logo or shorten the words and try again.');
    write(RECEIPT_BIZ, { ...read<Record<string, unknown>>(RECEIPT_BIZ, {}), stamp: u }); setMsg('Done. Your Receipts will now carry this stamp.');
  };
  const centerLine = (i: number) => cfg.center[i] ?? '';
  const setCenter = (i: number, v: string) => { const c = [...cfg.center]; while (c.length < 3) c.push(''); c[i] = v; set('center', c); };
  const checker = { backgroundImage: 'linear-gradient(45deg,#e5e7eb 25%,transparent 25%),linear-gradient(-45deg,#e5e7eb 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e7eb 75%),linear-gradient(-45deg,transparent 75%,#e5e7eb 75%)', backgroundSize: '16px 16px', backgroundPosition: '0 0,0 8px,8px -8px,-8px 0', backgroundColor: '#fff' };
  return (
    <div className="space-y-4">
      <section className={card} aria-labelledby="st-prev">
        <h2 id="st-prev" className="font-display text-lg font-bold">Your stamp</h2>
        <div className="mt-3 grid min-h-[230px] place-items-center rounded-xl border border-slate-200 p-4 dark:border-white/10" style={checker} aria-live="polite">{ready ? <div className="relative"><Stamp cfg={cfg} px={230} />{!unlocked && <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center text-2xl font-black tracking-widest text-slate-500/30 [transform:rotate(-20deg)]">PREVIEW</span>}</div> : <p className="max-w-[16rem] text-center text-sm text-slate-600">Type your business name below and your stamp appears here.</p>}</div>
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">The grey squares show that the background is see-through in the downloaded PNG.</p>
        {unlocked ? <div className="mt-3 flex flex-wrap gap-2">
          <button className={btn} onClick={png}>Download transparent PNG</button>
          <button className={btn2} onClick={() => printDoc('square')}>Print or save as PDF</button>
          <button className={btn2} onClick={forReceipts}>Use on my receipts</button>
        </div> : <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">
          <p className="font-semibold">You can design and preview for free. Downloading is locked.</p>
          {!loggedIn ? <div className="mt-1 space-y-2"><p>Pay {ugx(price)} once to download this exact design as a PNG or PDF. You can also <Link to="/login" className="font-semibold underline">log in</Link> to save it and use it on receipts.</p>
              {price > 0 && <GuestDocPay kind="stamp" data={clean(cfg)} price={price} label="stamp" disabled={!ready} onDone={(r) => { if (r.stampUnlocked) { const k = JSON.stringify(clean(cfg)); setGKey(k); write('vbd.stampunlock.v1', k); setMsg('Unlocked. You can download this stamp now.'); } }} />}</div>
            : !editing || dirty ? <p className="mt-1">Save the stamp first (in “Saved stamps” below). Then you can unlock the download{price > 0 && !bill.data?.admin ? ` for ${ugx(price)}` : ''}.</p>
            : <><p className="mt-1">{bill.data?.admin ? 'Free for administrators.' : price > 0 ? `Pay ${ugx(price)} once from your wallet to download this design as PNG or PDF, or use it on Receipts. Wallet: ${ugx(bill.data?.balance ?? 0)}. Changing the design locks it again.` : 'Free to unlock.'}</p>
              <button className={`${btn} mt-2`} disabled={unlock.isPending || !ready} onClick={() => { setMsg(''); unlock.mutate(); }}>{unlock.isPending ? 'Unlocking…' : price > 0 && !bill.data?.admin ? `Unlock download · ${ugx(price)}` : 'Unlock download'}</button>
              {msg.includes('Add money') || unlock.error ? <p className="mt-1"><Link to="/shop" className="font-semibold underline">Add money</Link></p> : null}</>}
        </div>}
        {msg && <p role="status" className="mt-2 text-sm text-emerald-800 dark:text-emerald-300">{msg}</p>}{err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
      </section>
      <section className={card} aria-labelledby="st-biz">
        <h2 id="st-biz" className="font-display text-lg font-bold">Business details</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field id="st-tpl" label="Start from a template" wide><select id="st-tpl" className="field" value={cfg.template} onChange={(e) => applyTemplate(e.target.value)}>{templates.map((t) => <option key={t.id} value={t.id}>{t.label} · {t.hint}</option>)}</select></Field>
          <Field id="st-l1" label="Business name *" wide><input id="st-l1" className="field" maxLength={40} value={cfg.line1} onChange={(e) => set('line1', e.target.value)} placeholder="Mama Joy Traders Ltd" /></Field>
          <Field id="st-l2" label="Registration details or place" wide><input id="st-l2" className="field" maxLength={40} value={cfg.line2} onChange={(e) => set('line2', e.target.value)} placeholder="Reg. No. 80020001234 or Entebbe, Uganda" /></Field>
          {[0, 1, 2].map((i) => <Field key={i} id={`st-c${i}`} label={`Middle words, line ${i + 1}${i ? ' (optional)' : ''}`}><input id={`st-c${i}`} className="field" maxLength={24} value={centerLine(i)} onChange={(e) => setCenter(i, e.target.value)} placeholder={i === 0 ? 'PAID' : ''} /></Field>)}
          <div><label className={lab} htmlFor="st-logo">Logo in the middle (optional)</label><input id="st-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={logo} className="text-sm" />{cfg.logo && <button type="button" className="ml-2 text-xs underline" onClick={() => set('logo', undefined)}>Remove</button>}</div>
        </div>
      </section>
      <section className={card} aria-labelledby="st-look">
        <h2 id="st-look" className="font-display text-lg font-bold">Look</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field id="st-sh" label="Shape"><select id="st-sh" className="field" value={cfg.shape} onChange={(e) => set('shape', e.target.value as StampCfg['shape'])}>{STAMP_SHAPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="st-ft" label="Lettering"><select id="st-ft" className="field" value={cfg.font} onChange={(e) => set('font', e.target.value as StampCfg['font'])}>{STAMP_FONTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="st-bd" label="Border"><select id="st-bd" className="field" value={cfg.border} onChange={(e) => set('border', e.target.value as StampCfg['border'])}>{STAMP_BORDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div><span className={lab}>Ink colour</span><div className="flex flex-wrap items-center gap-2">{INK.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={cfg.color === c} onClick={() => set('color', c)} className={`h-8 w-8 rounded-full border-2 ${cfg.color === c ? 'border-slate-900 dark:border-white' : 'border-transparent'}`} style={{ background: c }} />)}<input aria-label="Custom colour" type="color" value={cfg.color} onChange={(e) => set('color', e.target.value)} className="h-8 w-10 rounded" /></div></div>
          <Field id="st-tilt" label={`Tilt: ${cfg.tilt}°`}><input id="st-tilt" type="range" min={-20} max={20} value={cfg.tilt} onChange={(e) => set('tilt', Number(e.target.value))} className="w-full" /></Field>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={cfg.star} onChange={(e) => set('star', e.target.checked)} /> Decorative stars</label>
        </div>
      </section>
      <section className={card} aria-labelledby="st-save">
        <h2 id="st-save" className="font-display text-lg font-bold">Saved stamps</h2>
        {!loggedIn ? <p className="mt-2 text-sm">Your design is kept on this phone. <Link to="/login" className="font-semibold underline">Log in</Link> or <Link to="/register" className="font-semibold underline">create a free account</Link> to save stamps and put them on your invoices, quotations and certificates.</p> : <>
          <div className="mt-3 flex flex-wrap gap-2"><input aria-label="Stamp name" className="field max-w-[14rem]" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className={btn} disabled={!ready || !name.trim() || save.isPending} onClick={() => { setMsg(''); save.mutate(); }}>{editing ? 'Save changes' : 'Save this stamp'}</button>{editing && <button className={btn2} onClick={() => setEditing('')}>Save as new</button>}</div>
          <ul className="mt-3 divide-y divide-slate-200 dark:divide-white/10">{(stamps.data?.stamps ?? []).map((s) => <li key={s.id} className="flex items-center gap-3 py-2"><Stamp cfg={s.config} px={56} flat /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{s.name}</span><button className="text-sm font-semibold underline" onClick={() => { setCfg({ ...newStamp(), ...s.config }); setSavedKey(JSON.stringify({ ...newStamp(), ...s.config })); setName(s.name); setEditing(s.id); setMsg(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button><button className="text-sm text-red-700 underline" onClick={() => { if (window.confirm(`Delete the stamp “${s.name}”? Documents already made keep their stamp.`)) del.mutate(s.id); }}>Delete</button></li>)}
            {stamps.data && !stamps.data.stamps.length && <li className="py-2 text-sm text-slate-600 dark:text-slate-300">No saved stamps yet.</li>}</ul></>}
      </section>
      {ready && unlocked && <PrintRoot><div style={{ textAlign: 'center', padding: '30mm 0' }}><Stamp cfg={cfg} px={420} /></div></PrintRoot>}
    </div>
  );
}

// ───────────────────────────── invoice and quotation ─────────────────────────────
interface Row { name: string; detail: string; qty: string; unit: string }
interface Draft { currency: string; customer: { name: string; phone: string; email: string; address: string; taxId: string }; rows: Row[]; discType: 'percent' | 'amount'; discVal: string; taxRate: string; taxMode: 'none' | 'exclusive' | 'inclusive'; template: string; reference: string; pay: string; terms: string; note: string; dueDate: string; validDays: string; paid: string; stampId: string }
const emptyDraft = (kind: Kind): Draft => ({ currency: 'UGX', customer: { name: '', phone: '', email: '', address: '', taxId: '' }, rows: [{ name: '', detail: '', qty: '1', unit: '' }], discType: 'amount', discVal: '', taxRate: '0', taxMode: 'none', template: 'doc-classic', reference: '', pay: '', terms: '', note: '', dueDate: plusDays(todayKampala(), 14), validDays: '30', paid: '', stampId: 'none', });
const money = (minor: number, exp: number) => (minor / 10 ** exp).toString();

export function SaleMaker({ kind, inApp = false }: { kind: 'invoice' | 'quotation'; inApp?: boolean }) {
  useSeo(`/documents/${kind}`, inApp ? { noindex: true } : undefined);
  const nav = useNavigate(); const qc = useQueryClient(); const [sp] = useSearchParams(); const { loggedIn } = useAuthed(); const cfgQ = useDocConfig(); const bill = useBilling(loggedIn);
  const [biz, setBiz] = useBiz(); const [d, setD] = useState<Draft>(() => { const dflt = read<{ pay?: string; terms?: string }>('vbd.defaults.v1', {}); return { ...emptyDraft(kind), pay: dflt.pay ?? '', terms: dflt.terms ?? '', ...read<Partial<Draft>>(`vbd.draft.${kind}`, {}) }; });
  const [stamp, setStamp] = useState<StampCfg | null>(null); const from = sp.get('from');
  useEffect(() => { write(`vbd.draft.${kind}`, d); }, [d, kind]);
  const src = useQuery({ queryKey: ['doc', from], enabled: !!from && loggedIn, queryFn: () => api<{ document: DocRec }>(`/docs/${from}`) });
  useEffect(() => {          // "Duplicate": the same details as an earlier document, a fresh number and date
    const s = src.data?.document; if (!s || s.kind === 'certificate') return; const m = s.data.meta ?? {}; const c = s.data.customer ?? {};
    setBiz({ ...EMPTY_BIZ, ...s.data.business }); setStamp(s.data.stamp ?? null);
    setD((x) => ({ ...x, currency: s.currency, customer: { name: c.name ?? '', phone: c.phone ?? '', email: c.email ?? '', address: c.address ?? '', taxId: c.taxId ?? '' }, rows: s.data.lines.map((l: any) => ({ name: l.name, detail: l.detail ?? '', qty: String(l.qty), unit: money(l.unit, s.exp) })),
      discType: m.discount?.type ?? 'amount', discVal: m.discount?.value ? (m.discount.type === 'percent' ? String(m.discount.value) : money(m.discount.value, s.exp)) : '', taxRate: String(m.taxRate ?? 0), taxMode: m.taxMode ?? 'none', template: m.template ?? 'doc-classic', reference: m.reference ?? '', pay: m.paymentInstructions ?? '', terms: m.terms ?? '', note: m.note ?? '', stampId: 'none', paid: '' }));
  }, [src.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const exp = expOf(d.currency); const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const items = d.rows.filter((r) => r.name.trim() && toMinor(r.qty, 3) > 0).map((r) => ({ name: r.name.trim(), detail: r.detail.trim(), qty: Number(r.qty.replace(/,/g, '')), unit: toMinor(r.unit, exp) })).filter((r) => Number.isFinite(r.qty) && r.qty > 0);
  const discount = { type: d.discType, value: d.discType === 'percent' ? Math.min(100, Number(d.discVal) || 0) : toMinor(d.discVal, exp) };
  const taxRate = Math.min(100, Math.max(0, Number(d.taxRate) || 0));
  const c = useMemo(() => calc({ items, discount, taxRate, taxMode: d.taxMode }), [JSON.stringify(items), discount.type, discount.value, taxRate, d.taxMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const paid = Math.min(toMinor(d.paid, exp), c.total);
  const preview: DocRec = { kind, number: kind === 'invoice' ? 'INV-00000' : 'QUO-00000', code: null, currency: d.currency, exp, party: d.customer.name || 'Customer name', subtotal: c.subtotal, discount: c.discount, tax: c.tax, total: c.total, paid: kind === 'invoice' ? paid : 0, balance: kind === 'invoice' ? Math.max(0, c.total - paid) : 0, workflow: 'unpaid', standing: 'valid', validUntil: kind === 'quotation' ? plusDays(todayKampala(), Number(d.validDays) || 30) : null, issuedAt: new Date().toISOString(),
    data: { business: { ...biz, name: biz.name || 'Your business name' }, stamp, customer: { ...d.customer, name: d.customer.name || 'Customer name' }, lines: c.lines.map((l, i) => ({ ...l, detail: items[i]?.detail || null })), meta: { taxRate, taxMode: d.taxMode, discount, template: d.template, reference: d.reference, paymentInstructions: d.pay, terms: d.terms, note: d.note, dueDate: kind === 'invoice' ? d.dueDate : null } } };
  const payload = () => ({ business: clean(biz), stamp: stamp ? clean(stamp) : undefined, customer: clean(d.customer), currency: d.currency, items: items.map((i) => clean(i)), discount, taxRate, taxMode: d.taxMode, template: d.template, reference: d.reference || undefined, paymentInstructions: d.pay || undefined, terms: d.terms || undefined, note: d.note || undefined,
      ...(kind === 'invoice' ? { dueDate: d.dueDate || undefined, paid: paid || undefined } : { validDays: Math.min(365, Math.max(1, Math.round(Number(d.validDays) || 30))) }) });
  const [guestDoc, setGuestDoc] = useState<DocRec | null>(null);
  const issue = useMutation({
    mutationFn: () => api<{ document: DocRec }>(`/docs/${kind}`, { method: 'POST', body: { business: clean(biz), stamp: stamp ? clean(stamp) : undefined, customer: clean(d.customer), currency: d.currency, items: items.map((i) => clean(i)), discount, taxRate, taxMode: d.taxMode, template: d.template, reference: d.reference || undefined, paymentInstructions: d.pay || undefined, terms: d.terms || undefined, note: d.note || undefined,
      ...(kind === 'invoice' ? { dueDate: d.dueDate || undefined, paid: paid || undefined } : { validDays: Math.min(365, Math.max(1, Math.round(Number(d.validDays) || 30))) }) } }),
    onSuccess: (r) => { write('vbd.defaults.v1', { pay: d.pay, terms: d.terms }); try { localStorage.removeItem(`vbd.draft.${kind}`); } catch { /* optional */ } qc.invalidateQueries({ queryKey: ['docs-billing'] }); qc.invalidateQueries({ queryKey: ['docs-list'] }); nav(`/my-documents/${r.document.id}`); },
  });
  const ok = !!biz.name.trim() && !!d.customer.name.trim() && items.length > 0;
  const label = KIND_WORD[kind]; const tplOn = (id: string) => !cfgQ.data || cfgQ.data.templates.some((t) => t.id === id);
  const row = (i: number, patch: Partial<Row>) => set('rows', d.rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  if (guestDoc) return <GuestDocResult d={guestDoc} onNew={() => { setGuestDoc(null); window.location.reload(); }} />;
  return (
    <div className="space-y-4">
      <section className={card} aria-labelledby="m-biz"><h2 id="m-biz" className="font-display text-lg font-bold">1. Your business</h2><BizFields biz={biz} setBiz={setBiz} />
        <div className="mt-3"><StampPicker value={d.stampId} loggedIn={loggedIn} inApp={inApp} onChange={(v, cfg) => { set('stampId', v); setStamp(cfg); }} /></div></section>
      <section className={card} aria-labelledby="m-cus"><h2 id="m-cus" className="font-display text-lg font-bold">2. {kind === 'invoice' ? 'Customer' : 'Who is it for'}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field id="c-name" label="Name *" wide><input id="c-name" className="field" maxLength={80} value={d.customer.name} onChange={(e) => set('customer', { ...d.customer, name: e.target.value })} /></Field>
          <Field id="c-ph" label="Phone"><input id="c-ph" className="field" inputMode="tel" maxLength={30} value={d.customer.phone} onChange={(e) => set('customer', { ...d.customer, phone: e.target.value })} /></Field>
          <Field id="c-em" label="Email"><input id="c-em" type="email" className="field" maxLength={80} value={d.customer.email} onChange={(e) => set('customer', { ...d.customer, email: e.target.value })} /></Field>
          <Field id="c-ad" label="Address" wide><input id="c-ad" className="field" maxLength={160} value={d.customer.address} onChange={(e) => set('customer', { ...d.customer, address: e.target.value })} /></Field>
        </div></section>
      <section className={card} aria-labelledby="m-items"><h2 id="m-items" className="font-display text-lg font-bold">3. Products and services</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3"><Field id="m-cur" label="Currency"><select id="m-cur" className="field" value={d.currency} onChange={(e) => set('currency', e.target.value)}>{CURRENCIES.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}</select></Field></div>
        <ul className="mt-3 space-y-3">{d.rows.map((r, i) => <li key={i} className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
          <div className="grid grid-cols-[1fr_5rem_7rem] gap-2"><input aria-label={`Item ${i + 1} name`} className="field" placeholder="Item or service" maxLength={100} value={r.name} onChange={(e) => row(i, { name: e.target.value })} /><input aria-label={`Item ${i + 1} quantity`} className="field" inputMode="decimal" placeholder="Qty" value={r.qty} onChange={(e) => row(i, { qty: e.target.value })} /><input aria-label={`Item ${i + 1} unit price`} className="field" inputMode="decimal" placeholder="Unit price" value={r.unit} onChange={(e) => row(i, { unit: e.target.value })} /></div>
          <input aria-label={`Item ${i + 1} details`} className="field mt-2" placeholder="Details (optional)" maxLength={160} value={r.detail} onChange={(e) => row(i, { detail: e.target.value })} />
          {d.rows.length > 1 && <div className="mt-2 text-right text-xs"><button type="button" className="text-red-700 underline" onClick={() => set('rows', d.rows.filter((_, k) => k !== i))}>Remove this item</button></div>}</li>)}</ul>
        {d.rows.length < 60 && <button type="button" className={`${btn2} mt-3`} onClick={() => set('rows', [...d.rows, { name: '', detail: '', qty: '1', unit: '' }])}>Add another item</button>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field id="m-dt" label="Discount"><div className="flex gap-2"><select aria-label="Discount type" className="field max-w-[7rem]" value={d.discType} onChange={(e) => set('discType', e.target.value as Draft['discType'])}><option value="amount">Amount</option><option value="percent">Percent</option></select><input id="m-dt" className="field" inputMode="decimal" value={d.discVal} onChange={(e) => set('discVal', e.target.value)} /></div></Field>
          <Field id="m-tx" label="Tax"><div className="flex gap-2"><select aria-label="Tax mode" className="field" value={d.taxMode} onChange={(e) => set('taxMode', e.target.value as Draft['taxMode'])}><option value="none">No tax</option><option value="exclusive">Added on top</option><option value="inclusive">Already in prices</option></select>{d.taxMode !== 'none' && <input id="m-tx" aria-label="Tax rate percent" className="field max-w-[6rem]" inputMode="decimal" value={d.taxRate} onChange={(e) => set('taxRate', e.target.value)} />}</div></Field>
        </div></section>
      <section className={card} aria-labelledby="m-more"><h2 id="m-more" className="font-display text-lg font-bold">4. Payment and terms</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {kind === 'invoice' ? <><Field id="m-due" label="Due date"><input id="m-due" type="date" className="field" value={d.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></Field><Field id="m-paid" label="Already paid (optional)"><input id="m-paid" className="field" inputMode="decimal" value={d.paid} onChange={(e) => set('paid', e.target.value)} /></Field></>
            : <Field id="m-val" label="Valid for (days)"><input id="m-val" className="field" inputMode="numeric" value={d.validDays} onChange={(e) => set('validDays', e.target.value.replace(/\D/g, '').slice(0, 3))} /></Field>}
          <Field id="m-ref" label={kind === 'invoice' ? 'Reference or PO number (optional)' : 'Reference (optional)'}><input id="m-ref" className="field" maxLength={60} value={d.reference} onChange={(e) => set('reference', e.target.value)} /></Field>
          <Field id="m-pay" label="How the customer should pay" wide><textarea id="m-pay" className="field min-h-[4.5rem]" maxLength={500} placeholder="MTN MoMo 0770 000 000 (Mama Joy Traders), or bank details" value={d.pay} onChange={(e) => set('pay', e.target.value)} /></Field>
          <Field id="m-terms" label="Terms and conditions (optional)" wide><textarea id="m-terms" className="field min-h-[4.5rem]" maxLength={800} value={d.terms} onChange={(e) => set('terms', e.target.value)} /></Field>
          <Field id="m-tpl" label="Layout"><select id="m-tpl" className="field" value={d.template} onChange={(e) => set('template', e.target.value)}>{DOC_TEMPLATES.filter((t) => tplOn(t.id)).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
        </div></section>
      <section className={card} aria-labelledby="m-prev"><h2 id="m-prev" className="font-display text-lg font-bold">Preview</h2><div className="mt-3 overflow-x-auto"><DocView d={preview} /></div></section>
      <section className={`${card} space-y-2`}>
        <Cost kind={kind} bill={loggedIn ? bill.data : undefined} prices={cfgQ.data?.prices} />
        <Err e={issue.error} />
        {loggedIn ? <button className={`${btn} w-full`} disabled={!ok || issue.isPending} onClick={() => issue.mutate()}>{issue.isPending ? 'Making it…' : `Issue ${label}`}</button> : <div className="space-y-2">{cfgQ.data && cfgQ.data.prices[kind] > 0 && <GuestDocPay kind={kind} data={payload()} price={cfgQ.data.prices[kind]} label={label} disabled={!ok} onDone={(r) => { if (r.document) { setGuestDoc(r.document); try { localStorage.removeItem(`vbd.draft.${kind}`); } catch { /* optional */ } window.scrollTo({ top: 0 }); } }} />}
          <p className="text-center text-sm"><Link to="/login" className="font-semibold underline">Log in</Link> {cfgQ.data && cfgQ.data.prices[kind] > 0 ? 'to use your free one and keep a list of your documents.' : 'to issue your ' + label + '.'}</p></div>}
        {!ok && <p className="text-xs text-slate-600 dark:text-slate-300">Add your business name, the customer’s name and at least one item with a name.</p>}
        {!loggedIn && <p className="text-xs text-slate-600 dark:text-slate-300">What you typed is kept on this phone, so it will be here when you come back.</p>}
      </section>
    </div>
  );
}
const KIND_WORD: Record<Kind, string> = { invoice: 'invoice', quotation: 'quotation', certificate: 'certificate' };

// ───────────────────────────── certificate (one, or many from a list) ─────────────────────────────
interface CDraft { certType: string; title: string; recipient: string; description: string; issueDate: string; expiresOn: string; s2name: string; s2title: string; template: string; stampId: string }
const emptyCert = (): CDraft => ({ certType: 'completion', title: '', recipient: '', description: '', issueDate: todayKampala(), expiresOn: '', s2name: '', s2title: '', template: 'cert-classic', stampId: 'none' });

export function CertificateMaker({ inApp = false }: { inApp?: boolean }) {
  useSeo('/documents/certificate', inApp ? { noindex: true } : undefined);
  const nav = useNavigate(); const qc = useQueryClient(); const { loggedIn } = useAuthed(); const cfgQ = useDocConfig(); const bill = useBilling(loggedIn);
  const [biz, setBiz] = useBiz(); const [d, setD] = useState<CDraft>(() => ({ ...emptyCert(), ...read<Partial<CDraft>>('vbd.draft.certificate', {}) })); const [stamp, setStamp] = useState<StampCfg | null>(null);
  const [mode, setMode] = useState<'one' | 'bulk'>('one'); const [text, setText] = useState(''); const file = useRef<HTMLInputElement>(null); const [fileErr, setFileErr] = useState('');
  useEffect(() => { write('vbd.draft.certificate', d); }, [d]);
  const set = <K extends keyof CDraft>(k: K, v: CDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const type = CERT_TYPES.find((t) => t.id === d.certType)!;
  const sigs = [{ name: biz.signatory ?? '', title: biz.signatoryTitle ?? '' }, { name: d.s2name, title: d.s2title }].filter((s) => s.name.trim()).map((s) => clean({ name: s.name.trim(), title: s.title.trim() }));
  const common = { business: clean(biz), stamp: stamp ? clean(stamp) : undefined, certType: d.certType, title: d.title || undefined, description: d.description || undefined, issueDate: d.issueDate || undefined, expiresOn: d.expiresOn || undefined, signatories: sigs, template: d.template };
  const names = useMemo(() => parseNames(text), [text]);
  const preview: DocRec = { kind: 'certificate', number: 'CERT-00000', code: null, currency: 'UGX', exp: 0, party: d.recipient, subtotal: 0, discount: 0, tax: 0, total: 0, paid: 0, balance: 0, workflow: '', standing: 'valid', validUntil: d.expiresOn || null, issuedAt: new Date().toISOString(), data: { ...common, business: { ...biz, name: biz.name || 'Your organisation' }, stamp, recipient: mode === 'bulk' ? names.rows[0]?.recipient || 'Recipient name' : d.recipient || 'Recipient name', signatories: sigs, issueDate: d.issueDate || todayKampala() } };
  const [guestDoc, setGuestDoc] = useState<DocRec | null>(null);
  const one = useMutation({ mutationFn: () => api<{ document: DocRec }>('/docs/certificate', { method: 'POST', body: { ...common, recipient: d.recipient.trim() } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['docs-billing'] }); qc.invalidateQueries({ queryKey: ['docs-list'] }); nav(`/my-documents/${r.document.id}`); } });
  const bulk = useMutation({ mutationFn: () => api<{ created: { id: string; number: string; code: string; recipient: string }[]; failed: { recipient: string; reason: string }[]; stopped: string | null; chargedUgx: number }>('/docs/certificate/bulk', { method: 'POST', body: { ...common, rows: names.rows } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['docs-billing'] }); qc.invalidateQueries({ queryKey: ['docs-list'] }); } });
  const readFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setFileErr('');
    if (/\.xlsx?$/i.test(f.name)) return setFileErr('Excel files (.xlsx) cannot be read directly. In Excel choose Save As → CSV, or copy the cells and paste them into the box.');
    if (f.size > 200_000) return setFileErr('That file is too big. A run can hold up to 100 people.');
    setText(await f.text());
  };
  const ok = !!biz.name.trim(); const tplOn = (id: string) => !cfgQ.data || cfgQ.data.templates.some((t) => t.id === id);
  const res = bulk.data;
  const resultCsv = () => saveBlob(new Blob([['Name,Certificate number,Verification code', ...(res?.created ?? []).map((c) => `"${c.recipient.replace(/"/g, '""')}",${c.number},${c.code}`)].join('\n')], { type: 'text/csv' }), 'certificates.csv');
  if (guestDoc) return <GuestDocResult d={guestDoc} onNew={() => { setGuestDoc(null); window.location.reload(); }} />;
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="One or many" className="flex gap-2">{(['one', 'bulk'] as const).map((m) => <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-xl px-4 py-2 text-sm font-semibold ${mode === m ? 'bg-boost-btn text-white' : 'border border-slate-300 dark:border-white/15'}`}>{m === 'one' ? 'One certificate' : 'Many from a list'}</button>)}</div>
      <section className={card} aria-labelledby="c-org"><h2 id="c-org" className="font-display text-lg font-bold">1. Your organisation</h2><BizFields biz={biz} setBiz={setBiz} org />
        <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field id="c-s2" label="Second signatory (optional)"><input id="c-s2" className="field" maxLength={60} value={d.s2name} onChange={(e) => set('s2name', e.target.value)} /></Field><Field id="c-s2t" label="Their title"><input id="c-s2t" className="field" maxLength={60} value={d.s2title} onChange={(e) => set('s2title', e.target.value)} /></Field></div>
        <div className="mt-3"><StampPicker value={d.stampId} loggedIn={loggedIn} inApp={inApp} onChange={(v, cfg) => { set('stampId', v); setStamp(cfg); }} /></div></section>
      <section className={card} aria-labelledby="c-det"><h2 id="c-det" className="font-display text-lg font-bold">2. The certificate</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field id="c-type" label="Type"><select id="c-type" className="field" value={d.certType} onChange={(e) => set('certType', e.target.value)}>{CERT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
          <Field id="c-tpl" label="Design"><select id="c-tpl" className="field" value={d.template} onChange={(e) => set('template', e.target.value)}>{CERT_TEMPLATES.filter((t) => tplOn(t.id)).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
          <Field id="c-title" label={`Heading (default: ${type.heading})`} wide><input id="c-title" className="field" maxLength={80} value={d.title} onChange={(e) => set('title', e.target.value)} /></Field>
          {mode === 'one' && <Field id="c-name" label="Recipient name *" wide><input id="c-name" className="field" maxLength={80} value={d.recipient} onChange={(e) => set('recipient', e.target.value)} /></Field>}
          <Field id="c-desc" label={mode === 'bulk' ? 'Award description (same for everyone unless the list has its own)' : 'Award description'} wide><textarea id="c-desc" className="field min-h-[4.5rem]" maxLength={400} placeholder={type.text} value={d.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <Field id="c-date" label="Issue date"><input id="c-date" type="date" className="field" value={d.issueDate} onChange={(e) => set('issueDate', e.target.value)} /></Field>
          <Field id="c-exp" label="Expires on (optional)"><input id="c-exp" type="date" className="field" value={d.expiresOn} onChange={(e) => set('expiresOn', e.target.value)} /></Field>
        </div></section>
      {mode === 'bulk' && <section className={card} aria-labelledby="c-list"><h2 id="c-list" className="font-display text-lg font-bold">3. The list</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">One person per line. Column 1 is the name; an optional column 2 is a line of text just for that person. Up to 100 people.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2"><input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={readFile} aria-label="Upload a CSV file" className="text-sm" /></div>
        <label className={`${lab} mt-3`} htmlFor="c-paste">Or paste names (you can copy cells straight from Excel)</label>
        <textarea id="c-paste" className="field min-h-[9rem] font-mono text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Amina Nakato\nBen Okello\nCora Namutebi'} />
        {fileErr && <p role="alert" className="mt-2 text-sm text-red-700">{fileErr}</p>}
        <p className="mt-2 text-sm" aria-live="polite"><b>{names.rows.length}</b> {names.rows.length === 1 ? 'person' : 'people'} found{names.skipped > 0 ? `, ${names.skipped} skipped (empty or beyond 100)` : ''}.{names.rows.length > 0 && <> First: {names.rows.slice(0, 3).map((r) => r.recipient).join(', ')}{names.rows.length > 3 ? '…' : ''}</>}</p></section>}
      <section className={card} aria-labelledby="c-prev"><h2 id="c-prev" className="font-display text-lg font-bold">Preview</h2><div className="mt-3"><DocView d={preview} /></div></section>
      <section className={`${card} space-y-2`}>
        <Cost kind="certificate" count={mode === 'bulk' ? Math.max(1, names.rows.length) : 1} bill={loggedIn ? bill.data : undefined} prices={cfgQ.data?.prices} />
        <Err e={mode === 'one' ? one.error : bulk.error} />
        {loggedIn ? (mode === 'one'
          ? <button className={`${btn} w-full`} disabled={!ok || !d.recipient.trim() || one.isPending} onClick={() => one.mutate()}>{one.isPending ? 'Making it…' : 'Issue certificate'}</button>
          : <button className={`${btn} w-full`} disabled={!ok || !names.rows.length || bulk.isPending} onClick={() => { if (window.confirm(`Issue ${names.rows.length} certificate${names.rows.length === 1 ? '' : 's'}? Each one gets its own number, code and QR.`)) bulk.mutate(); }}>{bulk.isPending ? 'Making certificates…' : `Issue ${names.rows.length || ''} certificates`}</button>)
          : <div className="space-y-2">{mode === 'one' && cfgQ.data && cfgQ.data.prices.certificate > 0 && <GuestDocPay kind="certificate" data={{ ...common, recipient: d.recipient.trim() }} price={cfgQ.data.prices.certificate} label="certificate" disabled={!ok || !d.recipient.trim()} onDone={(r) => { if (r.document) { setGuestDoc(r.document); window.scrollTo({ top: 0 }); } }} />}
          <p className="text-center text-sm"><Link to="/login" className="font-semibold underline">Log in</Link> {mode === 'bulk' ? 'to make many certificates from a list.' : 'to use your free one and make many at once.'}</p></div>}
        {!ok && <p className="text-xs text-slate-600 dark:text-slate-300">Add your organisation’s name first.</p>}
      </section>
      {res && <section className={card} aria-live="polite" aria-labelledby="c-res"><h2 id="c-res" className="font-display text-lg font-bold">{res.created.length} certificate{res.created.length === 1 ? '' : 's'} issued</h2>
        {res.stopped === 'insufficient' && <p className="mt-1 text-sm text-red-700 dark:text-red-300">Your wallet ran out of money, so the rest were not made and nothing extra was charged. <Link className="font-semibold underline" to="/shop">Add money</Link> and run the remaining names again.</p>}
        {res.failed.length > 0 && <p className="mt-1 text-sm text-red-700">{res.failed.length} could not be made: {res.failed.slice(0, 5).map((f) => f.recipient).join(', ')}.</p>}
        <div className="mt-3 flex gap-2"><button className={btn2} onClick={resultCsv}>Download the list with codes (CSV)</button></div>
        <ul className="mt-3 max-h-72 divide-y divide-slate-200 overflow-y-auto dark:divide-white/10">{res.created.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span className="min-w-0 truncate">{c.recipient}</span><Link className="shrink-0 font-semibold underline" to={`/my-documents/${c.id}`}>{c.number}</Link></li>)}</ul></section>}
    </div>
  );
}
void certSvg;
