import { useId } from 'react';

/** The Music icon: a gradient tile with a note and an equalizer. `live` makes the bars dance (still when the person prefers reduced motion). */
export function MusicIcon({ size = 56, live = false, title }: { size?: number; live?: boolean; title?: string }) {
  const id = useId().replace(/:/g, '');
  const bar = (x: number, h: number, d: string) => <rect key={x} x={x} y={44 - h} width="4" height={h} rx="2" fill="#fff" fillOpacity=".92" className={live ? 'origin-bottom animate-eq' : ''} style={live ? { animationDelay: d, transformBox: 'fill-box' } : undefined} />;
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} focusable="false" className="shrink-0 drop-shadow-[0_8px_14px_rgba(91,73,238,.35)]">
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={`${id}g`} x1="4" y1="2" x2="52" y2="54" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#5b49ee" /><stop offset=".55" stopColor="#9a4dff" /><stop offset="1" stopColor="#ff6a3d" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <rect x="2" y="2" width="52" height="52" rx="16" fill={`url(#${id}g)`} />
      <rect x="2" y="2" width="52" height="52" rx="16" fill={`url(#${id}s)`} />
      <path d="M30 31V13.5l11-2.5v15" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="25.5" cy="31.5" rx="5" ry="4" fill="#fff" /><ellipse cx="36.5" cy="26.5" rx="5" ry="4" fill="#fff" />
      {bar(13, 8, '0s')}{bar(19, 14, '.15s')}{bar(25, 6, '.3s')}
      <circle cx="44.5" cy="44" r="3" fill="#ffb224" />
    </svg>
  );
}
