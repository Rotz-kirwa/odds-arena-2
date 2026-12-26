import { useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, Link, useLocation } from "react-router-dom";
import { Search, ChevronDown, Bell, Menu, X, UserCircle2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Logo } from "./Logo";
import { FootballIcon } from "./SportIcons";

const LINKS = [
  ["Home", "/"], ["Predictions", "/predictions"], ["Jackpots", "/jackpots"], ["Results", "/results"],
  ["Pricing", "/pricing"], ["About Us", "/about"], ["Blog", "/blog"],
];
const MEMBER_ROUTES = ["/predictions", "/jackpots", "/results"];

const Coins = () => (
  <span data-testid="nav-coins-balance" className="flex items-center gap-1.5 sm:gap-2 panel px-2 sm:px-3 py-1.5 sm:py-2 text-sm">
    <span className="text-green"><FootballIcon size={18} /></span>
    <span className="text-green font-semibold">294</span><span className="text-zinc-300 hidden sm:inline">Coins</span>
  </span>
);

const BellBtn = () => (
  <button data-testid="nav-notifications-btn" className="relative p-2 text-zinc-200 hover:text-white transition-colors" aria-label="Notifications">
    <Bell size={22} />
    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[var(--green)] text-[10px] text-black font-bold flex items-center justify-center">2</span>
  </button>
);

const PredictionsMenu = ({ active }) => (
  <div className="relative group">
    <NavLink to="/predictions" data-testid="nav-link-predictions" className={`flex items-center gap-1 py-6 ${active ? "text-green" : "text-zinc-200 hover:text-white"}`}>
      Predictions <ChevronDown size={15} className="transition-transform group-hover:rotate-180" />
    </NavLink>
    {active && <motion.span layoutId="nav-underline" className="absolute left-0 right-0 bottom-3 h-[2px] bg-[var(--green)]" />}
    <div className="absolute left-0 top-full pt-1 opacity-0 pointer-events-none translate-y-2 group-hover:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 transition-[opacity,transform] duration-300">
      <div className="panel p-2 w-56 shadow-2xl">
        {[["Football", "football"], ["Basketball", "basketball"], ["Jackpots", "jackpots"]].map(([l, s]) => (
          <Link key={s} to={`/predictions?sport=${s}`} data-testid={`nav-dropdown-${s}`} className="block px-3 py-2.5 rounded-lg text-sm text-zinc-200 hover:bg-white/5 hover:text-green transition-colors">{l} Predictions</Link>
        ))}
      </div>
    </div>
  </div>
);

export const Navbar = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const member = MEMBER_ROUTES.includes(pathname);
  const isActive = (to) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  return (
    <header className="sticky top-0 z-50 bg-[#050807]/85 backdrop-blur-md md:backdrop-blur-xl border-b border-white/[0.06]">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 h-[76px] lg:h-[84px] flex items-center justify-between gap-6">
        <Logo />
        <nav className="hidden xl:flex items-center gap-9 text-[15px]">
          {LINKS.map(([label, to]) =>
            label === "Predictions" ? <PredictionsMenu key={to} active={isActive(to)} /> : (
              <NavLink key={to} to={to} data-testid={`nav-link-${label.toLowerCase().replace(" ", "-")}`} className={`relative py-6 transition-colors ${isActive(to) ? "text-green" : "text-zinc-200 hover:text-white"}`}>
                {label}
                {isActive(to) && <motion.span layoutId="nav-underline" className="absolute left-0 right-0 bottom-3 h-[2px] bg-[var(--green)]" />}
              </NavLink>
            ))}
        </nav>
        <div className="flex items-center gap-0.5 sm:gap-4">
          <button data-testid="nav-search-btn" className="hidden md:block p-2 text-zinc-200 hover:text-green transition-colors" aria-label="Search"><Search size={22} /></button>
          {member ? (
            <>
              <Coins /><BellBtn />
              <Link to="/login" data-testid="nav-profile-btn" className="hidden md:block text-zinc-200 hover:text-white"><UserCircle2 size={34} strokeWidth={1.4} /></Link>
            </>
          ) : (
            <>
              <Link to="/login" data-testid="nav-login-btn" className="hidden md:inline-flex btn-ghost rounded-lg px-6 py-2.5 text-[15px]">Login</Link>
              <Link to="/join" data-testid="nav-join-btn" className="hidden sm:inline-flex btn-green rounded-lg px-7 py-2.5 text-[15px]">Join Now</Link>
            </>
          )}
          <button data-testid="nav-mobile-menu-btn" onClick={() => setOpen(true)} className="xl:hidden p-1.5 text-white" aria-label="Open menu"><Menu size={26} /></button>
        </div>
      </div>
      {createPortal(<AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] bg-[#050807] overflow-y-auto xl:hidden text-white" data-testid="mobile-menu">
            <div className="flex items-center justify-between px-4 sm:px-6 h-[76px]">
              <Logo compact />
              <button data-testid="mobile-menu-close-btn" onClick={() => setOpen(false)} className="p-2" aria-label="Close menu"><X size={28} /></button>
            </div>
            <nav className="px-6 pt-6 flex flex-col">
              {LINKS.map(([label, to], i) => (
                <motion.div key={to} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
                  <Link to={to} onClick={() => setOpen(false)} data-testid={`mobile-link-${label.toLowerCase().replace(" ", "-")}`} className={`block py-3.5 font-display text-3xl font-bold border-b border-white/5 ${isActive(to) ? "text-green" : "text-white"}`}>{label}</Link>
                </motion.div>
              ))}
              <div className="flex gap-3 mt-8">
                <Link to="/login" onClick={() => setOpen(false)} data-testid="mobile-login-btn" className="flex-1 text-center btn-ghost rounded-lg py-3">Login</Link>
                <Link to="/join" onClick={() => setOpen(false)} data-testid="mobile-join-btn" className="flex-1 text-center btn-green rounded-lg py-3">Join Now</Link>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
    </header>
  );
};
