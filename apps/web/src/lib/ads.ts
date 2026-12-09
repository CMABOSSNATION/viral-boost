/** Google AdSense. Ads appear ONLY on the public content pages listed here, never on payment, wallet, SMS-order, login or admin screens. */
export const ADSENSE_CLIENT = 'ca-pub-5349967273177172';
/** The ad unit id (a 10-digit number) from AdSense > Ads > By ad unit > Display ads. While empty, no ad and no Google script is loaded at all. */
export const ADSENSE_SLOT = '';
export const AD_PAGES = ['/', '/faq', '/how-it-works', '/features', '/songs'];

let loading: Promise<void> | null = null;
export function loadAdSense(): Promise<void> {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
    s.onload = () => resolve(); s.onerror = () => { loading = null; reject(new Error('ads blocked')); };
    document.head.appendChild(s);
  });
  return loading;
}
