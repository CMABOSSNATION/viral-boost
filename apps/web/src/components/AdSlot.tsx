import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { ADSENSE_CLIENT, ADSENSE_SLOT, AD_PAGES, loadAdSense } from '../lib/ads';

/** One responsive Google ad at the bottom of a public content page. Does nothing on any other page, or until an ad unit id is set. */
export function AdSlot() {
  const { pathname } = useLocation(); const ref = useRef<HTMLModElement>(null);
  const show = !!ADSENSE_SLOT && AD_PAGES.includes(pathname.replace(/\/+$/, '') || '/');
  useEffect(() => {
    if (!show) return;
    let cancelled = false;
    loadAdSense().then(() => { if (!cancelled && ref.current && !ref.current.dataset.adsbygoogleStatus) { try { ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({}); } catch { /* blocked by an ad blocker: nothing to show */ } } }).catch(() => {});
    return () => { cancelled = true; };
  }, [show, pathname]);
  if (!show) return null;
  return (
    <aside aria-label="Advertisement" className="wrap my-10 text-center" key={pathname}>
      <p className="mb-1 text-[11px] uppercase tracking-wide text-slate-500">Advertisement</p>
      <ins ref={ref} className="adsbygoogle block" style={{ display: 'block', minHeight: 90 }} data-ad-client={ADSENSE_CLIENT} data-ad-slot={ADSENSE_SLOT} data-ad-format="auto" data-full-width-responsive="true" />
    </aside>
  );
}
