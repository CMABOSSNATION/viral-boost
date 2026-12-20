import { Link } from 'react-router-dom';
import { useSeo } from '../../seo/useSeo';
import { Chat, Chevron, Docs, Receipt } from '../../components/Icons';

const TOOLS = [
  { to: '/bulk-sms', Icon: Chat, t: 'Bulk SMS', d: 'Paste your numbers and message, see the price, pay with MTN MoMo or Airtel Money. No account needed.' },
  { to: '/receipts', Icon: Receipt, t: 'Receipts', d: 'Fill in the form without an account. Log in to issue a numbered receipt with a QR code.' },
  { to: '/documents', Icon: Docs, t: 'Invoices, quotations, certificates, stamps', d: 'Try the stamp designer without an account. Log in to issue numbered documents.' },
  { to: '/verify', Icon: Docs, t: 'Check a document', d: 'Enter the code on an invoice, quotation or certificate to see if it is genuine.' },
];

export default function Tools() {
  useSeo('/documents');
  return (
    <div className="wrap max-w-2xl space-y-4 py-6">
      <h1 className="text-2xl font-bold">Business tools</h1>
      <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-ink-800">
        {TOOLS.map(({ to, Icon, t, d }) => (
          <li key={to}><Link to={to} className="flex items-center gap-3 p-4 hover:bg-slate-50 dark:hover:bg-white/5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-600/10 text-brand-700 dark:text-brand-400"><Icon width="1.3em" height="1.3em" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{t}</span><span className="block text-sm text-slate-600 dark:text-slate-300">{d}</span></span>
            <Chevron className="shrink-0 text-slate-400" /></Link></li>))}
      </ul>
    </div>
  );
}
