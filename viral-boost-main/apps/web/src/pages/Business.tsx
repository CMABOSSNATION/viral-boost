import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { btn2, card } from '../lib/ui';
import { BarsChart, COLORS, TrendChart } from '../components/Charts';

interface Biz {
  plan: { name: string; tier: string }; canExport: boolean; advanced: boolean; note: string; dataQuality: string;
  totals: { budget: number; spent: number; impressions: number; clicks: number; completions: number };
  series: { day: string; impressions: number; clicks: number; completions: number; spend: number }[] | null; countries: { country: string; visits: number }[] | null;
  campaigns: { id: string; title: string; status: string; platform: string; budgetTotal: number; budgetSpent: number; impressions: number; clicks: number; completions: number }[];
}

export default function Business() {
  const q = useQuery({ queryKey: ['business'], queryFn: () => api<Biz>('/business/overview') }); const d = q.data;
  const Stat = ({ k, v }: { k: string; v: number }) => <div className={card}><p className="text-xs text-slate-500">{k}</p><p className="text-xl font-bold">{v.toLocaleString()}</p></div>;
  const Upsell = ({ text }: { text: string }) => <div className={`${card} text-sm`}>{text} <Link to="/plans" className="font-medium text-brand-600 underline">See plans</Link></div>;
  return (
    <div className="space-y-3 px-4">
      <h1 className="text-xl font-semibold">Campaign analytics</h1>
      {d && (<>
        <p className="text-xs text-slate-500">{d.note} Data quality: <b>{d.dataQuality}</b>.</p>
        <div className="grid grid-cols-2 gap-2">
          <Stat k="Views in VIRAL BOOST" v={d.totals.impressions} /><Stat k="Click-throughs" v={d.totals.clicks} />
          <Stat k="Verified completions" v={d.totals.completions} /><Stat k="Money spent" v={d.totals.spent} />
        </div>
        {d.advanced && d.series ? (<>
          <section className={card}><h2 className="mb-2 text-sm font-medium">Last 30 days</h2>
            <TrendChart data={d.series} series={[{ key: 'impressions', label: 'Views', color: COLORS.sky }, { key: 'clicks', label: 'Clicks', color: COLORS.brand }, { key: 'completions', label: 'Completions', color: COLORS.green }]} /></section>
          <section className={card}><h2 className="mb-2 text-sm font-medium">Spend per day (UGX)</h2>
            <BarsChart data={d.series.map((s) => ({ ...s, day: s.day.slice(5) }))} xKey="day" series={[{ key: 'spend', label: 'Spend', color: COLORS.amber }]} height={150} /></section>
          {d.countries && d.countries.length > 0 && <section className={card}><h2 className="mb-2 text-sm font-medium">Visitors by country</h2>
            <BarsChart data={d.countries} xKey="country" series={[{ key: 'visits', label: 'Visits', color: COLORS.brand }]} height={150} /></section>}
        </>) : <Upsell text="Daily trends and country breakdown are part of advanced analytics (Creator plan and above)." />}
        <div className="flex gap-2">
          {d.canExport ? (<>
            <a className={`${btn2} flex-1 text-center`} href="/api/business/report.csv" download>Campaign report (CSV)</a>
            <a className={`${btn2} flex-1 text-center`} href="/api/business/report.csv?type=daily" download>Daily report (CSV)</a></>) : <Upsell text="CSV reports are available on paid plans." />}
        </div>
        <h2 className="pt-2 font-medium">Your campaigns</h2>
        {d.campaigns.map((c) => (
          <Link key={c.id} to={`/campaigns/${c.id}/stats`} className={`${card} block text-sm`}>
            <div className="flex justify-between"><b>{c.title}</b><span className="text-xs">{c.status.replace('_', ' ')}</span></div>
            <p className="text-xs text-slate-500">{c.impressions} views · {c.clicks} clicks · {c.completions} completions · {c.budgetSpent}/UGX {c.budgetTotal}</p>
          </Link>
        ))}
        {d.campaigns.length === 0 && <p className="text-sm text-slate-500">No campaigns yet.</p>}
      </>)}
    </div>
  );
}
