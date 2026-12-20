/** Android picks any installed app that claims a web link, which can mean TikTok Lite, Facebook Lite and so on.
 *  An Android "intent" link names the exact app instead. If that app is not installed, Chrome opens the normal
 *  web page (browser_fallback_url), so nothing breaks. iPhone and desktop already use the right app or the web. */
const OFFICIAL_APP: Record<string, string> = {
  tiktok: 'com.zhiliaoapp.musically',
  youtube: 'com.google.android.youtube',
  instagram: 'com.instagram.android',
  facebook: 'com.facebook.katana',
  x: 'com.twitter.android',
  spotify: 'com.spotify.music',
};

/** Android is detected from the user agent, the client-hint platform, or a touch device reporting Linux (Chrome's
 *  "Desktop site" mode hides the word Android). */
const isAndroid = () => {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /android/i.test(nav.userAgent) || nav.userAgentData?.platform === 'Android' || (/linux/i.test(nav.userAgent) && !/cros/i.test(nav.userAgent) && nav.maxTouchPoints > 1);
};

export function appLink(url: string, platform?: string | null): { href: string; external: boolean } {
  const pkg = platform ? OFFICIAL_APP[platform] : undefined;
  if (!pkg || !isAndroid()) return { href: url, external: true };
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { href: url, external: true };
    const scheme = u.protocol.slice(0, -1);
    return {
      href: `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${scheme};package=${pkg};S.browser_fallback_url=${encodeURIComponent(url)};end`,
      external: false,
    };
  } catch { return { href: url, external: true }; }
}

/** Share links copied from apps carry long tracking parameters. Drop them (TikTok needs no query at all). */
export function cleanLink(raw: string): string {
  try {
    const u = new URL(raw.trim());
    if (/(^|\.)tiktok\.com$/i.test(u.hostname)) { u.search = ''; u.hash = ''; return u.toString(); }
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid$|igshid$|igsh$|si$|feature$|mibextid$|fb_|share_|sender_|_t$|_r$)/i.test(k)) u.searchParams.delete(k);
    }
    return u.toString();
  } catch { return raw.trim(); }
}
