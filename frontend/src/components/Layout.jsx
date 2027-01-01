import { useEffect, useState } from "react";
import { Outlet, useLocation, NavLink, Link } from "react-router-dom";
import Lenis from "lenis";
import { Home, FileText, Trophy, BarChart3, User, ShieldCheck, Zap, Lock, Headphones, CircleDollarSign, Users, ArrowRight, Pause, Play } from "lucide-react";
import { motion } from "framer-motion";
import { Navbar } from "./Navbar";
import { Checkout } from "./Checkout";
import { Logo } from "./Logo";
import { InstallNotice } from "./InstallApp";
import { Reveal } from "./Bits";
import { useApi } from "../lib/api";
import { useMe } from "../lib/me";

let lenis;
const useSmooth = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse), (prefers-reduced-motion: reduce)").matches) return undefined;
    lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    let id;
    const raf = (t) => { lenis.raf(t); id = requestAnimationFrame(raf); };
    id = requestAnimationFrame(raf);
    return () => { cancelAnimationFrame(id); lenis.destroy(); lenis = null; };
  }, []);
  useEffect(() => { if (lenis) lenis.scrollTo(0, { immediate: true }); else window.scrollTo(0, 0); }, [pathname]);
};

const BottomNav = () => {
  const items = [["Home", "/", Home], ["Predictions", "/predictions", FileText], ["Jackpots", "/jackpots", Trophy], ["Results", "/results", BarChart3], ["Profile", "/account", User]];
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#070b09]/90 backdrop-blur-xl border-t border-white/[0.07] grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]" data-testid="mobile-bottom-nav">
      {items.map(([l, to, Icon]) => (
        <NavLink key={l} to={to} end={to === "/"} data-testid={`bottom-nav-${l.toLowerCase()}`} className={({ isActive }) => `relative flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-medium transition-colors active:scale-90 ${isActive ? "text-green" : "text-zinc-400"}`}>
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="bottom-pill" className="absolute top-0 h-[3px] w-8 rounded-full bg-[var(--green)] shadow-[0_0_12px_var(--green)]" />}
              <span className={`flex items-center justify-center w-11 h-7 rounded-full transition-colors ${isActive ? "bg-[var(--green)]/12" : ""}`}><Icon size={21} strokeWidth={isActive ? 2.4 : 1.8} /></span>
              {l}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
};

export const TrustBar = ({ items }) => {
  const [paused, setPaused] = useState(false);
  const def = [[ShieldCheck, "Track record", "Published results"], [Zap, "Match details", "Kick-off and league"], [Lock, "M-Pesa", "Verified payments"], [Headphones, "Account", "Payment history"], [CircleDollarSign, "Fixed duration", "No automatic renewal"]];
  const entries = (items || def).map(([Icon, title, detail]) => (
    <li key={title} className="flex flex-1 items-center justify-center gap-3 md:gap-4 px-5 md:px-8 border-r border-white/10 whitespace-nowrap">
      <Icon size={28} strokeWidth={1.5} className="text-green shrink-0 md:w-[34px] md:h-[34px]" aria-hidden="true" />
      <div>
        <div className="font-semibold text-[15px] sm:text-[17px]">{title}</div>
        <div className="text-[13px] text-zinc-400">{detail}</div>
      </div>
    </li>
  ));
  return (
    <Reveal className="panel flex items-center py-4 md:py-6 overflow-hidden" data-testid="trust-bar">
      <div className="trust-strip flex flex-1 min-w-0 overflow-hidden motion-reduce:overflow-x-auto" data-paused={paused}>
        <ul className="flex shrink-0 min-w-full w-max">{entries}</ul>
        <ul aria-hidden="true" className="flex shrink-0 min-w-full w-max motion-reduce:hidden">{entries}</ul>
      </div>
      <button type="button" aria-label={paused ? "Resume scrolling" : "Pause scrolling"}
        className="grid place-items-center w-11 h-11 shrink-0 text-zinc-400 hover:text-green focus-visible:outline-offset-[-3px] motion-reduce:hidden"
        onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </Reveal>
  );
};

export const CtaBanner = () => {
  const { signedIn, loaded } = useMe();
  if (!loaded) return null;
  return (
    <Reveal className="panel relative overflow-hidden flex flex-col md:flex-row md:items-center gap-5 justify-between px-6 sm:px-10 py-6" data-testid="cta-banner">
      <div className="absolute -left-20 top-1/2 -translate-y-1/2 w-72 h-72 rounded-full bg-[var(--green)]/10 blur-3xl" />
      <div className="relative flex items-center gap-5">
        <span className="hidden sm:flex w-16 h-16 rounded-full bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 items-center justify-center shrink-0"><Users className="text-green" size={28} /></span>
        <div>
          <div className="font-display text-lg sm:text-2xl font-bold">
            {signedIn ? "How did our picks perform?" : "Follow the matches that matter to you."}
          </div>
          <div className="text-zinc-400 text-sm sm:text-base mt-1">
            {signedIn ? "Compare our predictions with the final scores." : "Compare picks, check results and manage your access."}
          </div>
        </div>
      </div>
      <Link to={signedIn ? "/results" : "/sign-up"} data-testid={signedIn ? "cta-banner-results-btn" : "cta-banner-join-btn"}
        className="relative btn-green rounded-lg px-8 py-3.5 text-base sm:text-lg inline-flex items-center justify-center gap-3 shrink-0">
        {signedIn ? "View results" : "Create account"} <ArrowRight size={20} aria-hidden />
      </Link>
    </Reveal>
  );
};

const Footer = ({ compact }) => {
  const { signedIn, loaded } = useMe();
  const accountLinks = signedIn
    ? [["My account", "/account"], ["Favourites", "/predictions?saved=1"], ["Welcome guide", "/welcome"]]
    : [["Login", "/sign-in"], ["Join Now", "/sign-up"], ["My account", "/account"]];
  const sections = [
    ["Predictions", [["Football", "/predictions?sport=football"], ["Basketball", "/predictions?sport=basketball"], ["Jackpots", "/jackpots"]]],
    ["Company", [["About Us", "/about"], ["News", "/blog"], ["Pricing", "/pricing"]]],
    ["Account", loaded ? accountLinks : []],
  ];
  return (
    <footer className={`border-t border-white/[0.06] pb-24 md:pb-0 ${compact ? "mt-6 md:mt-10" : "mt-12 md:mt-20"}`}>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-10 md:py-14 grid grid-cols-3 md:grid-cols-5 gap-x-4 gap-y-8 md:gap-10">
        <div className="col-span-3 md:col-span-2">
          <Logo />
          <p className="text-zinc-400 text-sm mt-5 max-w-sm leading-relaxed">AI-powered sports predictions for football, basketball and jackpots. Driven by data, advanced algorithms and predictive intelligence. Bet responsibly. 18+ only.</p>
        </div>
        {sections.map(([h, ls]) => (
          <div key={h}>
            <div className="font-display font-bold mb-4">{h}</div>
            {ls.map(([l, to]) => <Link key={l} to={to} className="block text-sm text-zinc-400 hover:text-green py-1.5 transition-colors">{l}</Link>)}
          </div>
        ))}
      </div>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-6 border-t border-white/[0.06] text-xs text-zinc-400 flex flex-col sm:flex-row gap-2 justify-between">
        <span>© 2026 Odds Arena. All rights reserved.</span><span>Gamble responsibly · 18+</span>
      </div>
    </footer>
  );
};

const AnnouncementBar = () => {
  const { data } = useApi("/announcements", []);
  const a = Array.isArray(data) ? data[0] : null;
  if (!a) return null;
  return (
    <div data-testid="announcement-bar" className={`text-center text-sm px-4 py-2.5 ${a.level === "warning" ? "bg-red-500/15 text-red-200" : a.level === "promo" ? "bg-[var(--gold)]/15 text-gold" : "bg-[var(--green)]/10 text-green"}`}>
      <span className="font-semibold">{a.title}</span>{a.body && <span className="text-zinc-200"> — {a.body}</span>}
    </div>
  );
};

export default function Layout() {
  useSmooth();
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const checkout = params.get("checkout");
  const payment = ["/account", "/pricing"].includes(pathname) && params.get("check");
  return (
    <div className="min-h-screen bg-[#050807] text-white overflow-x-clip">
      <Navbar />
      <AnnouncementBar />
      <main><Outlet /></main>
      <Footer compact={pathname === "/blog"} />
      <BottomNav />
      <InstallNotice />
      {(checkout || payment) && <Checkout choice={checkout} payment={payment} />}
    </div>
  );
}
