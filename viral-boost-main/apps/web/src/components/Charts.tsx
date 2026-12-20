import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface Series { key: string; label: string; color: string }
export const COLORS = { brand: '#7565fb', green: '#16a34a', red: '#dc2626', amber: '#d97706', sky: '#0284c7' };
const tick = { fontSize: 11, fill: '#94a3b8' };
const short = (d: string) => d.slice(5);   // MM-DD

/** Time series (one area per series). Phone-friendly: responsive, no fixed width, few ticks. */
export function TrendChart({ data, series, height = 190 }: { data: { day: string; [k: string]: number | string }[]; series: Series[]; height?: number }) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b822" />
          <XAxis dataKey="day" tickFormatter={short} tick={tick} interval="preserveStartEnd" minTickGap={28} />
          <YAxis tick={tick} allowDecimals={false} width={44} />
          <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} labelFormatter={(l) => String(l)} />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s) => <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} fill={s.color} fillOpacity={0.15} strokeWidth={2} />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarsChart({ data, xKey, series, height = 170 }: { data: Record<string, number | string>[]; xKey: string; series: Series[]; height?: number }) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b822" />
          <XAxis dataKey={xKey} tick={tick} />
          <YAxis tick={tick} allowDecimals={false} width={44} />
          <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
          {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
