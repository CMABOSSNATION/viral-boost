import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import faq from '../../content/faq.json';
import { useSeo } from '../../seo/useSeo';
import { JsonLd } from '../../components/JsonLd';
import { CtaBand, PageHero } from '../../components/PublicBits';

export default function Faq() {
  useSeo('/faq');
  const ld = useMemo(() => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }), []);
  return (
    <>
      <JsonLd id="faq" data={ld} />
      <PageHero eyebrow="FAQ" title="Frequently asked questions" intro={<>Can&rsquo;t find your answer? <Link to="/contact" className="font-semibold underline">Send us a message</Link>.</>} />
      <div className="wrap grid max-w-3xl gap-3 py-14">
        {faq.map((f) => (
          <details key={f.q} className="panel group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold marker:hidden">{f.q}<span aria-hidden="true" className="text-xl text-brand-600 transition group-open:rotate-45 dark:text-sun-400">+</span></summary>
            <p className="mt-3 text-slate-600 dark:text-slate-300">{f.a}</p>
          </details>))}
      </div>
      <CtaBand title="Still curious?" body="Create a free account and explore the marketplace." secondary={{ to: '/contact', label: 'Contact us' }} />
    </>
  );
}
