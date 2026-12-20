import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { useSeo } from '../../seo/useSeo';
import { DirectPaySheet } from '../../components/DirectPay';
import { ReceiptView } from '../../components/ReceiptView';
import {
  CURRENCIES, METHODS, TEMPLATES, calc, expOf, fmtMoney, fromSaved, logoToDataUrl, signatureToDataUrl, stampToDataUrl, methodLabel, printReceipt, receiptText, templateOf, toMinor,
  type PaperSize, type ReceiptDoc,
} from '../../lib/receipt';

const DRAFT = 'vbr.draft.v1', KEY = 'vbr.business.v1', RECENT = 'vbr.recent.v1', COUNTER = 'vbr.counter.v1', PRODUCTS = 'vbr.products.v1';
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is optional */ } };

interface Biz { name: string; address: string; phone: string; email: string; taxId: string; logo: string; stamp: string; signature: string; signatory: string; signatoryTitle: string }
/** Pictures bigger than the server accepts (old or oversized) are left off rather than breaking the save. */
const fitBiz = (b: Biz): Biz => ({ ...b, logo: b.logo.length <= 16_000 ? b.logo : '', stamp: b.stamp.length <= 16_000 ? b.stamp : '', signature: b.signature.length <= 12_000 ? b.signature : '' });
interface Settings { currency: string; template: string; prefix: string; taxRate: string; taxMode: 'none' | 'exclusive' | 'inclusive'; method: string; footer: string }
interface Row { name: string; qty: string; unit: string }
interface Billing { admin: boolean; priceUgx: number; trialTotal: number; trialUsed: number; trialLeft: number; balance: number; paymentNeeded: boolean }
const EMPTY_BIZ: Biz = { name: '', address: '', phone: '', email: '', taxId: '', logo: '', stamp: '', signature: '', signatory: '', signatoryTitle: '' };
const EMPTY_SET: Settings = { currency: 'UGX', template: 'retail', prefix: 'RC-', taxRate: '18', taxMode: 'none', method: 'cash', footer: '' };
const origin = () => window.location.origin;
const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-white/10 dark:bg-ink-800';
const lab = 'mb-1 block text-sm font-semibold';

export default function ReceiptsPage({ inApp = false }: { inApp?: boolean }) {
  useSeo('/receipts', inApp ? { noindex: true } : undefined);
  const me = useMe(); const user = me.data;
  const pricing = useQuery({ queryKey: ['receipt-config'], queryFn: () => api<{ priceUgx: number; trialTotal: number }>('/receipts/config'), staleTime: 60_000 });
  const cost = pricing.data ? (pricing.data.priceUgx > 0 ? `Your first ${pricing.data.trialTotal} receipts are free, then UGX ${pricing.data.priceUgx.toLocaleString('en-US')} each, paid with MTN or Airtel Money.` : 'Receipts are free right now.') : '';
  const [tab, setTab] = useState<'new' | 'device' | 'saved' | 'reports'>('new');
  return (
    <div className="wrap py-8">
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{inApp ? 'Receipts' : 'Free receipt generator'}</h1>
      <p className="mt-2 max-w-2xl text-slate-600 dark:text-slate-300">{inApp ? 'Make, stamp, save and verify receipts for your business. Saved receipts are numbered in order and carry a QR code anyone can scan to check them.' : 'Make a clean receipt for any kind of business in under a minute, with your stamp, signature and a QR code that proves it is genuine. Print it, save it as a PDF, or send it on WhatsApp. Log in to keep your receipts, number them automatically and see your sales.'}</p>
      <p className="mt-2 max-w-2xl rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">These are ordinary sales receipts. They are not URA EFRIS fiscal receipts: VAT-registered businesses in Uganda must also issue e-invoices through EFRIS. Every receipt is issued to your account with a number, your stamp and signature, and a QR code that proves it is genuine. You can fill in the form without an account, and log in to issue it. {cost}</p>
      <div role="tablist" aria-label="Receipts" className="mt-5 flex flex-wrap gap-2">
        {([['new', 'New receipt'], ['device', 'On this device'], ...(user ? [['saved', 'My saved receipts'], ['reports', 'Sales report']] : [])] as [typeof tab, string][]).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-white/10'}`}>{l}</button>
        ))}
      </div>
      <div className="mt-5">
        {tab === 'new' && <Maker loggedIn={!!user} />}
        {tab === 'device' && <Device />}
        {tab === 'saved' && user && <Saved />}
        {tab === 'reports' && user && <Reports />}
      </div>
      {!user && !inApp && <p className="mt-8 rounded-2xl bg-brand-50 p-4 text-sm dark:bg-white/5"><Link to="/login" className="font-semibold text-brand-700 underline dark:text-brand-300">Log in</Link> or <Link to="/register" className="font-semibold text-brand-700 underline dark:text-brand-300">create a free account</Link> to save receipts, get automatic numbering, search past sales and download reports.</p>}
      {!inApp && <section className="mt-10 max-w-2xl text-sm text-slate-600 dark:text-slate-300"><h2 className="font-display text-lg font-bold text-ink dark:text-white">Receipts for every kind of business</h2>
        <p className="mt-2">Shops, restaurants, salons, landlords, schools, transport and freelancers all use the same simple flow: add your business details once, list what was sold, choose how it was paid, and print or share. Amounts work in UGX, KES, TZS, RWF, USD and more, with optional VAT or sales tax and discounts. Saved receipts get a code anyone can use to check they are genuine, and a receipt that is cancelled is marked void instead of being deleted.</p></section>}
    </div>
  );
}

/** The same page inside the logged-in app. A named export, because the lazy-loading helper cannot pass props. */
export function ReceiptsInApp() { return <ReceiptsPage inApp />; }

// ───────────────────────────── make a receipt ─────────────────────────────
function Maker({ loggedIn }: { loggedIn: boolean }) {
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ['receipt-config'], queryFn: () => api<{ priceUgx: number; trialTotal: number }>('/receipts/config'), staleTime: 60_000 });
  const profile = useQuery({ queryKey: ['receipt-profile'], enabled: loggedIn, queryFn: () => api<{ profile: any }>('/receipts/profile') });
  const [biz, setBiz] = useState<Biz>(() => ({ ...EMPTY_BIZ, ...read<Partial<Biz>>(KEY + '.biz', {}) }));
  const [set, setSet] = useState<Settings>(() => ({ ...EMPTY_SET, ...read<Partial<Settings>>(KEY + '.set', {}) }));
  const d0 = useMemo(() => read<any>(DRAFT, {}), []);                      // a half-filled receipt survives logging in or a refresh
  const [rows, setRows] = useState<Row[]>(d0.rows?.length ? d0.rows : [{ name: '', qty: '1', unit: '' }]);
  const [cust, setCust] = useState({ name: '', phone: '', email: '', address: '', ...(d0.cust ?? {}) });
  const [extra, setExtra] = useState<Record<string, string>>(d0.extra ?? {});
  const [disc, setDisc] = useState<{ type: 'percent' | 'amount'; value: string }>(d0.disc ?? { type: 'amount', value: '' });
  const [paid, setPaid] = useState<string>(d0.paid ?? ''); const [ref, setRef] = useState<string>(d0.ref ?? ''); const [note, setNote] = useState<string>(d0.note ?? '');
  const [doc, setDoc] = useState<ReceiptDoc | null>(null); const [err, setErr] = useState('');
  const [gate, setGate] = useState(false); const [needPay, setNeedPay] = useState(false); const [orderId, setOrderId] = useState<string | null>(null); const [sheet, setSheet] = useState(false);
  const [guest, setGuest] = useState<{ id: string; token: string } | null>(null); const [gSheet, setGSheet] = useState(false);
  const exp = expOf(set.currency); const tpl = templateOf(set.template);
  const products = useMemo(() => read<Record<string, number>>(PRODUCTS, {}), [doc]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const p = profile.data?.profile; if (p && !biz.name) { setBiz({ ...EMPTY_BIZ, ...p.business }); setSet((s) => ({ ...s, currency: p.currency ?? s.currency, template: p.template ?? s.template, prefix: p.prefix ?? s.prefix, taxRate: String(p.taxRate ?? s.taxRate), taxMode: p.taxMode ?? s.taxMode, method: p.method ?? s.method, footer: p.footer ?? '' })); } }, [profile.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { write(KEY + '.biz', biz); write(KEY + '.set', set); }, [biz, set]);
  useEffect(() => { write(DRAFT, { rows, cust, extra, disc, paid, ref, note }); }, [rows, cust, extra, disc, paid, ref, note]);

  const items = rows.map((r) => ({ name: r.name.trim(), qty: parseFloat(r.qty) || 0, unit: toMinor(r.unit, exp) })).filter((r) => r.name && r.qty > 0);
  const discountIn = { type: disc.type, value: disc.type === 'percent' ? Math.min(100, parseFloat(disc.value) || 0) : toMinor(disc.value, exp) };
  const live = calc({ items, discount: discountIn, taxRate: parseFloat(set.taxRate) || 0, taxMode: set.taxMode, paid: paid.trim() ? toMinor(paid, exp) : undefined });
  const payload = () => ({
    business: Object.fromEntries(Object.entries(fitBiz(biz)).filter(([, v]) => v)), customer: Object.fromEntries(Object.entries(cust).filter(([, v]) => v)), currency: set.currency, items, discount: discountIn,
    taxRate: parseFloat(set.taxRate) || 0, taxMode: set.taxMode, ...(paid.trim() ? { paid: toMinor(paid, exp) } : {}), method: set.method, reference: ref || undefined, note: note || undefined, template: set.template,
    extra: tpl.extra.map((l) => ({ label: l, value: extra[l] ?? '' })).filter((e) => e.value), footer: set.footer || undefined, prefix: set.prefix,
  });

  const billing = useQuery({ queryKey: ['receipt-billing'], enabled: loggedIn, queryFn: () => api<Billing>('/receipts/billing') });
  const bill = billing.data; const price = bill?.priceUgx ?? cfg.data?.priceUgx ?? 0; const trialTotal = bill?.trialTotal ?? cfg.data?.trialTotal ?? 0;
  const finish = (r: any) => {
    try { localStorage.removeItem(DRAFT); } catch { /* storage optional */ }
    const d = fromSaved(r); write(RECENT, [d, ...read<ReceiptDoc[]>(RECENT, [])].slice(0, 20));
    const p = read<Record<string, number>>(PRODUCTS, {}); for (const i of items) if (i.unit > 0) p[i.name] = i.unit; write(PRODUCTS, p);
    setDoc(d); setNeedPay(false); setSheet(false); setOrderId(null); setErr('');
    for (const k of ['receipt-billing', 'receipts', 'wallet']) qc.invalidateQueries({ queryKey: [k] });
    window.scrollTo({ top: 0 });
  };
  const check = () => {
    setErr('');
    if (!biz.name.trim()) { setErr('Add your business name.'); return false; }
    if (!items.length) { setErr('Add at least one item with a name and a price.'); return false; }
    return !(items.some((i) => i.unit <= 0) && !window.confirm('One or more items have no price. Continue?'));
  };
  const issue = useMutation({
    mutationFn: (payWith?: 'wallet') => api<{ receipt: any }>('/receipts', { body: { ...payload(), ...(payWith ? { payWith } : {}) } }),
    onSuccess: (r) => finish(r.receipt),
    onError: (e) => { if (e instanceof ApiError && e.status === 402) { setNeedPay(true); setErr(''); billing.refetch(); } else setErr(e instanceof ApiError ? e.message : 'Could not issue the receipt'); },
  });
  const order = useMutation({
    mutationFn: () => api<{ orderId: string; amountUgx: number }>('/receipts/orders', { body: payload() }),
    onSuccess: (o) => { setOrderId(o.orderId); setSheet(true); },
    onError: (e) => { if (e instanceof ApiError && e.status === 409) issue.mutate(undefined); else setErr(e instanceof ApiError ? e.message : 'Could not start the payment'); },
  });
  const poll = useQuery({ queryKey: ['receipt-order', orderId], enabled: !!orderId, retry: false, refetchInterval: 3000, queryFn: () => api<{ status: string; receipt?: any }>(`/receipts/orders/${orderId}`) });
  useEffect(() => { if (poll.data?.receipt) finish(poll.data.receipt); }, [poll.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const guestOrder = useMutation({
    mutationFn: () => api<{ orderId: string; amountUgx: number; orderToken: string }>('/receipts/guest/orders', { body: payload() }),
    onSuccess: (o) => { setGuest({ id: o.orderId, token: o.orderToken }); setGSheet(true); },
    onError: (e) => setErr(e instanceof ApiError ? e.message : 'Could not start the payment'),
  });
  const gpoll = useQuery({ queryKey: ['receipt-guest', guest?.id], enabled: !!guest, retry: false, refetchInterval: 3000, queryFn: () => api<{ status: string; receipt?: any }>(`/receipts/guest/orders/${guest!.id}`, { headers: { 'X-Order-Token': guest!.token } }) });
  useEffect(() => { if (gpoll.data?.receipt) { finish(gpoll.data.receipt); setGuest(null); setGSheet(false); setGate(false); } }, [gpoll.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const start = () => { if (!check()) return; if (!loggedIn) { setGate(true); return; } issue.mutate(undefined); };
  const label = !loggedIn ? 'Issue receipt' : bill?.admin ? 'Issue receipt (free for admins)' : bill && bill.trialLeft > 0 ? `Issue receipt (free, ${bill.trialLeft} left)` : price > 0 ? `Pay UGX ${price.toLocaleString('en-US')} and issue` : 'Issue receipt (free)';
  const saveBiz = useMutation({ mutationFn: () => api('/receipts/profile', { method: 'PUT', body: { business: Object.fromEntries(Object.entries(fitBiz(biz)).filter(([, v]) => v)), currency: set.currency, taxRate: parseFloat(set.taxRate) || 0, taxMode: set.taxMode, template: set.template, prefix: set.prefix, footer: set.footer || undefined, method: set.method } }) });

  if (doc) return <Done doc={doc} saved={true} price={0} loggedIn={loggedIn} saving={false} err="" onSave={() => {}} onEdit={() => {}}
    onNew={() => { setDoc(null); setRows([{ name: '', qty: '1', unit: '' }]); setCust({ name: '', phone: '', email: '', address: '' }); setExtra({}); setDisc({ type: 'amount', value: '' }); setPaid(''); setRef(''); setNote(''); }} />;

  const inp = (v: string, on: (s: string) => void, extraProps: Record<string, unknown> = {}) => <input className="field" value={v} onChange={(e) => on(e.target.value)} {...extraProps} />;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5">
        <section className={card} aria-labelledby="f-type"><h2 id="f-type" className="font-display text-lg font-bold">1. Type of business</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{TEMPLATES.map((t) => <button key={t.id} type="button" aria-pressed={set.template === t.id} onClick={() => setSet({ ...set, template: t.id })} className={`rounded-xl border p-3 text-left text-sm ${set.template === t.id ? 'border-brand-600 bg-brand-50 dark:bg-brand-600/20' : 'border-slate-200 dark:border-white/10'}`}><b className="block">{t.label}</b><span className="text-xs text-slate-500">{t.hint}</span></button>)}</div></section>

        <section className={card} aria-labelledby="f-biz"><h2 id="f-biz" className="font-display text-lg font-bold">2. Your business</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className={lab} htmlFor="b-name">Business name *</label>{inp(biz.name, (v) => setBiz({ ...biz, name: v }), { id: 'b-name', maxLength: 80, autoComplete: 'organization' })}</div>
            <div><label className={lab} htmlFor="b-ph">Phone</label>{inp(biz.phone, (v) => setBiz({ ...biz, phone: v }), { id: 'b-ph', inputMode: 'tel', maxLength: 30 })}</div>
            <div><label className={lab} htmlFor="b-em">Email</label>{inp(biz.email, (v) => setBiz({ ...biz, email: v }), { id: 'b-em', type: 'email', maxLength: 80 })}</div>
            <div className="sm:col-span-2"><label className={lab} htmlFor="b-ad">Address</label>{inp(biz.address, (v) => setBiz({ ...biz, address: v }), { id: 'b-ad', maxLength: 160 })}</div>
            <div><label className={lab} htmlFor="b-tin">TIN / tax number</label>{inp(biz.taxId, (v) => setBiz({ ...biz, taxId: v }), { id: 'b-tin', maxLength: 40 })}</div>
            <div><label className={lab} htmlFor="b-logo">Logo (optional)</label><input id="b-logo" type="file" accept="image/png,image/jpeg,image/webp" className="field" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setBiz({ ...biz, logo: await logoToDataUrl(f) }); setErr(''); } catch (x) { setErr(x instanceof Error ? x.message : 'Logo problem'); } }} />
              {biz.logo && <button type="button" className="mt-1 text-xs text-red-600 underline" onClick={() => setBiz({ ...biz, logo: '' })}>Remove logo</button>}</div>
            <div><label className={lab} htmlFor="b-stamp">Business stamp (optional)</label><input id="b-stamp" type="file" accept="image/png,image/jpeg,image/webp" className="field" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setBiz({ ...biz, stamp: await stampToDataUrl(f) }); setErr(''); } catch (x) { setErr(x instanceof Error ? x.message : 'Stamp problem'); } }} />
              <p className="mt-1 text-xs text-slate-500">{biz.stamp ? <><img src={biz.stamp} alt="Your stamp" className="mr-2 inline h-8 w-8 object-contain" /><button type="button" className="text-red-600 underline" onClick={() => setBiz({ ...biz, stamp: '' })}>Remove stamp</button></> : 'Photo or scan of your stamp on white paper. Without one, a seal is drawn from your business name.'}</p></div>
            <div><label className={lab} htmlFor="b-sig">Signature (optional)</label><input id="b-sig" type="file" accept="image/png,image/jpeg,image/webp" className="field" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setBiz({ ...biz, signature: await signatureToDataUrl(f) }); setErr(''); } catch (x) { setErr(x instanceof Error ? x.message : 'Signature problem'); } }} />
              <p className="mt-1 text-xs text-slate-500">{biz.signature ? <><img src={biz.signature} alt="Your signature" className="mr-2 inline h-8 max-w-[5rem] object-contain" /><button type="button" className="text-red-600 underline" onClick={() => setBiz({ ...biz, signature: '' })}>Remove signature</button></> : 'Sign on white paper and take a photo.'}</p></div>
            <div><label className={lab} htmlFor="b-sgn">Signed by (name)</label>{inp(biz.signatory, (v) => setBiz({ ...biz, signatory: v }), { id: 'b-sgn', maxLength: 60 })}</div>
            <div><label className={lab} htmlFor="b-sgt">Position</label>{inp(biz.signatoryTitle, (v) => setBiz({ ...biz, signatoryTitle: v }), { id: 'b-sgt', maxLength: 60, placeholder: 'Manager, Cashier, Owner' })}</div>
          </div>
          <p className="mt-2 text-xs text-slate-500">Saved on this device so you only type it once.{loggedIn && <> <button type="button" className="font-semibold text-brand-700 underline dark:text-brand-300" onClick={() => saveBiz.mutate()}>{saveBiz.isSuccess ? 'Saved to your account' : 'Save to my account'}</button></>}</p></section>

        <section className={card} aria-labelledby="f-items"><h2 id="f-items" className="font-display text-lg font-bold">3. What was sold</h2>
          <datalist id="products">{Object.keys(products).map((p) => <option key={p} value={p} />)}</datalist>
          <div className="mt-3 space-y-3">{rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_4.5rem_6.5rem_2rem] items-end gap-2">
              <div><label className={`${lab} ${i ? 'sr-only' : ''}`} htmlFor={`i-n${i}`}>{tpl.itemLabel}</label><input id={`i-n${i}`} list="products" className="field" maxLength={100} value={r.name} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))}
                onBlur={() => { const p = products[r.name.trim()]; if (p && !r.unit) setRows(rows.map((x, k) => (k === i ? { ...x, unit: String(p / 10 ** exp) } : x))); }} /></div>
              <div><label className={`${lab} ${i ? 'sr-only' : ''}`} htmlFor={`i-q${i}`}>Qty</label><input id={`i-q${i}`} inputMode="decimal" className="field !px-2" value={r.qty} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)))} /></div>
              <div><label className={`${lab} ${i ? 'sr-only' : ''}`} htmlFor={`i-p${i}`}>Price</label><input id={`i-p${i}`} inputMode="decimal" className="field !px-2" value={r.unit} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, unit: e.target.value } : x)))} /></div>
              <button type="button" aria-label={`Remove item ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, k) => k !== i))} className="h-11 rounded-lg text-slate-500 disabled:opacity-30">✕</button>
            </div>))}</div>
          <button type="button" className="btn-ghost mt-3 !py-2 text-sm" disabled={rows.length >= 60} onClick={() => setRows([...rows, { name: '', qty: '1', unit: '' }])}>+ Add item</button></section>

        <section className={card} aria-labelledby="f-pay"><h2 id="f-pay" className="font-display text-lg font-bold">4. Payment</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div><label className={lab} htmlFor="p-cur">Currency</label><select id="p-cur" className="field" value={set.currency} onChange={(e) => setSet({ ...set, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}: {c.name}</option>)}</select></div>
            <div><label className={lab} htmlFor="p-met">Paid by</label><select id="p-met" className="field" value={set.method} onChange={(e) => setSet({ ...set, method: e.target.value })}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div><label className={lab} htmlFor="p-dis">Discount</label><div className="flex gap-2"><input id="p-dis" inputMode="decimal" className="field" value={disc.value} onChange={(e) => setDisc({ ...disc, value: e.target.value })} /><select aria-label="Discount type" className="field !w-24" value={disc.type} onChange={(e) => setDisc({ ...disc, type: e.target.value as 'percent' | 'amount' })}><option value="amount">{set.currency}</option><option value="percent">%</option></select></div></div>
            <div><label className={lab} htmlFor="p-tax">Tax</label><div className="flex gap-2"><select aria-label="Tax mode" className="field" value={set.taxMode} onChange={(e) => setSet({ ...set, taxMode: e.target.value as Settings['taxMode'] })}><option value="none">No tax</option><option value="exclusive">Add tax</option><option value="inclusive">Tax included</option></select>
              {set.taxMode !== 'none' && <input id="p-tax" aria-label="Tax rate percent" inputMode="decimal" className="field !w-20" value={set.taxRate} onChange={(e) => setSet({ ...set, taxRate: e.target.value })} />}</div></div>
            <div><label className={lab} htmlFor="p-paid">Amount received (blank = paid in full)</label>{inp(paid, setPaid, { id: 'p-paid', inputMode: 'decimal' })}</div>
            <div><label className={lab} htmlFor="p-ref">Payment reference</label>{inp(ref, setRef, { id: 'p-ref', maxLength: 60, placeholder: 'MoMo transaction ID, cheque no.' })}</div>
          </div></section>

        <section className={card} aria-labelledby="f-cust"><h2 id="f-cust" className="font-display text-lg font-bold">5. Customer and extras (optional)</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div><label className={lab} htmlFor="c-n">Customer name</label>{inp(cust.name, (v) => setCust({ ...cust, name: v }), { id: 'c-n', maxLength: 80 })}</div>
            <div><label className={lab} htmlFor="c-p">Customer phone</label>{inp(cust.phone, (v) => setCust({ ...cust, phone: v }), { id: 'c-p', inputMode: 'tel', maxLength: 30 })}</div>
            {tpl.extra.map((l) => <div key={l}><label className={lab} htmlFor={`x-${l}`}>{l}</label>{inp(extra[l] ?? '', (v) => setExtra({ ...extra, [l]: v }), { id: `x-${l}`, maxLength: 80 })}</div>)}
            <div className="sm:col-span-2"><label className={lab} htmlFor="n-note">Note</label>{inp(note, setNote, { id: 'n-note', maxLength: 300 })}</div>
            <div className="sm:col-span-2"><label className={lab} htmlFor="n-foot">Footer message</label>{inp(set.footer, (v) => setSet({ ...set, footer: v }), { id: 'n-foot', maxLength: 200, placeholder: 'Goods once sold are not returnable' })}</div>
            <div><label className={lab} htmlFor="n-pre">Receipt number prefix</label>{inp(set.prefix, (v) => setSet({ ...set, prefix: v.replace(/[^A-Za-z0-9-]/g, '').slice(0, 8) }), { id: 'n-pre' })}</div>
          </div></section>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="Receipt total"><div className={card}>
        <h2 className="font-display text-lg font-bold">Total</h2>
        <dl className="mt-2 space-y-1 text-sm tabular-nums"><Line k="Subtotal" v={fmtMoney(live.subtotal, set.currency, exp)} />{live.discount > 0 && <Line k="Discount" v={`-${fmtMoney(live.discount, set.currency, exp)}`} />}{live.tax > 0 && <Line k={set.taxMode === 'inclusive' ? 'Tax (included)' : 'Tax'} v={fmtMoney(live.tax, set.currency, exp)} />}</dl>
        <p className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-display text-2xl font-extrabold tabular-nums dark:border-white/10"><span>Total</span><span>{fmtMoney(live.total, set.currency, exp)}</span></p>
        {live.balance > 0 && <p className="text-sm font-semibold text-amber-600">Balance due {fmtMoney(live.balance, set.currency, exp)}</p>}{live.changeDue > 0 && <p className="text-sm font-semibold text-emerald-600">Change {fmtMoney(live.changeDue, set.currency, exp)}</p>}
        {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{err}</p>}
        <button className="btn-primary mt-4 w-full" disabled={issue.isPending || order.isPending} onClick={start}>{issue.isPending ? 'Issuing…' : label}</button>
        {gate && !loggedIn && <div role="alert" className="mt-3 rounded-xl border border-brand-600/30 bg-brand-50 p-3 text-sm dark:bg-brand-600/10"><p className="font-semibold">Log in to issue this receipt</p><p className="mt-1 text-xs">{trialTotal > 0 ? `Create a free account and your first ${trialTotal} receipts are free.` : 'Create a free account to continue.'} What you typed is kept.</p>
          {price > 0 && <div className="mt-3 border-t border-brand-600/20 pt-3"><p className="text-xs">Or pay once, with no account: UGX {price.toLocaleString('en-US')} by MTN MoMo or Airtel Money. The receipt is numbered and anyone can check it with its code.</p>
            <button type="button" className="btn-primary mt-2 !px-4 !py-2 text-sm" disabled={guestOrder.isPending} onClick={() => (guest ? setGSheet(true) : guestOrder.mutate())}>{guestOrder.isPending ? 'Please wait…' : `Pay UGX ${price.toLocaleString('en-US')} and issue`}</button></div>}
          <div className="mt-2 flex gap-2"><Link className="btn-primary !px-4 !py-2 text-sm" to="/login">Log in</Link><Link className="btn-ghost !px-4 !py-2 text-sm" to="/register">Create account</Link></div></div>}
        {needPay && loggedIn && <div className="mt-3 rounded-xl border border-brand-600/30 p-3 text-sm"><p className="font-semibold">Pay UGX {price.toLocaleString('en-US')} to issue this receipt</p><p className="mt-1 text-xs text-slate-500">{bill && !bill.admin && bill.trialTotal > 0 ? 'Your free receipts are used up. ' : ''}You will get a prompt on your phone.</p>
          <button className="btn-primary mt-2 w-full" disabled={order.isPending} onClick={() => order.mutate()}>{order.isPending ? 'Starting…' : 'Pay with MTN or Airtel Money'}</button>
          {bill && bill.balance >= price && <button className="btn-ghost mt-2 w-full" disabled={issue.isPending} onClick={() => issue.mutate('wallet')}>Pay from wallet (UGX {bill.balance.toLocaleString('en-US')})</button>}</div>}
        {orderId && !sheet && <p role="status" className="mt-3 text-xs text-slate-600 dark:text-slate-300">Waiting for your payment. Approve it on your phone and your receipt will appear here. <button className="font-semibold underline" onClick={() => setSheet(true)}>Show payment</button></p>}
        <p className="mt-2 text-xs text-slate-500">{loggedIn ? (bill?.admin ? 'Admin accounts issue receipts free.' : bill && bill.trialLeft > 0 ? `${bill.trialLeft} of ${bill.trialTotal} free receipts left, then UGX ${price.toLocaleString('en-US')} each.` : price > 0 ? `UGX ${price.toLocaleString('en-US')} per receipt, paid with MTN or Airtel Money.` : 'Receipts are free right now.') : trialTotal > 0 ? `First ${trialTotal} receipts free, then UGX ${price.toLocaleString('en-US')} each, paid with mobile money.` : price > 0 ? `UGX ${price.toLocaleString('en-US')} per receipt, paid with mobile money.` : 'Receipts are free right now.'}</p></div></aside>
      {gSheet && guest && <DirectPaySheet title="Pay for this receipt" subtitle={`Receipt for ${biz.name}`} amountUgx={price} endpoint={`/receipts/guest/orders/${guest.id}/pay-momo`} body={{ orderToken: guest.token }} successText="Payment received. Your receipt is being issued." onClose={() => setGSheet(false)} />}
      {sheet && orderId && <DirectPaySheet title="Pay for this receipt" subtitle={`Receipt for ${biz.name}`} amountUgx={price} endpoint="/pay/receipt" body={{ orderId }} invalidate={['receipt-billing']} successText="Payment received. Your receipt is being issued." onClose={() => setSheet(false)} />}
    </div>
  );
}
const Line = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between"><dt className="text-slate-500">{k}</dt><dd>{v}</dd></div>;

// ───────────────────────────── the finished receipt ─────────────────────────────
function Done({ doc, saved, price, loggedIn, saving, err, onSave, onEdit, onNew }: { doc: ReceiptDoc; saved: boolean; price: number; loggedIn: boolean; saving: boolean; err: string; onSave: () => void; onEdit: () => void; onNew: () => void }) {
  const [size, setSize] = useState<PaperSize>('a4'); const [copied, setCopied] = useState(false);
  const verify = doc.code ? `${origin()}/receipts/verify/${doc.code}` : undefined; const text = receiptText(doc, verify);
  const wa = `https://wa.me/${(doc.customer.phone ?? '').replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Receipt actions">
        <select aria-label="Paper size" className="field !w-auto" value={size} onChange={(e) => setSize(e.target.value as PaperSize)}><option value="a4">A4 paper</option><option value="80mm">80mm receipt roll</option><option value="58mm">58mm receipt roll</option></select>
        <button className="btn-primary !py-2.5" onClick={() => printReceipt(size)}>Print / Save PDF</button>
        <a className="btn-ghost !py-2.5" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a className="btn-ghost !py-2.5" href={`sms:${doc.customer.phone ?? ''}?body=${encodeURIComponent(text)}`}>SMS</a>
        <a className="btn-ghost !py-2.5" href={`mailto:${doc.customer.email ?? ''}?subject=${encodeURIComponent(`Receipt ${doc.number} from ${doc.business.name}`)}&body=${encodeURIComponent(text)}`}>Email</a>
        <button className="btn-ghost !py-2.5" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ } }}>{copied ? 'Copied' : 'Copy text'}</button>
      </div>
      <p className="mb-3 text-xs text-slate-500">To get a PDF, choose Print and then &ldquo;Save as PDF&rdquo; as the printer.</p>
      <ReceiptView r={doc} size={size} verifyUrl={verify} />
      {/* The copy that is printed: placed directly in the page body so nothing else takes up space and no blank page follows it */}
      {createPortal(<div id="receipt-print-root"><ReceiptView r={doc} size={size} verifyUrl={verify} printCopy /></div>, document.body)}
      {err && <p role="alert" className="mx-auto mt-3 max-w-[640px] rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{err}{/Top up/.test(err) && <> <Link className="underline" to="/wallet">Open wallet</Link></>}</p>}
      <div className="mx-auto mt-4 flex max-w-[640px] flex-wrap items-center gap-2">
        {saved ? <p className="rounded-xl bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Issued as {doc.number}</p>
          : loggedIn ? <button className="btn-primary !py-2.5" disabled={saving} onClick={onSave}>{saving ? 'Saving…' : price > 0 ? `Save to my account (UGX ${price.toLocaleString('en-US')})` : 'Save to my account (free)'}</button>
            : <Link className="btn-primary !py-2.5" to="/login">Log in to save</Link>}
        {!saved && <button className="btn-ghost !py-2.5" onClick={onEdit}>Edit</button>}
        <button className="btn-ghost !py-2.5" onClick={onNew}>New receipt</button>
      </div>
      {!saved && loggedIn && <p className="mx-auto mt-2 max-w-[640px] text-xs text-slate-500">Saving numbers the receipt for you in order, gives it a verification code anyone can check, and adds it to your sales report. The saved receipt gets its own account number.</p>}
    </div>
  );
}

// ───────────────────────────── on this device ─────────────────────────────
function Device() {
  const [list, setList] = useState<ReceiptDoc[]>(() => read<ReceiptDoc[]>(RECENT, [])); const [open, setOpen] = useState<ReceiptDoc | null>(null);
  if (open) return <div><button className="btn-ghost mb-3 !py-2" onClick={() => setOpen(null)}>Back</button><Done doc={open} saved={true} price={0} loggedIn={false} saving={false} err="" onSave={() => {}} onEdit={() => {}} onNew={() => setOpen(null)} /></div>;
  if (!list.length) return <p className="text-slate-600 dark:text-slate-300">Receipts you make on this phone or computer will be listed here, so you can print or send them again.</p>;
  return (<div><ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-white/10 dark:border-white/10">{list.map((d, i) => (
    <li key={i}><button onClick={() => setOpen(d)} className="flex w-full items-center justify-between gap-3 p-3 text-left"><span className="min-w-0"><b className="block truncate">{d.business.name} · {d.number}</b><span className="text-xs text-slate-500">{new Date(d.issuedAt).toLocaleString()}{d.customer.name ? ` · ${d.customer.name}` : ''}</span></span><b className="shrink-0 tabular-nums">{fmtMoney(d.total, d.currency, d.exp)}</b></button></li>))}</ul>
    <button className="mt-3 text-sm text-red-600 underline" onClick={() => { if (window.confirm('Remove these receipts from this device? Saved account receipts are not affected.')) { write(RECENT, []); setList([]); } }}>Clear this list</button></div>);
}

// ───────────────────────────── saved receipts ─────────────────────────────
function Saved() {
  const qc = useQueryClient(); const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [open, setOpen] = useState<any>(null); const [reason, setReason] = useState(''); const [msg, setMsg] = useState('');
  const list = useQuery({ queryKey: ['receipts', q, status, page], queryFn: () => api<{ items: any[]; hasMore: boolean }>(`/receipts?q=${encodeURIComponent(q)}&status=${status}&page=${page}`) });
  const voidIt = useMutation({ mutationFn: () => api(`/receipts/${open.id}/void`, { body: { reason } }), onSuccess: () => { setMsg('Receipt marked void.'); setOpen(null); setReason(''); qc.invalidateQueries({ queryKey: ['receipts'] }); }, onError: (e) => setMsg(e instanceof ApiError ? e.message : 'Could not void') });
  if (open) {
    const d = fromSaved(open);
    return (<div><button className="btn-ghost mb-3 !py-2" onClick={() => setOpen(null)}>Back to list</button>
      <Done doc={d} saved={true} price={0} loggedIn={true} saving={false} err="" onSave={() => {}} onEdit={() => {}} onNew={() => setOpen(null)} />
      {open.status === 'issued' && <div className="mx-auto mt-6 max-w-[640px] rounded-2xl border border-red-200 p-4 dark:border-red-500/30"><h3 className="font-semibold">Cancel this receipt</h3><p className="text-xs text-slate-500">A voided receipt stays on record, marked VOID with your reason. This cannot be undone.</p>
        <div className="mt-2 flex gap-2"><input className="field" aria-label="Reason for voiding" maxLength={200} placeholder="Reason (e.g. goods returned)" value={reason} onChange={(e) => setReason(e.target.value)} /><button className="btn-ghost shrink-0 !border-red-300 !text-red-700" disabled={reason.trim().length < 3 || voidIt.isPending} onClick={() => voidIt.mutate()}>Void</button></div></div>}</div>);
  }
  return (<div>
    <div className="flex flex-wrap gap-2"><input className="field !w-auto min-w-0 flex-1" aria-label="Search receipts" placeholder="Search by number or customer" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      <select aria-label="Status" className="field !w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option><option value="issued">Valid</option><option value="void">Void</option></select></div>
    {msg && <p role="status" className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">{msg}</p>}
    {list.isPending && <p className="mt-4 text-slate-500">Loading…</p>}{list.isError && <p role="alert" className="mt-4 text-red-600">Could not load your receipts.</p>}
    {list.data && !list.data.items.length && <p className="mt-4 text-slate-600 dark:text-slate-300">No saved receipts yet. Make one on the New receipt tab and choose Save to my account.</p>}
    {list.data && list.data.items.length > 0 && <ul className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-white/10 dark:border-white/10">{list.data.items.map((r) => (
      <li key={r.id}><button onClick={() => setOpen(r)} className="flex w-full items-center justify-between gap-3 p-3 text-left"><span className="min-w-0"><b className="block truncate">{r.number}{r.status === 'void' && <span className="ml-2 rounded bg-red-100 px-1.5 text-xs text-red-700">VOID</span>} {r.customer?.name ? `· ${r.customer.name}` : ''}</b><span className="text-xs text-slate-500">{new Date(r.issuedAt).toLocaleString()} · {methodLabel(r.method)}</span></span><b className="shrink-0 tabular-nums">{fmtMoney(r.total, r.currency, r.exp)}</b></button></li>))}</ul>}
    <div className="mt-3 flex gap-2"><button className="btn-ghost !py-2" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button><button className="btn-ghost !py-2" disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>Older</button></div>
  </div>);
}

// ───────────────────────────── sales report ─────────────────────────────
function Reports() {
  const today = new Date().toISOString().slice(0, 10); const [to, setTo] = useState(today); const [from, setFrom] = useState(new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10));
  const r = useQuery({ queryKey: ['receipt-report', from, to], queryFn: () => api<{ byCurrency: Record<string, any> }>(`/receipts/report?from=${from}&to=${to}`) });
  return (<div>
    <div className="flex flex-wrap items-end gap-3"><div><label className={lab} htmlFor="r-f">From</label><input id="r-f" type="date" className="field" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div><div><label className={lab} htmlFor="r-t">To</label><input id="r-t" type="date" className="field" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></div>
      <a className="btn-ghost !py-3" href={`/api/receipts/export.csv?from=${from}&to=${to}`}>Download CSV</a></div>
    {r.isPending && <p className="mt-4 text-slate-500">Loading…</p>}
    {r.data && !Object.keys(r.data.byCurrency).length && <p className="mt-4 text-slate-600 dark:text-slate-300">No saved receipts in this period.</p>}
    {r.data && Object.entries(r.data.byCurrency).map(([cur, o]: [string, any]) => (
      <section key={cur} className={`${card} mt-4`} aria-label={`${cur} sales`}><h2 className="font-display text-lg font-bold">{cur}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Sales', fmtMoney(o.sales, cur, o.exp)], ['Receipts', String(o.count)], ['Tax collected', fmtMoney(o.tax, cur, o.exp)], ['Voided', String(o.voided)]].map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-xs text-slate-500">{k}</p><p className="font-display text-lg font-extrabold tabular-nums">{v}</p></div>)}</div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div><h3 className="text-sm font-semibold">By payment method</h3><ul className="mt-1 text-sm">{Object.entries(o.byMethod).map(([m, v]: [string, any]) => <li key={m} className="flex justify-between"><span>{methodLabel(m)} ({v.count})</span><b className="tabular-nums">{fmtMoney(v.total, cur, o.exp)}</b></li>)}</ul></div>
          <div><h3 className="text-sm font-semibold">Best sellers</h3><ul className="mt-1 text-sm">{o.topItems.map((t: any) => <li key={t.name} className="flex justify-between gap-2"><span className="truncate">{t.name} × {t.qty}</span><b className="tabular-nums">{fmtMoney(t.total, cur, o.exp)}</b></li>)}</ul></div></div>
        <h3 className="mt-4 text-sm font-semibold">Sales by day (East Africa time)</h3><ul className="mt-1 max-h-60 overflow-auto text-sm">{Object.entries(o.byDay).sort().reverse().map(([d, v]: [string, any]) => <li key={d} className="flex justify-between"><span>{d}</span><b className="tabular-nums">{fmtMoney(v, cur, o.exp)}</b></li>)}</ul></section>))}
  </div>);
}

// ───────────────────────────── verify ─────────────────────────────
export function ReceiptVerify() {
  const { code } = useParams(); useSeo('/receipts/verify', { noindex: true, title: 'Verify a receipt' });
  const [amt, setAmt] = useState(''); const [typed, setTyped] = useState(code ?? ''); const [look, setLook] = useState((code ?? '').toUpperCase());
  const q = useQuery({ queryKey: ['receipt-verify', look], enabled: look.length === 10, retry: false, queryFn: () => api<any>(`/receipts/verify/${look}`) });
  return (
    <div className="wrap max-w-xl py-10">
      <h1 className="font-display text-3xl font-extrabold">Verify a receipt</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-300">Enter the 10-character code printed at the bottom of a VIRAL BOOST receipt to check it is genuine.</p>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); setLook(typed.trim().toUpperCase()); }}><label className="sr-only" htmlFor="vc">Receipt code</label><input id="vc" className="field uppercase" maxLength={10} value={typed} onChange={(e) => setTyped(e.target.value)} /><button className="btn-primary shrink-0">Check</button></form>
      {q.isPending && look.length === 10 && <p className="mt-4 text-slate-500">Checking…</p>}
      {q.isError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">No receipt found with that code. Check the code and try again.</p>}
      {q.data && <div className={`${card} mt-4`} role="status"><p className={`font-display text-lg font-extrabold ${q.data.status === 'void' ? 'text-red-600' : 'text-emerald-600'}`}>{q.data.status === 'void' ? 'This receipt was cancelled (void)' : 'Genuine receipt'}</p>
        {(q.data.stamp || q.data.signature) && <div className="mt-2 flex items-end gap-4"><p className="sr-only">Stamp and signature on record</p>{q.data.stamp && <img src={q.data.stamp} alt="Stamp on record" className="h-24 w-24 rounded border border-slate-200 bg-white object-contain" />}{q.data.signature && <img src={q.data.signature} alt="Signature on record" className="h-16 max-w-[10rem] rounded border border-slate-200 bg-white object-contain" />}</div>}
        {q.data.stamp || q.data.signature ? <p className="mt-1 text-xs text-slate-500">Compare these with the stamp and signature on your paper receipt.</p> : null}
        <dl className="mt-2 space-y-1 text-sm"><Line k="Business" v={q.data.businessName} />{q.data.businessAddress && <Line k="Address" v={q.data.businessAddress} />}{q.data.businessPhone && <Line k="Phone" v={q.data.businessPhone} />}<Line k="Receipt no." v={q.data.number} /><Line k="Date" v={new Date(q.data.issuedAt).toLocaleString('en-GB', { timeZone: 'Africa/Kampala' })} /><Line k="Total" v={fmtMoney(q.data.total, q.data.currency, q.data.exp)} /><Line k="Fingerprint" v={q.data.fingerprint} /></dl>
        <div className="mt-4 border-t border-slate-200 pt-3 dark:border-white/10"><label className={lab} htmlFor="amt">Total printed on your receipt ({q.data.currency})</label><input id="amt" inputMode="decimal" className="field" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="e.g. 12,500" />
          {amt.trim() && (toMinor(amt, q.data.exp) === q.data.total ? <p role="status" className="mt-2 font-semibold text-emerald-600">Amount matches our record.</p> : <p role="alert" className="mt-2 font-semibold text-red-600">The amount does NOT match our record. This receipt may have been altered.</p>)}</div></div>}
    </div>
  );
}
