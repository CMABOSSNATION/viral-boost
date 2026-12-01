import { Link } from 'react-router-dom';
import { useSeo } from '../../seo/useSeo';
import { Orbit } from '../../components/PublicBits';

export default function NotFound() {
  useSeo('/404', { noindex: true, title: 'Page not found' });
  return (
    <div className="relative overflow-hidden"><Orbit className="-right-32 -top-20 h-[460px] w-[460px]" />
      <div className="wrap relative py-28 text-center"><p className="eyebrow mb-3">Error 404</p><h1 className="text-5xl font-extrabold">This page drifted out of orbit</h1>
        <p className="mx-auto mt-4 max-w-md text-slate-600 dark:text-slate-300">The page you are looking for does not exist or has moved.</p>
        <div className="mt-8 flex justify-center gap-3"><Link to="/" className="btn-primary">Back home</Link><Link to="/contact" className="btn-ghost">Contact us</Link></div></div></div>
  );
}
