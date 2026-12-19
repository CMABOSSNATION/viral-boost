import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { type Kind, type StampCfg, KIND_LABEL } from '../lib/docs';

export const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-white/10 dark:bg-ink-800';
export const lab = 'mb-1 block text-sm font-semibold';
export const btn = 'rounded-xl bg-boost-btn px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';
export const btn2 = 'rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/5';

export interface DocConfig { prices: Record<Kind | 'stamp', number>; trialTotal: number; templates: { id: string; label: string; group: 'stamp' | 'certificate' | 'document' }[]; currencies: { code: string; exp: number }[]; maxStamps: number }
export interface Billing { admin: boolean; trialTotal: number; trialUsed: Record<Kind, number>; trialLeft: Record<Kind, number>; balance: number; prices: Record<Kind | 'stamp', number> }
export interface SavedStamp { id: string; name: string; config: StampCfg; unlocked: boolean }
export const useDocConfig = () => useQuery({ queryKey: ['docs-config'], queryFn: () => api<DocConfig>('/docs/config'), staleTime: 60_000 });
export const useBilling = (enabled: boolean) => useQuery({ queryKey: ['docs-billing'], queryFn: () => api<Billing>('/docs/billing'), enabled });
export const useStamps = (enabled: boolean) => useQuery({ queryKey: ['docs-stamps'], queryFn: () => api<{ stamps: SavedStamp[] }>('/docs/stamps'), enabled });
export const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;

/** What it will cost, shown BEFORE the button is pressed. Nothing is taken until the document has been made. */
export function Cost({ kind, count = 1, bill, prices }: { kind: Kind; count?: number; bill?: Billing; prices?: Record<Kind | 'stamp', number> }) {
  const price = bill?.prices[kind] ?? prices?.[kind] ?? 0; const noun = KIND_LABEL[kind].toLowerCase() + (count > 1 ? 's' : '');
  if (!bill) return <p className="text-xs text-slate-600 dark:text-slate-300">{price > 0 ? `${ugx(price)} per ${KIND_LABEL[kind].toLowerCase()}` : 'Free'} after your free ones. Log in to start.</p>;
  if (bill.admin) return <p className="text-xs text-emerald-700 dark:text-emerald-300">Free for administrators.</p>;
  const left = bill.trialLeft[kind]; const paying = Math.max(0, count - left) * price; const free = Math.min(count, left);
  const short = paying > bill.balance;
  return (
    <p className={`text-xs ${short ? 'text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-300'}`} role={short ? 'alert' : undefined}>
      {paying === 0 ? `${count > 1 ? `These ${count} ${noun} are` : `This ${noun.replace(/s$/, '')} is`} ${free > 0 ? `free (your free ${KIND_LABEL[kind].toLowerCase()})` : 'free'}.` : `${free > 0 ? `${free} free, then ` : ''}${ugx(paying)} from your wallet (${ugx(price)} each). Wallet: ${ugx(bill.balance)}.`}
      {short && <> <Link to="/shop" className="font-semibold underline">Add money</Link> to continue.</>} Nothing is charged if it cannot be made.
    </p>
  );
}

/** The part of the page that is printed. It is hidden on screen and shown only by the print rules in index.css. */
export const PrintRoot = ({ children }: { children: React.ReactNode }) => createPortal(<div id="doc-print-root" className="hidden">{children}</div>, document.body);

/** Gate for actions that need an account. Drafts are kept on this phone, so logging in does not lose the work. */
export function useAuthed() { const me = useMe(); return { loggedIn: !!me.data, admin: me.data?.role === 'admin', loading: me.isLoading, me: me.data }; }
