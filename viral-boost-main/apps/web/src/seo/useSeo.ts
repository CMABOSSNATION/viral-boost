import { useEffect } from 'react';
import site from '../../site.config.json';

type Page = (typeof site.pages)[number];
export const pageFor = (path: string): Page | undefined => site.pages.find((p) => p.path === path);

function setMeta(sel: string, attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(sel);
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute('content', content);
}

/** Client-side counterpart of the build-time prerender: keeps title, description, canonical and robots correct while navigating. */
export function useSeo(path: string, opts: { noindex?: boolean; title?: string; description?: string } = {}) {
  useEffect(() => {
    const p = pageFor(path);
    const title = opts.title ?? p?.title ?? site.name; const description = opts.description ?? p?.description ?? '';
    const url = site.url.replace(/\/$/, '') + (path === '/' ? '/' : path);
    document.title = title === site.name || title.includes(site.name) ? title : `${title} | ${site.name}`;
    setMeta('meta[name="description"]', 'name', 'description', description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', document.title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', description);
    setMeta('meta[property="og:url"]', 'property', 'og:url', url);
    let canon = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canon) { canon = document.createElement('link'); canon.rel = 'canonical'; document.head.appendChild(canon); }
    canon.href = url;
    const noindex = opts.noindex ?? (p as { noindex?: boolean } | undefined)?.noindex ?? false;
    let robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (noindex) { if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.appendChild(robots); } robots.content = 'noindex, nofollow'; }
    else robots?.remove();
  }, [path, opts.noindex, opts.title, opts.description]);
}
