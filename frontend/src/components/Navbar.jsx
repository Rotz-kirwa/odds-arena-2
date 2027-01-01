import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { NavLink, Link, useLocation, useMatch } from "react-router-dom";
import { Search, ChevronDown, Bell, Menu, X, Crown } from "lucide-react";
import { motion } from "framer-motion";
import { Logo } from "./Logo";
import { ConnectionStatus } from "./InstallApp";
import SignOut from "./auth/SignOut";
import { useMe } from "../lib/me";
import { useApi } from "../lib/api";
import { checkoutPath } from "../lib/checkout";
import { prefetchPredictions } from "../lib/routes";
import { LINKS } from "../lib/navigation";

function PremiumChip({ me }) {
  const location = useLocation();
  const match = useMatch("/match/:id");
  const premium = !!me?.sports?.length;
  const { data } = useApi(match && !premium ? "/predictions/" + match.params.id : null, null);
  let choice = data?.sport || "plans";
  if (location.pathname === "/jackpots") choice = "jackpots";
  if (location.pathname === "/predictions") choice = new URLSearchParams(location.search).get("sport") === "basketball" ? "basketball" : "football";
  return (
    <Link to={premium ? "/account" : checkoutPath(location, choice)} state={premium ? null : location.state} data-testid="nav-premium-chip" className="flex items-center gap-1.5 panel px-2.5 sm:px-3 py-1.5 sm:py-2 text-sm">
      <Crown size={16} className={premium ? "text-gold" : "text-zinc-400"} />
      <span className={premium ? "text-gold font-semibold" : "text-zinc-300"}>{premium ? "Premium" : "Go Premium"}</span>
    </Link>
  );
}

const BellBtn = ({ count }) => (
  <Link to="/account" data-testid="nav-notifications-btn" className="relative p-2 text-zinc-200 hover:text-white transition-colors" aria-label="Notifications">
    <Bell size={22} />
    {count > 0 && <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[var(--green)] text-[10px] text-black font-bold flex items-center justify-center">{count}</span>}
  </Link>
);

const PredictionsMenu = ({ active }) => (
  <div className="relative group">
    <NavLink to="/predictions" onPointerEnter={prefetchPredictions} onFocus={prefetchPredictions} data-testid="nav-link-predictions" className={`flex items-center gap-1 py-6 ${active ? "text-green" : "text-zinc-200 hover:text-white"}`}>
      Predictions <ChevronDown size={15} className="transition-transform group-hover:rotate-180" />
    </NavLink>
    {active && <motion.span layoutId="nav-underline" className="absolute left-0 right-0 bottom-3 h-[2px] bg-[var(--green)]" />}
    <div className="absolute left-0 top-full pt-1 opacity-0 pointer-events-none translate-y-2 group-focus-within:opacity-100 group-focus-within:pointer-events-auto group-hover:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 transition-[opacity,transform] duration-300">
      <div className="panel p-2 w-56 shadow-2xl">
        {[["Football", "football"], ["Basketball", "basketball"], ["Jackpots", "jackpots"]].map(([l, s]) => (
          <Link key={s} to={s === "jackpots" ? "/jackpots" : `/predictions?sport=${s}`} data-testid={`nav-dropdown-${s}`} className="block px-3 py-2.5 rounded-lg text-sm text-zinc-200 hover:bg-white/5 hover:text-green transition-colors">{l} Predictions</Link>
        ))}
      </div>
    </div>
  </div>
);

export const Navbar = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const { me, signedIn, loaded } = useMe();
  useEffect(() => { setOpen(false); }, [signedIn]);
  const isActive = (to) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  return (
    <header className="sticky top-0 z-50 bg-[#050807]/85 backdrop-blur-md md:backdrop-blur-xl border-b border-white/[0.06]">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 h-[76px] lg:h-[84px] flex items-center justify-between gap-2 lg:gap-4">
        <Logo />
        <nav className="hidden xl:flex items-center gap-6 2xl:gap-9 text-[15px]">
          {LINKS.map(([label, to]) =>
            label === "Predictions" ? <PredictionsMenu key={to} active={isActive(to)} /> : (
              <NavLink key={to} to={to} data-testid={`nav-link-${label.toLowerCase().replace(" ", "-")}`} className={`relative py-6 transition-colors ${isActive(to) ? "text-green" : "text-zinc-200 hover:text-white"}`}>
                {label}
                {isActive(to) && <motion.span layoutId="nav-underline" className="absolute left-0 right-0 bottom-3 h-[2px] bg-[var(--green)]" />}
              </NavLink>
            ))}
        </nav>
        <div className="flex items-center gap-0.5 sm:gap-2 2xl:gap-4">
          <Link data-testid="nav-search-btn" to="/predictions?search=1" onClick={() => document.getElementById("fixture-search")?.focus()} className="p-2 hover:text-green" aria-label="Search matches"><Search size={21} /></Link>
          {loaded && (signedIn ? <>
            <span className="hidden sm:block"><PremiumChip me={me} /></span><BellBtn count={me?.unread || 0} />
            <span className="hidden md:block" data-testid="nav-user-button">
              <SignOut className="btn-ghost px-3 py-2.5 text-sm" testId="nav-sign-out" />
            </span>
          </> : <>
            <Link to="/sign-in" data-testid="nav-login-btn" className="hidden md:inline-flex btn-ghost rounded-lg px-6 py-2.5 text-[15px]">Login</Link>
            <Link to="/sign-up" data-testid="nav-join-btn" className="hidden sm:inline-flex btn-green rounded-lg px-7 py-2.5 text-[15px]">Join Now</Link>
          </>)}
          <button data-testid="nav-mobile-menu-btn" onClick={() => setOpen(true)} className="xl:hidden p-1.5 text-white" aria-label="Open menu"><Menu size={26} /></button>
        </div>
      </div>
      <ConnectionStatus />
      <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal>
          <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-[60] bg-[#050807] overflow-y-auto text-white" data-testid="mobile-menu">
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <div className="flex items-center justify-between px-4 sm:px-6 h-[76px]">
              <Logo compact />
              <button data-testid="mobile-menu-close-btn" onClick={() => setOpen(false)} className="p-2" aria-label="Close menu"><X size={28} /></button>
            </div>
            <nav className="px-6 pt-3 pb-12 flex flex-col">
              <div className="ml-auto w-fit max-w-full text-left">
                {LINKS.map(([label, to], i) => (
                  <Link key={to} to={to} onClick={() => setOpen(false)}
                    onPointerDown={to === "/predictions" ? prefetchPredictions : undefined}
                    data-testid={`mobile-link-${label.toLowerCase().replace(" ", "-")}`}
                    style={{ animationDelay: `${40 * i}ms` }}
                    className={`mobile-nav-link block py-3.5 font-display text-3xl font-bold border-b border-white/5 ${isActive(to) ? "text-green" : "text-white"}`}>{label}</Link>
                ))}
              </div>
              <div className="flex items-center gap-3 mt-8">
                {loaded && (signedIn ? (
                  <>
                    <Link to="/account" onClick={() => setOpen(false)} data-testid="mobile-account-btn" className="flex-1 text-center rounded-lg py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors">My account</Link>
                    <SignOut className="flex-1 btn-green py-3" testId="mobile-sign-out" />
                  </>
                ) : (
                  <>
                    <Link to="/sign-in" onClick={() => setOpen(false)} data-testid="mobile-login-btn" className="flex-1 text-center btn-ghost rounded-lg py-3">Login</Link>
                    <Link to="/sign-up" onClick={() => setOpen(false)} data-testid="mobile-join-btn" className="flex-1 text-center btn-green rounded-lg py-3">Join Now</Link>
                  </>
                ))}
              </div>
            </nav>
          </Dialog.Content>
      </Dialog.Portal></Dialog.Root>
    </header>
  );
};
