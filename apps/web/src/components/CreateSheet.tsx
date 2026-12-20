import { useEffect, useRef, type ComponentType, type SVGProps } from 'react';
import { Link } from 'react-router-dom';
import { Bag, Briefcase, Chat, Cross, Docs, Note } from './Icons';

type Ico = ComponentType<SVGProps<SVGSVGElement>>;
const OPTIONS: { to: string; label: string; hint: string; Icon: Ico; tint: string }[] = [
  { to: '/market/sell', label: 'List an item', hint: 'Sell on the marketplace', Icon: Bag, tint: 'bg-blue-500/20 text-blue-300' },
  { to: '/post-gig', label: 'Post a gig', hint: 'Say what you need and get offers', Icon: Briefcase, tint: 'bg-teal-500/20 text-teal-300' },
  { to: '/post-service', label: 'Offer a service', hint: 'Sell your skills in packages', Icon: Briefcase, tint: 'bg-emerald-500/20 text-emerald-300' },
  { to: '/music/upload', label: 'Upload music', hint: 'Share your songs free', Icon: Note, tint: 'bg-brand-500/25 text-brand-300' },
  { to: '/my-documents', label: 'Make a document', hint: 'Invoice, quotation, certificate or stamp', Icon: Docs, tint: 'bg-amber-500/20 text-amber-300' },
  { to: '/post-casting', label: 'Post a casting call', hint: 'Find actors, dancers and crew', Icon: Chat, tint: 'bg-rose-500/20 text-rose-300' },
];

/** The "Create" shortcut: a bottom sheet listing everything a member can start making. */
export function CreateSheet({ onClose }: { onClose: () => void }) {
  const first = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    first.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="create-title">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-md animate-sheet rounded-t-3xl border border-white/10 bg-ink-800 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-slate-100 shadow-lift sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between"><h2 id="create-title" className="font-display text-lg font-bold">Create</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-xl hover:bg-white/10"><Cross /></button></div>
        <ul className="grid gap-2">
          {OPTIONS.map(({ to, label, hint, Icon, tint }, i) => (
            <li key={to}><Link ref={i === 0 ? first : undefined} to={to} onClick={onClose} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 transition hover:border-brand-500/50 hover:bg-white/10">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tint}`}><Icon width="1.3em" height="1.3em" /></span>
              <span className="min-w-0"><span className="block text-sm font-bold">{label}</span><span className="block truncate text-xs text-slate-400">{hint}</span></span></Link></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
