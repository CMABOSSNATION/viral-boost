import { useState } from 'react';
import { btn2 } from '../lib/ui';
import { Share } from './Icons';

/** Share a public song or item link: the phone's share sheet when available, otherwise copy the link. */
export function ShareButton({ path, title, text, compact = false, className }: { path: string; title: string; text: string; compact?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.origin + path;
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); return; } catch (e) { if ((e as DOMException).name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt('Copy this link', url); }
  };
  if (compact) return <button onClick={share} aria-label={`Share ${title}`} title={copied ? 'Link copied' : 'Share'} className={className ?? 'grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'}>{copied ? <span className="text-[10px] font-bold">Copied</span> : <Share />}</button>;
  return <button onClick={share} className={className ?? btn2}><Share width="1.1em" height="1.1em" />{copied ? 'Link copied' : 'Share'}</button>;
}
