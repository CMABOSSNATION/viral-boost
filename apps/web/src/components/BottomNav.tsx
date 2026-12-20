import type { ComponentType, SVGProps } from 'react';
import { NavLink } from 'react-router-dom';

type Ico = ComponentType<SVGProps<SVGSVGElement>>;
export interface Tab { to?: string; label: string; Icon: Ico; onClick?: () => void; badge?: number; end?: boolean }

const base = 'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium';
const on = 'text-brand-700 dark:text-brand-400';
const off = 'text-slate-500 dark:text-slate-400';

/** The phone navigation: five tabs fixed to the bottom of the screen. Hidden from tablet width up, where each layout shows its own side or top menu. */
export function BottomNav({ tabs, label }: { tabs: Tab[]; label: string }) {
  return (
    <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-white/10 dark:bg-ink">
      <div className="mx-auto flex h-14 max-w-xl">
        {tabs.map(({ to, label: l, Icon, onClick, badge, end }) => {
          const inner = (active: boolean) => (<>
            <span className="relative"><Icon width="1.45em" height="1.45em" strokeWidth={active ? 2.2 : 1.8} />
              {!!badge && <span className="absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white">{badge > 9 ? '9+' : badge}</span>}</span>
            {l}
          </>);
          return to
            ? <NavLink key={l} to={to} end={end} aria-label={badge ? `${l}, ${badge} unread` : l} className={({ isActive }) => `${base} ${isActive ? on : off}`}>{({ isActive }) => inner(isActive)}</NavLink>
            : <button key={l} type="button" onClick={onClick} className={`${base} ${off}`}>{inner(false)}</button>;
        })}
      </div>
    </nav>
  );
}
