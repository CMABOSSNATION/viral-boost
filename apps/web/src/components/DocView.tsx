import { useMemo } from 'react';
import { qrMatrix, qrPath } from '../lib/qr';
import { Stamp, stampSvg, STAMP_BOX } from './StampArt';
import { accentOf, certType, fmtDay, fmtMoney, fmtDateTime, KIND_LABEL, type Biz, type DocLine, type DocRec } from '../lib/docs';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const okImg = (s?: string | null) => (s && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '');
const qrShape = (text: string) => { try { return qrPath(qrMatrix(text)); } catch { return null; } };   // a link too long for the code: no code is better than a wrong one

export function Qr({ text, px }: { text: string; px: number }) {
  const s = useMemo(() => qrShape(text), [text]); if (!s) return null;
  return <svg role="img" aria-label="QR code: scan to verify this document" width={px} height={px} viewBox={`0 0 ${s.size} ${s.size}`} shapeRendering="crispEdges"><rect width={s.size} height={s.size} fill="#fff" /><path d={s.d} fill="#000" /></svg>;
}

const WATERMARK: Record<string, string> = { revoked: 'REVOKED', expired: 'EXPIRED' };

// ───────────────────────────── invoice and quotation (HTML, A4 portrait) ─────────────────────────────
/** Always black on white so it prints and photographs cleanly, in dark mode too. `verifyUrl` is only given for issued documents. */
export function SaleView({ d, verifyUrl, printCopy = false }: { d: DocRec; verifyUrl?: string; printCopy?: boolean }) {
  const b: Biz = d.data.business; const c = d.data.customer ?? {}; const meta = d.data.meta ?? {}; const lines: DocLine[] = d.data.lines ?? [];
  const accent = accentOf(meta.template); const modern = meta.template === 'doc-modern'; const minimal = meta.template === 'doc-minimal';
  const m = (n: number) => fmtMoney(n, d.currency, d.exp); const inv = d.kind === 'invoice'; const row = 'flex items-start justify-between gap-3';
  const preview = !d.code; const mark = preview ? 'PREVIEW' : WATERMARK[d.standing] ?? (d.workflow === 'cancelled' ? 'CANCELLED' : '');
  const sig = okImg(b.signature); const stamp = d.data.stamp;
  return (
    <div id={printCopy ? undefined : 'doc-view'} className="relative mx-auto w-full max-w-[760px] overflow-hidden rounded-lg border border-slate-300 bg-white text-[13px] leading-snug text-[#111] shadow-card" style={{ colorScheme: 'light' }}>
      {mark && <p aria-hidden="true" className={`pointer-events-none absolute inset-0 z-10 grid place-items-center text-7xl font-black tracking-widest [transform:rotate(-24deg)] ${preview ? 'text-slate-500/20' : 'text-red-600/20'}`}>{mark}</p>}
      {modern ? <div className="flex items-end justify-between gap-3 px-6 py-5 text-white" style={{ background: accent }}><h2 className="text-3xl font-black tracking-widest">{inv ? 'INVOICE' : 'QUOTATION'}</h2><p className="text-right text-sm"><b>{d.number}</b></p></div> : <div style={{ background: accent, height: minimal ? 3 : 8 }} />}
      <div className="p-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            {okImg(b.logo) && <img src={okImg(b.logo)} alt="" className="max-h-16 max-w-[120px] object-contain" />}
            <div className="min-w-0"><h2 className="break-words text-lg font-bold" style={{ color: minimal ? '#111' : accent }}>{b.name}</h2>
              {b.address && <p>{b.address}</p>}{(b.phone || b.email) && <p>{[b.phone && `Tel ${b.phone}`, b.email].filter(Boolean).join(' · ')}</p>}{b.taxId && <p>TIN / Tax ID: {b.taxId}</p>}</div>
          </div>
          {!modern && <div className="text-right"><h2 className="text-2xl font-black tracking-widest" style={{ color: minimal ? '#111' : accent }}>{inv ? 'INVOICE' : 'QUOTATION'}</h2><p className="font-semibold">{d.number}</p></div>}
        </header>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{inv ? 'Bill to' : 'Prepared for'}</p><p className="text-base font-bold">{c.name}</p>{c.address && <p>{c.address}</p>}{(c.phone || c.email) && <p>{[c.phone, c.email].filter(Boolean).join(' · ')}</p>}{c.taxId && <p>TIN: {c.taxId}</p>}</div>
          <dl className="space-y-0.5 sm:text-right">
            <div className="sm:justify-end flex gap-2"><dt className="text-slate-500 sm:ml-auto">Date</dt><dd className="font-semibold">{fmtDay(d.issuedAt)}</dd></div>
            {inv && meta.dueDate && <div className="flex gap-2"><dt className="text-slate-500 sm:ml-auto">Due</dt><dd className="font-semibold">{fmtDay(meta.dueDate)}</dd></div>}
            {!inv && d.validUntil && <div className="flex gap-2"><dt className="text-slate-500 sm:ml-auto">Valid until</dt><dd className="font-semibold">{fmtDay(d.validUntil)}</dd></div>}
            {meta.reference && <div className="flex gap-2"><dt className="text-slate-500 sm:ml-auto">{inv ? 'Reference / PO' : 'Reference'}</dt><dd className="break-all font-semibold">{meta.reference}</dd></div>}
          </dl>
        </div>
        <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[420px] border-collapse">
          <thead><tr className="text-left text-white" style={{ background: minimal ? '#111' : accent }}><th className="px-2 py-1.5 font-semibold">Description</th><th className="px-2 py-1.5 text-right font-semibold">Qty</th><th className="px-2 py-1.5 text-right font-semibold">Unit price</th><th className="px-2 py-1.5 text-right font-semibold">Amount</th></tr></thead>
          <tbody>{lines.map((l, i) => <tr key={i} className="border-b border-slate-200 align-top"><td className="px-2 py-1.5 break-words">{l.name}{l.detail && <span className="block text-[0.9em] text-slate-600">{l.detail}</span>}</td><td className="px-2 py-1.5 text-right tabular-nums">{l.qty}</td><td className="px-2 py-1.5 text-right tabular-nums">{m(l.unit)}</td><td className="px-2 py-1.5 text-right tabular-nums">{m(l.total)}</td></tr>)}</tbody>
        </table></div>
        <div className="ml-auto mt-3 w-full max-w-[300px] space-y-0.5 tabular-nums">
          <p className={row}><span>Subtotal</span><span>{m(d.subtotal)}</span></p>
          {d.discount > 0 && <p className={row}><span>Discount{meta.discount?.type === 'percent' ? ` (${meta.discount.value}%)` : ''}</span><span>-{m(d.discount)}</span></p>}
          {d.tax > 0 && <p className={row}><span>Tax {meta.taxRate}%{meta.taxMode === 'inclusive' ? ' (included)' : ''}</span><span>{m(d.tax)}</span></p>}
          <p className={`${row} border-t-2 pt-1 text-base font-bold`} style={{ borderColor: accent }}><span>TOTAL</span><span>{m(d.total)}</span></p>
          {inv && d.paid > 0 && <p className={row}><span>Paid</span><span>-{m(d.paid)}</span></p>}
          {inv && <p className={`${row} font-bold`} style={{ color: d.balance > 0 ? '#b91c1c' : '#047857' }}><span>Balance due</span><span>{m(d.balance)}</span></p>}
        </div>
        {(meta.paymentInstructions || meta.terms || meta.note) && <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {meta.paymentInstructions && <div className="rounded-md bg-slate-50 p-3"><p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">How to pay</p><p className="whitespace-pre-line break-words">{meta.paymentInstructions}</p></div>}
          {(meta.terms || meta.note) && <div className="rounded-md bg-slate-50 p-3"><p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{meta.terms ? 'Terms and conditions' : 'Note'}</p><p className="whitespace-pre-line break-words">{meta.terms}{meta.terms && meta.note ? '\n\n' : ''}{meta.note}</p></div>}
        </div>}

        {/* Authentication: the business stamp, an authorised signature, and the QR code that proves this record */}
        <div className="mt-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-4 border-t border-dashed border-slate-400 pt-4">
          <div className="w-52 text-center"><div className="flex h-14 items-end justify-center">{sig && <img src={sig} alt="Signature" className="max-h-14 max-w-full object-contain" style={{ mixBlendMode: 'multiply' }} />}</div>
            <p className="border-t border-slate-500 pt-0.5 text-[0.9em]">Authorised signature{b.signatory ? <><br /><b>{b.signatory}</b></> : ''}{b.signatoryTitle ? <><br />{b.signatoryTitle}</> : ''}</p></div>
          {stamp && <Stamp cfg={stamp} px={120} />}
          {verifyUrl && d.code && <div className="text-center"><Qr text={verifyUrl} px={92} /><p className="mt-0.5 text-[0.85em] font-bold">Scan to verify</p><p className="text-[0.8em] tabular-nums tracking-wide">{d.code}</p></div>}
        </div>
        <p className="mt-4 text-center text-[0.8em] text-slate-500">{verifyUrl && d.code ? `Scan the QR code to verify this ${KIND_LABEL[d.kind].toLowerCase()} · Code ${d.code}${d.fingerprint ? ` · Fingerprint ${d.fingerprint}` : ''}` : 'Preview only. Issue it to get the verification code and QR, and to print, download or share.'}</p>
      </div>
    </div>
  );
}

// ───────────────────────────── certificate (drawn as SVG so it prints, downloads as PNG and stays sharp) ─────────────────────────────
const wrap = (s: string, max: number) => { const out: string[] = []; let cur = ''; for (const w of s.split(/\s+/).filter(Boolean)) { if (cur && (cur + ' ' + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; } if (cur) out.push(cur); return out; };
const PALETTE: Record<string, { bg: string; ink: string; accent: string; face: string }> = {
  'cert-classic': { bg: '#fffdf6', ink: '#1f2937', accent: '#b8860b', face: 'Georgia, "Times New Roman", serif' },
  'cert-modern': { bg: '#ffffff', ink: '#111827', accent: '#0f766e', face: 'Arial, Helvetica, sans-serif' },
  'cert-elegant': { bg: '#fcfbf8', ink: '#1f2937', accent: '#1e3a8a', face: 'Georgia, "Times New Roman", serif' },
  'cert-bold': { bg: '#ffffff', ink: '#111827', accent: '#c2410c', face: 'Arial, Helvetica, sans-serif' },
};
export const CERT_W = 1123, CERT_H = 794;

/** The whole certificate as one SVG string. `url` is the verification link for the QR code (leave out for a preview). */
export function certSvg(d: DocRec, url?: string, uid = 'c', size?: { w: number; h: number }): string {
  const W = CERT_W, H = CERT_H; const dat = d.data; const b: Biz = dat.business ?? { name: '' }; const tplId = String(dat.template); const P = PALETTE[tplId] ?? PALETTE['cert-classic']; const t = certType(dat.certType);
  const cx = tplId === 'cert-modern' ? (W + 80) / 2 : W / 2; const logo = okImg(b.logo); const top = logo ? 0 : -26;
  const heading = String(dat.title || t.heading); const recipient = String(dat.recipient ?? d.party); const desc = String(dat.description || t.text);
  const serif = P.face.includes('Georgia');
  let frame = '';
  if (tplId === 'cert-classic') frame = `<rect x="24" y="24" width="${W - 48}" height="${H - 48}" fill="none" stroke="${P.accent}" stroke-width="7"/><rect x="42" y="42" width="${W - 84}" height="${H - 84}" fill="none" stroke="${P.accent}" stroke-width="1.5"/>${[[42, 42], [W - 42, 42], [42, H - 42], [W - 42, H - 42]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="${P.accent}"/>`).join('')}`;
  else if (tplId === 'cert-modern') frame = `<rect width="80" height="${H}" fill="${P.accent}"/><rect x="80" width="8" height="${H}" fill="#99f6e4"/><rect x="100" y="20" width="${W - 120}" height="${H - 40}" fill="none" stroke="#d1d5db" stroke-width="1.5"/>`;
  else if (tplId === 'cert-elegant') frame = `<rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="none" stroke="${P.accent}" stroke-width="3"/><rect x="34" y="34" width="${W - 68}" height="${H - 68}" fill="none" stroke="${P.accent}" stroke-width="1"/><rect x="46" y="46" width="${W - 92}" height="${H - 92}" fill="none" stroke="${P.accent}" stroke-width="0.8" stroke-dasharray="2 5"/>`;
  else frame = `<rect x="18" y="18" width="${W - 36}" height="${H - 36}" fill="none" stroke="${P.accent}" stroke-width="2"/><polygon points="0,0 170,0 0,170" fill="${P.accent}"/><polygon points="${W},0 ${W - 170},0 ${W},170" fill="${P.accent}"/><polygon points="0,${H} 170,${H} 0,${H - 170}" fill="${P.accent}"/><polygon points="${W},${H} ${W - 170},${H} ${W},${H - 170}" fill="${P.accent}"/>`;
  const fs = (s: string, room: number, max: number, w = 0.52) => Math.max(18, Math.min(max, Math.floor(room / (Math.max(1, s.length) * w))));
  const T = (x: number, y: number, s: string, size_: number, extra = '') => `<text x="${x}" y="${y}" font-size="${size_}" text-anchor="middle" ${extra}>${esc(s)}</text>`;
  const descLines = wrap(desc, 74).slice(0, 4); const dy0 = 440 + top;
  const dates = `Issued ${fmtDay(dat.issueDate ?? d.issuedAt)}${d.validUntil ? `  ·  Valid until ${fmtDay(d.validUntil)}` : ''}`;
  let out = `<rect width="${W}" height="${H}" fill="${P.bg}"/>${frame}`;
  if (logo) out += `<image href="${logo}" x="${cx - 70}" y="52" width="140" height="76" preserveAspectRatio="xMidYMid meet"/>`;
  out += T(cx, 160 + top, String(b.name).toUpperCase(), fs(String(b.name), 760, 28, 0.7), `fill="${P.accent}" font-weight="700" letter-spacing="3" font-family='${P.face.replace(/'/g, '')}'`);
  out += T(cx, 238 + top, heading, fs(heading, 880, serif ? 56 : 50, 0.55), `fill="${P.ink}" font-weight="700" font-family='${P.face.replace(/'/g, '')}'`);
  out += T(cx, 288 + top, 'This certificate is proudly presented to', 20, `fill="#4b5563" font-style="italic" font-family='${P.face.replace(/'/g, '')}'`);
  out += T(cx, 372 + top, recipient, fs(recipient, 820, 66, 0.46), `fill="${P.ink}" font-style="italic" font-weight="700" font-family='Georgia, "Times New Roman", serif'`);
  out += `<line x1="${cx - 320}" y1="${392 + top}" x2="${cx + 320}" y2="${392 + top}" stroke="${P.accent}" stroke-width="1.5"/>`;
  descLines.forEach((l, i) => { out += T(cx, dy0 + i * 30, l, 21, `fill="${P.ink}" font-family='${P.face.replace(/'/g, '')}'`); });
  out += T(cx, dy0 + descLines.length * 30 + 22, dates, 16, `fill="#4b5563" font-family='${P.face.replace(/'/g, '')}'`);
  // signatures, stamp, QR
  const sigs: { name: string; title?: string }[] = dat.signatories?.length ? dat.signatories : b.signatory ? [{ name: b.signatory, title: b.signatoryTitle }] : [];
  const sx = cx - 330; const sigImg = okImg(b.signature);
  sigs.slice(0, 2).forEach((s, i) => {
    const x = sx + i * 220;
    if (i === 0 && sigImg) out += `<image href="${sigImg}" x="${x - 85}" y="598" width="170" height="58" preserveAspectRatio="xMidYMid meet"/>`;
    out += `<line x1="${x - 95}" y1="662" x2="${x + 95}" y2="662" stroke="#6b7280" stroke-width="1.2"/>${T(x, 684, s.name, fs(s.name, 190, 17, 0.55), `fill="${P.ink}" font-weight="700" font-family='${P.face.replace(/'/g, '')}'`)}${s.title ? T(x, 704, s.title, fs(s.title, 190, 14, 0.52), `fill="#4b5563" font-family='${P.face.replace(/'/g, '')}'`) : ''}`;
  });
  if (dat.stamp) {
    const [sw, sh] = STAMP_BOX[dat.stamp.shape as keyof typeof STAMP_BOX] ?? [200, 200]; const k = 150 / Math.max(sw, sh); const w = Math.round(sw * k), h = Math.round(sh * k); const x = cx + 90, y = 654 - h / 2 - 20;
    out += `<g transform="rotate(${Number(dat.stamp.tilt) || 0} ${x + w / 2} ${y + h / 2})" style="mix-blend-mode:multiply"><svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${sw} ${sh}">${stampSvg(dat.stamp, uid + 's').replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg></g>`.replace('<g ', `<g fill="${/^#[0-9a-fA-F]{6}$/.test(dat.stamp.color) ? dat.stamp.color : '#1e3a8a'}" stroke="${/^#[0-9a-fA-F]{6}$/.test(dat.stamp.color) ? dat.stamp.color : '#1e3a8a'}" font-weight="700" `);
  }
  const q = url ? qrShape(url) : null;
  if (q && url) { const qx = cx + 330 + (tplId === 'cert-modern' ? 0 : 0); out += `<g transform="translate(${qx - 49} 576) scale(${(98 / q.size).toFixed(4)})"><rect width="${q.size}" height="${q.size}" fill="#fff"/><path d="${q.d}" fill="#000"/></g>${T(qx, 694, 'Scan to verify', 13, `fill="${P.ink}" font-weight="700" font-family="Arial, sans-serif"`)}${T(qx, 710, d.code ?? '', 12, `fill="#4b5563" font-family="Courier New, monospace"`)}`; }
  out += T(cx, 738, url && d.code ? `${d.number}  ·  Scan the QR code to verify  ·  Code ${d.code}${d.fingerprint ? `  ·  Fingerprint ${d.fingerprint}` : ''}` : 'Preview only. Issue it to get the certificate number, verification code and QR, and to print, download or share.', 12, `fill="#6b7280" font-family="Arial, sans-serif"`);
  const mark = !url ? 'PREVIEW' : WATERMARK[d.standing]; if (mark) out += `<text x="${W / 2}" y="${H / 2 + 40}" font-size="190" font-weight="900" text-anchor="middle" fill="${!url ? '#64748b' : '#dc2626'}" fill-opacity="0.16" letter-spacing="10" transform="rotate(-20 ${W / 2} ${H / 2})">${mark}</text>`;
  const dims = size ? ` width="${size.w}" height="${size.h}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}"${dims} role="img" aria-label="${esc(heading)} for ${esc(recipient)}">${out}</svg>`;
}

export function CertView({ d, verifyUrl, printCopy = false }: { d: DocRec; verifyUrl?: string; printCopy?: boolean }) {
  const html = useMemo(() => certSvg(d, verifyUrl, printCopy ? 'cp' : 'cv'), [d, verifyUrl, printCopy]);
  return <div id={printCopy ? undefined : 'doc-view'} className="mx-auto w-full max-w-[900px] overflow-hidden rounded-lg border border-slate-300 bg-white shadow-card [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" style={{ colorScheme: 'light' }} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Either kind, picked from the record. */
export const DocView = ({ d, verifyUrl, printCopy }: { d: DocRec; verifyUrl?: string; printCopy?: boolean }) => (d.kind === 'certificate' ? <CertView d={d} verifyUrl={verifyUrl} printCopy={printCopy} /> : <SaleView d={d} verifyUrl={verifyUrl} printCopy={printCopy} />);
export { fmtDateTime };
