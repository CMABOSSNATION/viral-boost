import { useEffect, useRef } from 'react';
declare global { interface Window { turnstile?: { render: (el: HTMLElement, o: object) => void } } }

/** Cloudflare Turnstile widget. Renders nothing unless VITE_TURNSTILE_SITEKEY is set at build time. */
export function Turnstile({ onToken }: { onToken: (t: string) => void }) {
  const key = import.meta.env.VITE_TURNSTILE_SITEKEY as string | undefined;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!key) return;
    const render = () => ref.current && window.turnstile?.render(ref.current, { sitekey: key, callback: onToken });
    if (window.turnstile) { render(); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = render;
    document.head.appendChild(s);
  }, [key, onToken]);
  return key ? <div ref={ref} className="my-2" /> : null;
}
