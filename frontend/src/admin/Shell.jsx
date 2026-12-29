import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { LayoutDashboard, ListChecks, Trophy, Users, Wallet, Package, Megaphone, Settings, Menu, X, LogOut, ExternalLink, Plus } from "lucide-react";
import { useStaff } from "./lib/session";

export const NAV = [
  ["", "Overview", LayoutDashboard, "editor"], ["predictions", "Predictions", ListChecks, "editor"], ["jackpots", "Jackpots", Trophy, "editor"],
  ["content", "Content", Megaphone, "editor"], ["users", "Users", Users, "admin"], ["payments", "Payments", Wallet, "admin"],
  ["packages", "Packages", Package, "admin"], ["system", "System", Settings, "admin"],
];
const SITE_URL = process.env.REACT_APP_ADMIN_SITE_URL || "/";

export const AdminLogo = ({ small }) => (
  <div className="flex items-center gap-2.5" data-testid="admin-logo">
    <svg width={small ? 30 : 34} height={small ? 30 : 34} viewBox="0 0 40 40" aria-hidden><circle cx="20" cy="20" r="17" fill="none" stroke="#2edb4b" strokeWidth="3.5" /><path d="M12 20.5l5.5 5.5L29 14" fill="none" stroke="#2edb4b" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    <div className="leading-none">
      <div className="font-display font-black text-[17px] tracking-tight">Odds <span className="text-[var(--a-green)]">Arena</span></div>
      <div className="text-[9px] font-semibold tracking-[0.32em] text-zinc-400 mt-1">CONTROL ROOM</div>
    </div>
  </div>
);

const NavList = ({ items, onNavigate }) => (
  <nav className="space-y-1 pl-3" data-testid="admin-nav">
    {items.map(([to, label, Icon]) => (
      <NavLink key={to} end to={`/admin/${to}`} onClick={onNavigate} className={({ isActive }) => `a-nav-link ${isActive ? "active" : ""}`} data-testid={`admin-nav-${to || "overview"}`}>
        <Icon size={18} />{label}
      </NavLink>
    ))}
  </nav>
);

const UserBox = () => {
  const { me, signOut } = useStaff();
  return (
    <div className="a-panel p-3 flex items-center gap-3" data-testid="admin-user-box">
      <div className="w-9 h-9 rounded-full grid place-items-center bg-[rgba(46,219,75,0.15)] text-[var(--a-green)] font-bold uppercase">{(me?.name || me?.email || me?.phone || "A").replace("+", "")[0]}</div>
      <div className="min-w-0 flex-1"><div className="text-sm font-semibold truncate">{me?.name || me?.email || me?.phone}</div><div className="text-[11px] uppercase tracking-wider text-[var(--a-gold)]">{me?.role}</div></div>
      <button onClick={signOut} className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/5 text-zinc-300" aria-label="Sign out" data-testid="admin-sign-out"><LogOut size={16} /></button>
    </div>
  );
};

export const Shell = ({ items, children }) => {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const current = items.find(([to]) => (to ? pathname.startsWith(`/admin/${to}`) : pathname.replace(/\/$/, "") === "/admin"));
  const dock = items.filter(([to]) => ["", "predictions", "jackpots", "payments"].includes(to)).slice(0, 4);
  return (
    <div className="oa-admin flex" data-testid="admin-app">
      <aside className="hidden lg:flex w-64 shrink-0 h-screen sticky top-0 flex-col justify-between border-r border-white/10 bg-[var(--a-side)] px-3 py-5">
        <div><div className="px-3 mb-8"><AdminLogo /></div><NavList items={items} /></div>
        <div className="space-y-3">
          <a href={SITE_URL} target="_blank" rel="noreferrer" className="a-nav-link ml-3" data-testid="admin-view-site"><ExternalLink size={16} />View live site</a>
          <UserBox />
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <header className="sticky top-0 z-40 h-16 a-glass border-b border-white/10 flex items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button className="lg:hidden w-10 h-10 grid place-items-center rounded-lg border border-white/10" onClick={() => setOpen(true)} aria-label="Menu" data-testid="admin-menu-btn"><Menu size={19} /></button>
            <div className="lg:hidden"><AdminLogo small /></div>
            <div className="hidden lg:flex items-center gap-2 text-sm text-zinc-400"><span>Admin</span><span>/</span><span className="text-white font-semibold" data-testid="admin-breadcrumb">{current?.[1] || "Overview"}</span></div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-2 text-xs text-zinc-300 a-panel px-3 py-1.5 !rounded-full"><span className="w-2 h-2 rounded-full bg-[var(--a-green)] a-pulse" />Live</span>
            <NavLink to="/admin/predictions?new=1" className="a-btn a-btn-green a-btn-sm sm:!px-4 sm:!py-2" data-testid="admin-quick-create"><Plus size={16} /><span className="hidden sm:inline">New prediction</span></NavLink>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 pb-28 lg:pb-10 a-grid-bg">{children}</main>
      </div>

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 a-glass border-t border-white/10 grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]" data-testid="admin-dock">
        {dock.map(([to, label, Icon]) => (
          <NavLink key={to} end to={`/admin/${to}`} className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[11px] ${isActive ? "text-[var(--a-green)]" : "text-zinc-300"}`} data-testid={`admin-dock-${to || "overview"}`}><Icon size={19} />{label}</NavLink>
        ))}
        <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-1 py-2.5 text-[11px] text-zinc-300" data-testid="admin-dock-more"><Menu size={19} />More</button>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button className="absolute inset-0 bg-black/75" onClick={() => setOpen(false)} aria-label="Close menu" />
            <motion.aside initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", damping: 30, stiffness: 320 }}
              className="relative w-[84%] max-w-xs h-full bg-[var(--a-side)] border-r border-white/10 px-3 py-5 flex flex-col justify-between" data-testid="admin-drawer">
              <div>
                <div className="flex items-center justify-between px-3 mb-8"><AdminLogo small /><button onClick={() => setOpen(false)} className="w-9 h-9 grid place-items-center rounded-lg hover:bg-white/5" aria-label="Close" data-testid="admin-drawer-close"><X size={18} /></button></div>
                <NavList items={items} onNavigate={() => setOpen(false)} />
              </div>
              <div className="space-y-3"><a href={SITE_URL} target="_blank" rel="noreferrer" className="a-nav-link ml-3"><ExternalLink size={16} />View live site</a><UserBox /></div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
