import { fmtDateTime, fmtMoney, methodLabel, type PaperSize, type ReceiptDoc } from '../lib/receipt';

/** The receipt itself: always black on white so it prints and photographs cleanly, in dark mode too. `size` picks A4 or a thermal-roll layout. */
export function ReceiptView({ r, size = 'a4', verifyUrl }: { r: ReceiptDoc; size?: PaperSize; verifyUrl?: string }) {
  const thermal = size !== 'a4'; const m = (n: number) => fmtMoney(n, r.currency, r.exp);
  const w = size === 'a4' ? 'w-full max-w-[640px]' : size === '80mm' ? 'w-[302px]' : 'w-[219px]';
  const row = 'flex items-start justify-between gap-3';
  return (
    <div id="receipt-print" className={`${w} relative mx-auto overflow-hidden rounded-lg border border-slate-300 bg-white p-4 text-[#111] shadow-card ${thermal ? 'font-mono text-[11px] leading-snug' : 'text-sm'}`} style={{ colorScheme: 'light' }}>
      {r.status === 'void' && <p aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center text-6xl font-black tracking-widest text-red-600/20 [transform:rotate(-24deg)]">VOID</p>}
      <header className="text-center">
        {r.business.logo && <img src={r.business.logo} alt="" className={`mx-auto mb-2 object-contain ${thermal ? 'max-h-14' : 'max-h-20'}`} />}
        <h2 className={`font-bold ${thermal ? 'text-sm' : 'text-xl'}`}>{r.business.name}</h2>
        {r.business.address && <p>{r.business.address}</p>}
        {(r.business.phone || r.business.email) && <p>{[r.business.phone && `Tel ${r.business.phone}`, r.business.email].filter(Boolean).join(' · ')}</p>}
        {r.business.taxId && <p>TIN / Tax ID: {r.business.taxId}</p>}
      </header>
      <div className="my-3 border-y border-dashed border-slate-400 py-2 text-center"><p className="font-bold tracking-widest">{r.status === 'void' ? 'RECEIPT (VOID)' : 'RECEIPT'}</p><p>No. {r.number}</p><p>{fmtDateTime(r.issuedAt)}</p></div>
      {(r.customer.name || r.customer.phone || r.extra.some((e) => e.value)) && (
        <div className="mb-2 space-y-0.5">
          {r.customer.name && <p>Customer: <b>{r.customer.name}</b></p>}{r.customer.phone && <p>Phone: {r.customer.phone}</p>}{r.customer.address && <p>{r.customer.address}</p>}
          {r.extra.filter((e) => e.value).map((e) => <p key={e.label}>{e.label}: {e.value}</p>)}
        </div>
      )}
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-slate-400 text-left"><th className="py-1 font-semibold">Description</th><th className="py-1 text-right font-semibold">Qty</th><th className="py-1 text-right font-semibold">Amount</th></tr></thead>
        <tbody>{r.items.map((l, i) => (
          <tr key={i} className="align-top"><td className="py-1 pr-2 break-words">{l.name}<span className="block text-[0.85em] text-slate-600">@ {m(l.unit)}</span></td><td className="py-1 text-right tabular-nums">{l.qty}</td><td className="py-1 text-right tabular-nums">{m(l.total)}</td></tr>
        ))}</tbody>
      </table>
      <div className="mt-2 space-y-0.5 border-t border-slate-400 pt-2 tabular-nums">
        <p className={row}><span>Subtotal</span><span>{m(r.subtotal)}</span></p>
        {r.discount > 0 && <p className={row}><span>Discount{r.discountSpec?.type === 'percent' ? ` (${r.discountSpec.value}%)` : ''}</span><span>-{m(r.discount)}</span></p>}
        {r.tax > 0 && <p className={row}><span>Tax {r.taxRate}%{r.taxMode === 'inclusive' ? ' (included)' : ''}</span><span>{m(r.tax)}</span></p>}
        <p className={`${row} border-t border-slate-400 pt-1 font-bold ${thermal ? 'text-sm' : 'text-base'}`}><span>TOTAL</span><span>{m(r.total)}</span></p>
        <p className={row}><span>Paid ({methodLabel(r.method)})</span><span>{m(r.paid)}</span></p>
        {r.changeDue > 0 && <p className={row}><span>Change</span><span>{m(r.changeDue)}</span></p>}
        {r.balance > 0 && <p className={`${row} font-bold`}><span>Balance due</span><span>{m(r.balance)}</span></p>}
        {r.reference && <p className={row}><span>Reference</span><span className="break-all">{r.reference}</span></p>}
      </div>
      {r.note && <p className="mt-2 whitespace-pre-line break-words">Note: {r.note}</p>}
      {r.status === 'void' && r.voidReason && <p className="mt-2 font-semibold text-red-700">Voided: {r.voidReason}</p>}
      <footer className="mt-3 border-t border-dashed border-slate-400 pt-2 text-center">
        <p className="font-semibold">{r.footer || 'Thank you for your business!'}</p>
        {r.code && verifyUrl && <p className="mt-1 break-all text-[0.85em]">Verify this receipt: {verifyUrl}<br />Code {r.code}{r.fingerprint ? ` · ${r.fingerprint}` : ''}</p>}
        <p className="mt-1 text-[0.8em] text-slate-500">Made free with VIRAL BOOST</p>
      </footer>
    </div>
  );
}
