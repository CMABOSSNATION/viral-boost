import { useEffect } from 'react';
/** Structured data for search engines. A data block, not executable script, so it is allowed by our CSP. */
export function JsonLd({ id, data }: { id: string; data: object }) {
  useEffect(() => {
    const el = document.createElement('script'); el.type = 'application/ld+json'; el.id = `ld-${id}`; el.text = JSON.stringify(data);
    document.head.appendChild(el); return () => el.remove();
  }, [id, data]);
  return null;
}
