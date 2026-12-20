import { useMemo, type ReactNode } from 'react';
import { JsonLd } from './JsonLd';

/** Shared bits for the keyword landing pages. Plain explainers: no money, no state, nothing that changes how the product works. */
export interface QA { q: string; a: string }

export function Faqs({ id, items }: { id: string; items: QA[] }) {
  const ld = useMemo(() => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }), [items]);
  return (
    <>
      <JsonLd id={`faq-${id}`} data={ld} />
      <div className="grid max-w-3xl gap-3">
        {items.map((f) => (
          <details key={f.q} className="panel group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold marker:hidden">{f.q}<span aria-hidden="true" className="text-xl text-brand-600 transition group-open:rotate-45 dark:text-brand-400">+</span></summary>
            <p className="mt-3 text-slate-600 dark:text-slate-300">{f.a}</p>
          </details>))}
      </div>
    </>
  );
}

export function Steps({ items }: { items: { t: string; d: ReactNode }[] }) {
  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {items.map((s, i) => <li key={s.t} className="panel"><h3 className="font-bold">{i + 1}. {s.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{s.d}</p></li>)}
    </ol>
  );
}

export function Points({ items }: { items: { t: string; d: ReactNode }[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map((s) => <li key={s.t} className="panel"><h3 className="font-bold">{s.t}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{s.d}</p></li>)}
    </ul>
  );
}
