import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { btn, btn2, card, when } from '../lib/ui';

export default function Referrals() {
  const q = useQuery({ queryKey: ['referrals'], queryFn: () => api<{ code: string; link: string; rewardCoins: number; stats: { total: number; rewarded: number; pending: number }; referrals: { username: string; status: string; createdAt: string }[] }>('/referrals') });
  const [copied, setCopied] = useState(false); const d = q.data;
  const share = async () => {
    if (!d) return;
    if (navigator.share) { try { await navigator.share({ title: 'Join VIRAL BOOST', url: d.link }); return; } catch { /* fall through to copy */ } }
    await navigator.clipboard.writeText(d.link); setCopied(true);
  };
  return (
    <div className="space-y-3 px-4">
      <h1 className="text-xl font-semibold">Referrals</h1>
      {d && (<>
        <div className={`${card} space-y-2`}>
          <p className="text-sm">Earn <b>UGX {d.rewardCoins}</b> when someone you invite verifies their email and completes their first real task.</p>
          <p className="break-all rounded-lg bg-slate-100 p-2 text-sm dark:bg-slate-800">{d.link}</p>
          <div className="flex gap-2"><button className={btn} onClick={share}>{copied ? 'Copied' : 'Share link'}</button><span className="self-center text-sm">Code: <b>{d.code}</b></span></div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[['Invited', d.stats.total], ['Rewarded', d.stats.rewarded], ['Pending', d.stats.pending]].map(([k, v]) => <div key={k as string} className={card}><p className="text-xs text-slate-500">{k}</p><p className="text-xl font-bold">{v}</p></div>)}
        </div>
        {d.referrals.map((r, i) => <div key={i} className={`${card} flex justify-between text-sm`}><span>{r.username} · {when(r.createdAt)}</span><b>{r.status}</b></div>)}
        <p className="text-xs text-slate-500">Rewards are checked for abuse. Invitations from the same network or fake accounts may be held for review or declined.</p>
      </>)}
    </div>
  );
}
