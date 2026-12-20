import { useMemo } from 'react';
import type { StampCfg } from '../lib/docs';

// A stamp is drawn from its design (a small object), as SVG text. The same string is shown on screen, printed, and turned into a transparent PNG,
// so what you see is what you download. All text is escaped and only small data-URL pictures are accepted.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const FONT: Record<StampCfg['font'], string> = { sans: 'Arial, Helvetica, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: '"Courier New", Courier, monospace', condensed: '"Arial Narrow", "Roboto Condensed", Arial, sans-serif', rounded: '"Trebuchet MS", "Segoe UI", Verdana, sans-serif' };
const okImg = (s?: string) => (s && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '');
const okColor = (s: string) => (/^#[0-9a-fA-F]{6}$/.test(s) ? s : '#1e3a8a');
const fit = (text: string, room: number, max: number, min = 8) => Math.max(min, Math.min(max, Math.floor(room / (Math.max(1, text.length) * 0.72))));
export const STAMP_BOX: Record<StampCfg['shape'], [number, number]> = { round: [200, 200], oval: [240, 160], rect: [260, 130], square: [170, 170] };
const star = (cx: number, cy: number, r: number) => { const p: string[] = []; for (let i = 0; i < 10; i++) { const a = (Math.PI / 5) * i - Math.PI / 2; const rr = i % 2 ? r * 0.42 : r; p.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`); } return `<polygon points="${p.join(' ')}"/>`; };

export function stampSvg(cfg: StampCfg, uid = 's', size?: { w: number; h: number }): string {
  const c = okColor(cfg.color); const [W, H] = STAMP_BOX[cfg.shape] ?? STAMP_BOX.round; const font = FONT[cfg.font] ?? FONT.sans; const logo = okImg(cfg.logo);
  const sw = cfg.border === 'thick' ? 6 : cfg.border === 'single' ? 3.5 : 3; const dash = cfg.border === 'dotted' ? ' stroke-dasharray="0.1 6" stroke-linecap="round"' : ''; const swo = cfg.border === 'dotted' ? 4.5 : sw;
  const u1 = cfg.line1.toUpperCase(); const u2 = cfg.line2.toUpperCase(); const t1 = esc(u1); const t2 = esc(u2); const lines = cfg.center.filter((x) => x.trim()).slice(0, 3).map((x) => x.toUpperCase());
  const txt = (x: number, y: number, s: string, fs: number, extra = '') => `<text x="${x}" y="${y}" font-size="${fs}" text-anchor="middle" ${extra}>${esc(s)}</text>`;
  const maxFs = [0, 26, 20, 15];
  const middle = (cx: number, y0: number, y1: number, room: number) => { const L = lines.length; if (!L) return ''; const step = (y1 - y0) / L; return lines.map((s, i) => { const fs = fit(s, room, maxFs[L]); return txt(cx, +(y0 + step * (i + 0.5) + fs * 0.35).toFixed(1), s, fs); }).join(''); };
  const rule = (x1: number, x2: number, y: number) => `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke-width="1.2"/>`;
  let body = '';
  if (cfg.shape === 'round') {
    body = `<circle cx="100" cy="100" r="95" fill="none" stroke-width="${swo}"${dash}/>${cfg.border === 'double' ? '<circle cx="100" cy="100" r="88" fill="none" stroke-width="1.4"/>' : ''}<circle cx="100" cy="100" r="56" fill="none" stroke-width="1.4"/>
      <defs><path id="${uid}t" d="M 30 100 A 70 70 0 0 1 170 100"/><path id="${uid}b" d="M 20 100 A 80 80 0 0 0 180 100"/></defs>
      <text font-size="${fit(u1, 175, 20)}" text-anchor="middle" letter-spacing="1"><textPath href="#${uid}t" xlink:href="#${uid}t" startOffset="50%">${t1}</textPath></text>
      ${t2 ? `<text font-size="${fit(u2, 195, 14)}" text-anchor="middle" letter-spacing="1"><textPath href="#${uid}b" xlink:href="#${uid}b" startOffset="50%">${t2}</textPath></text>` : ''}
      ${cfg.star ? `<g stroke="none">${star(15, 100, 7)}${star(185, 100, 7)}</g>` : ''}
      ${logo ? `<image href="${logo}" x="82" y="52" width="36" height="36" preserveAspectRatio="xMidYMid meet"/>${middle(100, 94, 142, 74)}` : middle(100, 66, 134, 88)}`;
  } else if (cfg.shape === 'oval') {
    body = `<ellipse cx="120" cy="80" rx="114" ry="74" fill="none" stroke-width="${swo}"${dash}/>${cfg.border === 'double' ? '<ellipse cx="120" cy="80" rx="106" ry="66" fill="none" stroke-width="1.4"/>' : ''}<ellipse cx="120" cy="80" rx="68" ry="36" fill="none" stroke-width="1.2"/>
      <defs><path id="${uid}t" d="M 40 80 A 80 48 0 0 1 200 80"/><path id="${uid}b" d="M 26 80 A 94 62 0 0 0 214 80"/></defs>
      <text font-size="${fit(u1, 190, 18)}" text-anchor="middle" letter-spacing="1"><textPath href="#${uid}t" xlink:href="#${uid}t" startOffset="50%">${t1}</textPath></text>
      ${t2 ? `<text font-size="${fit(u2, 200, 13)}" text-anchor="middle" letter-spacing="1"><textPath href="#${uid}b" xlink:href="#${uid}b" startOffset="50%">${t2}</textPath></text>` : ''}
      ${cfg.star ? `<g stroke="none">${star(18, 80, 6)}${star(222, 80, 6)}</g>` : ''}
      ${logo ? `<image href="${logo}" x="108" y="48" width="24" height="24" preserveAspectRatio="xMidYMid meet"/>${middle(120, 74, 106, 104)}` : middle(120, 56, 104, 110)}`;
  } else {
    const sq = cfg.shape === 'square'; const w = sq ? 170 : 260; const h = sq ? 170 : 130; const cx = w / 2;
    body = `<rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="9" fill="none" stroke-width="${swo}"${dash}/>${cfg.border === 'double' ? `<rect x="12" y="12" width="${w - 24}" height="${h - 24}" rx="5" fill="none" stroke-width="1.4"/>` : ''}
      ${txt(cx, sq ? 36 : 40, u1, fit(u1, w - 46, sq ? 17 : 24), 'letter-spacing="1"')}${rule(26, w - 26, sq ? 46 : 50)}
      ${u2 ? txt(cx, h - (sq ? 18 : 15), u2, fit(u2, w - 46, sq ? 11 : 13), 'letter-spacing="1"') : ''}${u2 ? rule(26, w - 26, h - (sq ? 32 : 30)) : ''}
      ${logo ? `<image href="${logo}" x="${sq ? 66 : 20}" y="${sq ? 54 : 56}" width="${sq ? 38 : 44}" height="${sq ? 38 : 44}" preserveAspectRatio="xMidYMid meet"/>${sq ? middle(cx, 96, h - 36, w - 50) : middle(158, 56, h - 34, 150)}` : middle(cx, sq ? 52 : 54, u2 ? h - (sq ? 34 : 32) : h - 20, w - 50)}`;
  }
  const dims = size ? ` width="${size.w}" height="${size.h}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}"${dims} role="img" aria-label="${esc(cfg.line1)} stamp" fill="${c}" stroke="${c}" font-family='${font.replace(/'/g, '')}' font-weight="700">${body}</svg>`;
}

/** A stamp on screen. It looks like ink on paper (multiply) and tilts a little, like a real one. `px` is the longest side. */
export function Stamp({ cfg, px = 160, className = '', flat = false }: { cfg: StampCfg; px?: number; className?: string; flat?: boolean }) {
  const [W, H] = STAMP_BOX[cfg.shape] ?? STAMP_BOX.round; const k = px / Math.max(W, H); const uid = useMemo(() => 's' + Math.random().toString(36).slice(2, 8), []);
  const html = useMemo(() => stampSvg(cfg, uid, { w: Math.round(W * k), h: Math.round(H * k) }), [cfg, uid, W, H, k]);
  return <span role="img" aria-label={`Stamp of ${cfg.line1}`} className={`inline-block leading-[0] ${className}`} style={{ transform: flat ? undefined : `rotate(${cfg.tilt || 0}deg)`, mixBlendMode: flat ? undefined : 'multiply' }} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Draws any SVG string to a PNG (transparent background), optionally rotated by `tilt` degrees on a canvas big enough to hold it. */
export async function svgToPng(svg: string, w: number, h: number, tilt = 0): Promise<Blob> {
  const img = new Image(); img.decoding = 'async';
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('Could not draw the picture')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const r = (tilt * Math.PI) / 180; const CW = Math.ceil(w * Math.abs(Math.cos(r)) + h * Math.abs(Math.sin(r))); const CH = Math.ceil(w * Math.abs(Math.sin(r)) + h * Math.abs(Math.cos(r)));
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const g = cv.getContext('2d')!;
  g.translate(CW / 2, CH / 2); g.rotate(r); g.drawImage(img, -w / 2, -h / 2, w, h);
  return new Promise((ok, bad) => cv.toBlob((b) => (b ? ok(b) : bad(new Error('Could not make the PNG'))), 'image/png'));
}
/** The stamp as a transparent PNG. `px` is the longest side before tilting. */
export function stampPng(cfg: StampCfg, px = 1000): Promise<Blob> {
  const [W, H] = STAMP_BOX[cfg.shape] ?? STAMP_BOX.round; const k = px / Math.max(W, H); const w = Math.round(W * k), h = Math.round(H * k);
  return svgToPng(stampSvg(cfg, 'p', { w, h }), w, h, cfg.tilt || 0);
}
const toDataUrl = (b: Blob) => new Promise<string>((ok, bad) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => bad(new Error('read failed')); f.readAsDataURL(b); });
/** A small PNG of the stamp that fits the Receipts tool's picture limit (about 16 KB), or null if the design is too detailed. */
export async function stampPngFit(cfg: StampCfg, maxChars = 15_500): Promise<string | null> {
  for (const px of [260, 220, 180, 150, 120]) { const u = await toDataUrl(await stampPng(cfg, px)); if (u.length <= maxChars) return u; }
  return null;
}
