import type { ReactNode, SVGProps } from 'react';
// Small inline icon set (no icon-font / library download). Decorative by default; pass title to expose.
type P = SVGProps<SVGSVGElement> & { title?: string };
const base = (children: ReactNode, { title, ...p }: P) => (
  <svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} {...p}>
    {title && <title>{title}</title>}{children}
  </svg>
);
export const Check = (p: P) => base(<path d="M5 12.5l4.5 4.5L19 7.5" />, p);
export const Cross = (p: P) => base(<path d="M6 6l12 12M18 6L6 18" />, p);
export const Arrow = (p: P) => base(<path d="M5 12h14M13 6l6 6-6 6" />, p);
export const Menu = (p: P) => base(<path d="M4 7h16M4 12h16M4 17h16" />, p);
export const Sun = (p: P) => base(<><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" /></>, p);
export const Moon = (p: P) => base(<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />, p);
export const Shield = (p: P) => base(<><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M9 12l2 2 4-4" /></>, p);
export const Lock = (p: P) => base(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>, p);
export const Chart = (p: P) => base(<><path d="M4 20V4" /><path d="M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>, p);
export const Link2 = (p: P) => base(<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>, p);
export const Users = (p: P) => base(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5" /><path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c2 .6 3.2 2.3 3.5 5.2" /></>, p);
export const Globe = (p: P) => base(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></>, p);
export const Bolt = (p: P) => base(<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />, p);
export const Phone = (p: P) => base(<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>, p);
export const Mail = (p: P) => base(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3.5 7l8.5 6 8.5-6" /></>, p);
export const Coin = (p: P) => base(<><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5 12 9l3.5 5.5" /></>, p);
export const Spark = (p: P) => base(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />, p);
export const Eye = (p: P) => base(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>, p);
export const Home = (p: P) => base(<path d="M4 11l8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19z" />, p);
export const Compass = (p: P) => base(<><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></>, p);
export const Megaphone = (p: P) => base(<><path d="M4 10v4a1 1 0 0 0 1 1h2l8 4V5L7 9H5a1 1 0 0 0-1 1z" /><path d="M18.5 9.5a4 4 0 0 1 0 5" /></>, p);
export const Wallet = (p: P) => base(<><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" /><rect x="4" y="8" width="16" height="11" rx="2.5" /><path d="M16 13.5h.01" strokeWidth="2.6" /></>, p);
export const Bell = (p: P) => base(<><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>, p);
export const Logout = (p: P) => base(<><path d="M10 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H10" /><path d="M14 8l4 4-4 4M18 12H9.5" /></>, p);
export const Clipboard = (p: P) => base(<><rect x="6" y="5" width="12" height="15" rx="2" /><path d="M9.5 5V4h5v1M9.5 11h5M9.5 15h3" /></>, p);
export const Plus = (p: P) => base(<path d="M12 5v14M5 12h14" />, p);
export const Chevron = (p: P) => base(<path d="M9 6l6 6-6 6" />, p);
export const Play = (p: P) => base(<path d="M8 5.5v13l11-6.5z" fill="currentColor" />, p);
export const Pause = (p: P) => base(<><rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor" /></>, p);
export const SkipNext = (p: P) => base(<><path d="M6 6l9 6-9 6z" fill="currentColor" /><path d="M18 6v12" /></>, p);
export const SkipPrev = (p: P) => base(<><path d="M18 6l-9 6 9 6z" fill="currentColor" /><path d="M6 6v12" /></>, p);
export const Note = (p: P) => base(<><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>, p);
export const Download = (p: P) => base(<path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" />, p);
export const Flag = (p: P) => base(<path d="M6 21V4m0 0h11l-2 4 2 4H6" />, p);
export const Bag = (p: P) => base(<><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>, p);
export const Call = (p: P) => base(<path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 6a2 2 0 0 1 2-2z" />, p);
export const Chat = (p: P) => base(<path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z" />, p);
export const Gift = (p: P) => base(<><rect x="4" y="9" width="16" height="11" rx="1.5" /><path d="M12 9v11M4 13.5h16" /><path d="M12 9c-2.6 0-4.2-1.1-4.2-2.6S9.6 4 11 5.4zM12 9c2.6 0 4.2-1.1 4.2-2.6S14.4 4 13 5.4z" /></>, p);
export const Share = (p: P) => base(<><circle cx="6" cy="12" r="2.3" /><circle cx="17.5" cy="6" r="2.3" /><circle cx="17.5" cy="18" r="2.3" /><path d="M8 11l7.5-4M8 13l7.5 4" /></>, p);
/** Music: a note riding a sound wave. Used for the Music tab and the Music shortcut. */
export const MusicWave = (p: P) => base(<><path d="M9.5 17.5V6.5l8-1.8v10.8" /><circle cx="7" cy="17.5" r="2.5" /><circle cx="15.5" cy="15.5" r="2.5" /><path d="M2.5 11v2M21.5 9.5v3" /></>, p);
/** Gigs: a briefcase. */
export const Briefcase = (p: P) => base(<><rect x="3" y="7.5" width="18" height="12" rx="2.5" /><path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5M3 13h18" /></>, p);

export const Receipt = (p: P) => base(<><path d="M6 3h12v18l-2.5-1.6L13 21l-2-1.6L9 21l-2.5-1.6L6 21z" /><path d="M9 8h6M9 12h6M9 16h3" /></>, p);

/** Business documents: a stamped sheet. */
export const Docs = (p: P) => base(<><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h3" /></>, p);

export const Crown = (p: P) => base(<><path d="M3.5 8l4.5 4 4-6.5 4 6.5 4.5-4-1.8 10.5H5.3z" fill="currentColor" fillOpacity=".18" /><path d="M5.5 20.5h13" /></>, p);
export const Gear = (p: P) => base(<><circle cx="12" cy="12" r="3" /><path d="M12 2.8l1.6 2.3 2.8-.5.9 2.7 2.7.9-.5 2.8 2.3 1.6-2.3 1.6.5 2.8-2.7.9-.9 2.7-2.8-.5L12 21.2l-1.6-2.3-2.8.5-.9-2.7-2.7-.9.5-2.8L2.2 12l2.3-1.6-.5-2.8 2.7-.9.9-2.7 2.8.5z" /></>, p);
export const Headset = (p: P) => base(<><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="13" width="4" height="6" rx="1.8" /><rect x="17" y="13" width="4" height="6" rx="1.8" /><path d="M19 19c0 1.7-1.8 2.5-4.5 2.5" /></>, p);
export const Rocket = (p: P) => base(<><path d="M12 3c3 2 4.5 5 4.5 8.5L14 15h-4l-2.5-3.5C7.5 8 9 5 12 3z" /><circle cx="12" cy="9.5" r="1.5" /><path d="M8 13l-3 2v3l3-1.5M16 13l3 2v3l-3-1.5M10.5 17.5L12 21l1.5-3.5" /></>, p);
export const Store = (p: P) => base(<><path d="M4 9.500l1.400-4.500h13.200L20 9.500" /><path d="M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0" /><path d="M5.500 12.500V20h13v-7.500M10 20v-4.500h4V20" /></>, p);
export const Cart = (p: P) => base(<><path d="M3 4h2.500l2 11h10l2-8H7" /><circle cx="9" cy="19" r="1.500" /><circle cx="17" cy="19" r="1.500" /></>, p);
export const ChevronDown = (p: P) => base(<path d="M6 9l6 6 6-6" />, p);
export const Shuffle = (p: P) => base(<path d="M3 7h3.5c2 0 3.2 1 4.3 2.7l2.4 3.6c1.1 1.7 2.3 2.7 4.3 2.7H21M3 17h3.5c1.4 0 2.4-.5 3.2-1.4M13 8.2C13.8 7.5 14.9 7 16.5 7H21M18.5 4.5L21 7l-2.5 2.5M18.5 14.5L21 17l-2.5 2.5" />, p);
export const Repeat = (p: P) => base(<path d="M17 3l3 3-3 3M4 11V9.5A3.5 3.5 0 0 1 7.5 6H20M7 21l-3-3 3-3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H4" />, p);
export const Queue = (p: P) => base(<path d="M4 6h12M4 11h12M4 16h7M17 14v6l4-3z" />, p);
export const Heart = (p: P) => base(<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />, p);
export const HeartFill = (p: P) => base(<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill="currentColor" />, p);
