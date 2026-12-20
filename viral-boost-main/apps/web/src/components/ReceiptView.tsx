import { useId } from 'react';
import { fmtDateTime, fmtMoney, methodLabel, paymentStamp, type PaperSize, type ReceiptDoc } from '../lib/receipt';
import { qrMatrix, qrPath } from '../lib/qr';

function Qr({ text, px }: { text: string; px: number }) {
  let shape: { d: string; size: number } | null = null; try { shape = qrPath(qrMatrix(text)); } catch { /* link too long: no code is better than a wrong one */ }
  if (!shape) return null;
  return <svg role="img" aria-label="QR code: scan to verify this receipt" width={px} height={px} viewBox={`0 0 ${shape.size} ${shape.size}`} shapeRendering="crispEdges"><rect width={shape.size} height={shape.size} fill="#fff" /><path d={shape.d} fill="#000" /></svg>;
}

/** A round business seal drawn from the receipt's own details, used when the owner has not uploaded a stamp. */
function Seal({ name, number, date, px }: { name: string; number: string; date: string; px: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, ''); const top = name.toUpperCase().slice(0, 24); const bottom = `NO. ${number}`.slice(0, 22);
  return (
    <svg role="img" aria-label={`Seal of ${name}`} width={px} height={px} viewBox="0 0 120 120" style={{ mixBlendMode: 'multiply' }}>
      <defs><path id={`t${id}`} d="M 17 60 A 43 43 0 0 1 103 60" /><path id={`b${id}`} d="M 11 60 A 49 49 0 0 0 109 60" /></defs>
      <g fill="none" stroke="#1e3a8a" strokeWidth="2.5"><circle cx="60" cy="60" r="57" /><circle cx="60" cy="60" r="38" strokeWidth="1.5" /></g>
      <g fill="#1e3a8a" fontFamily="Arial, sans-serif" fontWeight="700" textAnchor="middle">
        <text fontSize="11" letterSpacing="1"><textPath href={`#t${id}`} startOffset="50%">{top}</textPath></text>
        <text fontSize="9.5" letterSpacing="1"><textPath href={`#b${id}`} startOffset="50%">{bottom}</textPath></text>
        <text x="60" y="56" fontSize="14">★</text><text x="60" y="70" fontSize="7.5">RECEIPT</text><text x="60" y="80" fontSize="7">{date}</text>
      </g>
    </svg>
  );
}

const TONE = { paid: 'text-blue-700 border-blue-700', part: 'text-amber-700 border-amber-700', bad: 'text-red-700 border-red-700' } as const;

/** The receipt itself: always black on white so it prints and photographs cleanly, in dark mode too. `size` picks A4 or a thermal-roll layout. */
export function ReceiptView({ r, size = 'a4', verifyUrl, printCopy = false }: { r: ReceiptDoc; size?: PaperSize; verifyUrl?: string; printCopy?: boolean }) {
  const thermal = size !== 'a4'; const m = (n: number) => fmtMoney(n, r.currency, r.exp);
  const w = size === 'a4' ? 'w-full max-w-[640px]' : size === '80mm' ? 'w-[302px]' : 'w-[219px]';
  const row = 'flex items-start justify-between gap-3'; const stamp = paymentStamp(r);
  const day = new Date(r.issuedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Kampala' }).toUpperCase();
  const px = thermal ? (size === '58mm' ? 70 : 84) : 104;
  return (
    <div id={printCopy ? undefined : 'receipt-view'} className={`${w} relative mx-auto overflow-hidden rounded-lg border border-slate-300 bg-white p-4 text-[#111] shadow-card ${thermal ? 'font-mono text-[11px] leading-snug' : 'text-sm'}`} style={{ colorScheme: 'light' }}>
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

      {/* Authentication band: business seal or stamp, payment stamp, and the QR code that proves the receipt */}
      <div className="mt-4 flex flex-wrap items-center justify-around gap-x-3 gap-y-3 border-t border-dashed border-slate-400 pt-3">
        <div className="text-center">
          {r.business.stamp ? <img src={r.business.stamp} alt={`Stamp of ${r.business.name}`} style={{ width: px, height: px, mixBlendMode: 'multiply' }} className="object-contain" /> : <Seal name={r.business.name} number={r.number} date={day} px={px} />}
        </div>
        <div className={`${TONE[stamp.tone]} -rotate-6 rounded-md border-[3px] px-2.5 py-1 text-center font-black uppercase leading-tight tracking-widest opacity-90 ${thermal ? 'text-base' : 'text-xl'}`} style={{ mixBlendMode: 'multiply' }}>
          {stamp.label}<span className="block text-[0.5em] font-bold tracking-normal">{day}</span>
        </div>
        {r.code && verifyUrl && (
          <div className="text-center">
            <Qr text={verifyUrl} px={px} />
            <p className="mt-0.5 text-[0.8em] font-bold">Scan to verify</p>
            <p className="text-[0.75em] tabular-nums tracking-wide">{r.code}</p>
          </div>
        )}
      </div>

      <div className="mt-3 flex justify-center">
        <div className={`text-center ${thermal ? 'w-full' : 'w-56'}`}>
          <div className="flex h-12 items-end justify-center">{r.business.signature && <img src={r.business.signature} alt="Signature" className="max-h-12 max-w-full object-contain" style={{ mixBlendMode: 'multiply' }} />}</div>
          <p className="border-t border-slate-500 pt-0.5 text-[0.85em]">Authorised signature{r.business.signatory ? <><br /><b>{r.business.signatory}</b></> : ''}{r.business.signatoryTitle ? <><br />{r.business.signatoryTitle}</> : ''}</p>
        </div>
      </div>

      <footer className="mt-4 border-t border-dashed border-slate-400 pt-2 text-center">
        <p className="font-semibold">{r.footer || 'Thank you for your business!'}</p>
        {r.code && verifyUrl ? (r.fingerprint ? <p className="mt-1 text-[0.75em] text-slate-500">Fingerprint {r.fingerprint}</p> : null) : <p className="mt-1 text-[0.8em] text-slate-600">Quick receipt: not registered for online verification.</p>}
      </footer>
    </div>
  );
}
