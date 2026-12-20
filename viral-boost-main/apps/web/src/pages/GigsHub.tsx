import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { btn, btn2, card } from '../lib/ui';
import { GigsCard, GigsIcon } from '../components/GigsPromo';

/** The Gigs tab inside the app: what to do next, and what needs your answer. */
export default function GigsHub() {
  const q = useQuery({ queryKey: ['my-gigs'], queryFn: () => api<{ offers: { id: string; yourMove: boolean; title: string }[]; gigs: { id: string; offers: number; status: string; title: string }[]; orders: { id: string; offerId: string; status: string; title: string; role: string }[] }>('/gigs/mine'), refetchInterval: 20000 });
  const waiting = q.data?.offers.filter((o) => o.yourMove) ?? []; const toPay = q.data?.orders.filter((o) => o.role === 'customer' && o.status === 'awaiting_payment') ?? [];
  const toDo = q.data?.orders.filter((o) => o.role === 'provider' && o.status === 'paid') ?? [];
  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3"><GigsIcon size={48} /><div><h1 className="font-display text-xl font-extrabold">Gigs &amp; services</h1><p className="text-sm text-slate-600 dark:text-slate-300">Hire someone, or earn from your skills.</p></div></header>
      {(waiting.length > 0 || toPay.length > 0 || toDo.length > 0) && (
        <section className={`${card} space-y-2 border-brand-500/30`} aria-label="Needs your attention"><h2 className="font-display font-extrabold">Needs your attention</h2>
          {toPay.map((o) => <Link key={o.id} to={`/gig-offer/${o.offerId}`} className="block rounded-xl bg-amber-50 p-3 text-sm dark:bg-amber-400/10"><b>Pay to start:</b> {o.title}</Link>)}
          {toDo.map((o) => <Link key={o.id} to={`/gig-offer/${o.offerId}`} className="block rounded-xl bg-emerald-500/10 p-3 text-sm"><b>Paid, start the work:</b> {o.title}</Link>)}
          {waiting.map((o) => <Link key={o.id} to={`/gig-offer/${o.id}`} className="block rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5"><b>Your move:</b> {o.title}</Link>)}
        </section>)}
      <div className="grid grid-cols-2 gap-3"><Link to="/post-gig" className={btn}>Post a gig</Link><Link to="/post-service" className={btn}>List a service</Link>
        <Link to="/my-gigs" className={btn2}>My gigs</Link><Link to="/my-services" className={btn2}>My services</Link>
        <Link to="/gigs" className={btn2}>Browse gigs</Link><Link to="/services" className={btn2}>Browse services</Link></div>
      <GigsCard to="/gigs" />
    </div>
  );
}
