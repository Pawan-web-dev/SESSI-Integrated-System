/** Layout shared by every staff portal: dark sidebar with grouped menu, top bar with the page title, and the signed-in user. */
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import logo from '@/assets/images/essi-logo.png';
import { useGlobalLoader } from '@/features/loader/useGlobalLoader';
import { Icon, ICON } from '@/features/admin/components/ui';

export interface NavItem {
  key: string;
  label: string;
  icon: string;
  /** menu group heading */
  group: string;
  /** line under the page title */
  subtitle: string;
  /** small number shown next to the label (e.g. pending items) */
  badge?: number;
}

interface PortalShellProps {
  /** e.g. "Admin Panel", "Directorate Portal", "Super Admin" */
  portalName: string;
  nav: NavItem[];
  current: string;
  onPick: (key: string) => void;
  user: { name: string; detail?: string };
  onSignOut: () => void;
  /** extra links at the bottom of the menu (e.g. a super admin opening the Admin portal) */
  links?: { label: string; onClick: () => void }[];
  children: ReactNode;
}

export function PortalShell({ portalName, nav, current, onPick, user, onSignOut, links = [], children }: PortalShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  // brief global loader when switching sections, so every click gives feedback even when the data is already cached
  const [switching, setSwitching] = useState(false);
  useGlobalLoader(switching, 'Loading…');
  useEffect(() => {
    if (!switching) return;
    const t = window.setTimeout(() => setSwitching(false), 300);
    return () => window.clearTimeout(t);
  }, [switching]);
  const [today] = useState(() => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }));
  const item = nav.find((n) => n.key === current) ?? nav[0];

  const pick = (key: string) => {
    if (key !== current) setSwitching(true);
    onPick(key);
    setMenuOpen(false);
    window.scrollTo(0, 0);
  };
  const signOut = (e: MouseEvent) => {
    e.preventDefault();
    onSignOut();
  };

  const groups = [...new Set(nav.map((n) => n.group))];
  const sidebar = (
    <nav aria-label={portalName + ' menu'} className="flex flex-col h-full">
      <div className="flex items-center gap-3 px-5 py-5 border-0 border-b border-solid border-white/10">
        <img src={logo} alt="" className="w-10 h-10 bg-white rounded-full p-0.5" />
        <div className="leading-tight">
          <div className="font-bold text-[15px]">SESSI Sindh</div>
          <div className="text-[12px] text-white/70">{portalName}</div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto py-3">
        {groups.map((g) => (
          <div key={g} className="mb-2">
            <div className="px-5 pt-3 pb-1.5 text-[11px] uppercase tracking-[.1em] text-white/50">{g}</div>
            {nav.filter((n) => n.group === g).map((n) => {
              const on = n.key === current;
              return (
                <button
                  key={n.key}
                  type="button"
                  onClick={() => pick(n.key)}
                  aria-current={on ? 'page' : undefined}
                  className={
                    'flex items-center gap-3 w-[calc(100%-16px)] mx-2 min-h-[44px] px-3 rounded-lg border-0 text-left text-[14px] cursor-pointer transition-colors ' +
                    (on ? 'bg-white text-essi-dark font-semibold' : 'bg-transparent text-white/85 hover:bg-white/10')
                  }
                >
                  <Icon d={n.icon} size={18} />
                  <span className="flex-1">{n.label}</span>
                  {n.badge ? (
                    <span className={'min-w-[22px] h-[22px] px-1.5 rounded-full text-[12px] font-bold flex items-center justify-center ' + (on ? 'bg-essi-green text-white' : 'bg-[#f5b301] text-[#3b2a00]')}>{n.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="px-5 py-4 border-0 border-t border-solid border-white/10 text-[13px]">
        <div className="text-white/60 text-[12px]">Signed in as</div>
        <div className="font-semibold truncate">{user.name}</div>
        {user.detail ? <div className="text-white/70 text-[12px] truncate">{user.detail}</div> : null}
        {links.map((l) => (
          <a key={l.label} href="#" onClick={(e) => { e.preventDefault(); l.onClick(); }} className="mt-2 block text-white/85 hover:text-white no-underline">
            {l.label}
          </a>
        ))}
        <a href="#" onClick={signOut} className="mt-2 inline-flex items-center gap-2 text-white/85 hover:text-white no-underline">
          <Icon d={ICON.logout} size={16} /> Log out
        </a>
      </div>
    </nav>
  );

  return (
    <div className="portal min-h-screen bg-[#f3f6f4] text-[#17321f]">
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-[260px] bg-[#0b4d24] text-white z-30">{sidebar}</aside>
      {menuOpen ? (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 w-[270px] max-w-[85vw] bg-[#0b4d24] text-white shadow-xl">{sidebar}</aside>
        </div>
      ) : null}

      <div className="lg:pl-[260px] min-h-screen flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-0 border-b border-solid border-[#e3ece6] px-4 sm:px-6 py-3 flex items-center gap-3">
          <button type="button" className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-solid border-essi-line bg-white text-essi-dark cursor-pointer" onClick={() => setMenuOpen(true)} aria-label="Open menu">
            <Icon d={ICON.menu} size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="!text-[20px] !m-0 truncate">{item.label}</h1>
            <div className="text-[13px] text-ink-muted truncate">{item.subtitle}</div>
          </div>
          <span className="hidden sm:inline text-[13px] text-ink-muted">{today}</span>
        </header>
        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto box-border">{children}</main>
      </div>
    </div>
  );
}
