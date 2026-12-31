import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

import { PAGE_LIST, useAuth } from '../auth';

const ICONS: Record<string, string> = {
  dashboard: '▦', orders: '✚', sizes: '◫', planning: '▤', scan: '⌁', jobs: '☰', reports: '▥', users: '☺',
};

const TITLES: Record<string, string> = {
  ...Object.fromEntries(PAGE_LIST.map(([to, , label]) => [to, label])),
  '/orders': 'Customer Orders',
};

function Clock() {
  const fmt = () =>
    new Date().toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const [t, setT] = useState(fmt);
  useEffect(() => {
    const id = setInterval(() => setT(fmt()), 30000);
    return () => clearInterval(id);
  }, []);
  return <div className="text-[13px] text-ft-muted">{t}</div>;
}

const DESKTOP = '(min-width: 861px)';

export default function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false); // mobile drawer
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar') === 'collapsed'); // desktop icon rail
  const { pathname } = useLocation();
  const { user, can, logout } = useAuth();
  const NAV = PAGE_LIST.filter(([, key]) => can(key));

  const toggle = () => {
    if (window.matchMedia(DESKTOP).matches) {
      setCollapsed((c) => {
        localStorage.setItem('sidebar', c ? 'open' : 'collapsed');
        return !c;
      });
    } else {
      setOpen((o) => !o);
    }
  };

  // labels are hidden only on desktop when collapsed (the mobile drawer is always full width)
  const hideLabel = collapsed ? 'min-[861px]:hidden' : '';

  return (
    <div className="flex min-h-full">
      <aside
        className={`fixed top-0 z-30 flex h-screen w-[230px] shrink-0 flex-col overflow-hidden bg-ft-navy text-white transition-all duration-200 min-[861px]:sticky min-[861px]:left-0 ${
          collapsed ? 'min-[861px]:w-[68px]' : ''
        } ${open ? 'left-0' : '-left-[240px]'}`}
      >
        <div className={`whitespace-nowrap border-b border-white/15 px-[18px] py-5 text-base font-bold ${hideLabel}`}>
          Barcode Tracking
          <small className="mt-[3px] block text-xs font-normal opacity-80">Upper Production</small>
        </div>
        {collapsed && <div className="hidden border-b border-white/15 py-5 text-center text-base font-bold min-[861px]:block">BT</div>}
        <nav className="flex-1 py-2.5">
          {NAV.map(([to, key, label]) => (
            <NavLink
              key={to}
              to={to}
              title={collapsed ? label : undefined}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex w-full cursor-pointer items-center gap-2.5 whitespace-nowrap py-3 text-left text-sm text-white no-underline hover:bg-white/10 ${
                  collapsed ? 'min-[861px]:justify-center min-[861px]:px-0' : ''
                } ${isActive ? 'border-l-4 border-ft-sky bg-white/15 pl-[14px] pr-[18px] min-[861px]:pl-0 min-[861px]:pr-0' : 'px-[18px] opacity-85'}`
              }
            >
              <span className="w-5 shrink-0 text-center">{ICONS[key]}</span>
              <span className={hideLabel}>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className={`whitespace-nowrap border-t border-white/15 px-[18px] py-3.5 text-[13px] ${hideLabel}`}>
          {user.name}
          <small className="block opacity-80">{user.role}</small>
          <button type="button" className="mt-1.5 cursor-pointer border-0 bg-transparent p-0 text-xs text-white underline opacity-85" onClick={logout}>Sign out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-[25] bg-black/35 min-[861px]:hidden" onClick={() => setOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[5] flex items-center gap-3.5 border-b border-ft-line bg-white px-6 py-3.5 max-[860px]:px-3.5">
          <button
            aria-label="Toggle menu"
            aria-expanded={open || !collapsed}
            className="cursor-pointer rounded-lg border border-ft-line bg-transparent px-2.5 py-1.5 text-base hover:bg-ft-bg"
            onClick={toggle}
          >
            ☰
          </button>
          <h1 className="m-0 flex-1 text-lg font-semibold">{TITLES[pathname] || 'Dashboard'}</h1>
          <Clock />
        </header>
        <main className="w-full max-w-[1320px] px-6 py-5 max-[860px]:p-3.5">{children}</main>
      </div>
    </div>
  );
}
