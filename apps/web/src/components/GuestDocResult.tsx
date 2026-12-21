import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DocView, CERT_H, CERT_W, certSvg } from './DocView';
import { svgToPng } from './StampArt';
import { PrintRoot, btn, btn2 } from './DocBits';
import { KIND_LABEL, certType, printDoc, saleText, saveBlob, verifyLink, type DocRec } from '../lib/docs';

/** What a guest sees after paying: the finished document, ready to print, save and share. It is kept on our server and anyone can check it with its code. */
export function GuestDocResult({ d, onNew }: { d: DocRec; onNew: () => void }) {
  const [msg, setMsg] = useState(''); const url = verifyLink(d.code!); const cert = d.kind === 'certificate';
  const png = async () => { try { saveBlob(await svgToPng(certSvg(d, url, 'dl', { w: CERT_W * 2, h: CERT_H * 2 }), CERT_W * 2, CERT_H * 2), `${d.number}.png`); } catch (e) { setMsg((e as Error).message); } };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setMsg('Link copied.'); } catch { setMsg(url); } };
  const wa = `https://wa.me/?text=${encodeURIComponent(!cert ? saleText(d, url) : `${certType(d.data.certType).heading} for ${d.party}\nVerify it here: ${url}`)}`;
  return (
    <div className="wrap max-w-3xl py-6">
      <h1 className="text-2xl font-bold">{KIND_LABEL[d.kind]} {d.number}</h1>
      <p role="status" className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-200">Payment received. Your document is ready. Save or print it now. Anyone can check it is genuine with the code <b>{d.code}</b>.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={btn} onClick={() => printDoc(cert ? 'a4-landscape' : 'a4')}>Print or save as PDF</button>
        {cert && <button className={btn2} onClick={png}>Download PNG</button>}
        <a className={btn2} href={wa} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
        <button className={btn2} onClick={copy}>Copy verification link</button>
      </div>
      {msg && <p role="status" className="mt-2 text-sm">{msg}</p>}
      <div className="mt-4 overflow-x-auto"><DocView d={d} verifyUrl={url} /></div>
      <PrintRoot><DocView d={d} verifyUrl={url} printCopy /></PrintRoot>
      <div className="mt-5 flex flex-wrap gap-3 text-sm"><button className="font-semibold underline" onClick={onNew}>Make another</button><Link to="/register" className="font-semibold underline">Create a free account to keep a list of your documents</Link></div>
    </div>
  );
}
