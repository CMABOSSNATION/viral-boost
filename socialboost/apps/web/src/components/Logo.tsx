import { useId } from 'react';

/** The VIRAL BOOST mark: a "V" whose right stroke climbs into an arrow, with a gold coin dot. Gradient ids are unique per instance. */
export function LogoMark({ size = 36, title }: { size?: number; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} focusable="false">
      {title && <title>{title}</title>}
      <defs><linearGradient id={id} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#5b49ee" /><stop offset=".6" stopColor="#8b4dff" /><stop offset="1" stopColor="#c4411f" /></linearGradient></defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill={`url(#${id})`} />
      <path d="M12.5 15 21 33l14.5-20" fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M28 12.5h8v8" fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="36.5" cy="35" r="3.6" fill="#ffb224" />
    </svg>
  );
}

export function Logo({ size = 34, tagline = false }: { size?: number; tagline?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="leading-none">
        <span className="block font-display text-[1.02rem] tracking-[0.02em]"><span className="font-extrabold">VIRAL</span> <span className="font-medium text-brand-600 dark:text-brand-400">BOOST</span></span>
        {tagline && <span className="mt-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Discover. Promote. Grow.</span>}
      </span>
    </span>
  );
}
