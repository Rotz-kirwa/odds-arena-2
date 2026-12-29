import { useEffect } from "react";
import { Outlet, useLocation, NavLink, Link } from "react-router-dom";
import Lenis from "lenis";
import { Home, FileText, Trophy, BarChart3, User, ShieldCheck, Zap, Lock, Headphones, CircleDollarSign, Users, ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { Navbar } from "./Navbar";
import { Logo } from "./Logo";
import { Reveal } from "./Bits";
import { useApi } from "../lib/api";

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
  const def = [[ShieldCheck, "90% Accuracy", "Proven track record"], [Zap, "Instant Delivery", "Predictions delivered daily"], [Lock, "Secure Payment", "100% safe & secure"], [Headphones, "24/7 Support", "We're here to help"], [CircleDollarSign, "Money Back", "7-day guarantee"]];
  return (
    <Reveal className="panel flex md:grid md:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-y-6 p-3 md:px-6 md:py-6 overflow-x-auto no-scrollbar snap-x snap-mandatory" data-testid="trust-bar">
      {(items || def).map(([Icon, t, s], i) => (
        <div key={t} className={`flex items-center gap-3 md:gap-4 lg:justify-center shrink-0 snap-start min-w-[200px] md:min-w-0 rounded-xl md:rounded-none bg-white/[0.03] md:bg-transparent px-4 py-3 md:p-0 ${i > 0 ? "lg:border-l border-white/10" : ""}`}>
          <Icon size={30} strokeWidth={1.5} className="text-green shrink-0 md:w-[34px] md:h-[34px]" />
          <div><div className="font-semibold text-[15px] sm:text-[17px] whitespace-nowrap">{t}</div><div className="text-[13px] text-zinc-400 whitespace-nowrap">{s}</div></div>
        </div>
      ))}
    </Reveal>
  );
};

export const CtaBanner = () => (
  <Reveal className="panel relative overflow-hidden flex flex-col md:flex-row md:items-center gap-5 justify-between px-6 sm:px-10 py-6" data-testid="cta-banner">
    <div className="absolute -left-20 top-1/2 -translate-y-1/2 w-72 h-72 rounded-full bg-[var(--green)]/10 blur-3xl" />
    <div className="relative flex items-center gap-5">
      <span className="hidden sm:flex w-16 h-16 rounded-full bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 items-center justify-center shrink-0"><Users className="text-green" size={28} /></span>
      <div>
        <div className="font-display text-lg sm:text-2xl font-bold">Join thousands of smart bettors winning big with Odds Arena!</div>
        <div className="text-zinc-400 text-sm sm:text-base mt-1">Don't just bet. Bet smart. Bet with Odds Arena.</div>
      </div>
    </div>
    <Link to="/sign-up" data-testid="cta-banner-join-btn" className="relative btn-green rounded-lg px-8 py-3.5 text-base sm:text-lg inline-flex items-center justify-center gap-3 shrink-0">Join Now & Start Winning <ArrowRight size={20} /></Link>
  </Reveal>
);

const Footer = () => (
  <footer className="border-t border-white/[0.06] mt-12 md:mt-20 pb-24 md:pb-0">
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-10 md:py-14 grid grid-cols-3 md:grid-cols-5 gap-x-4 gap-y-8 md:gap-10">
      <div className="col-span-3 md:col-span-2">
        <Logo />
        <p className="text-zinc-400 text-sm mt-5 max-w-sm leading-relaxed">AI-powered predictions for football, basketball and jackpots. Play responsibly — predictions are not guarantees. 18+ only.</p>
      </div>
      {[["Predictions", [["Football", "/predictions?sport=football"], ["Basketball", "/predictions?sport=basketball"], ["Jackpots", "/jackpots"]]], ["Company", [["About Us", "/about"], ["Blog", "/blog"], ["Pricing", "/pricing"]]], ["Account", [["Login", "/sign-in"], ["Join Now", "/sign-up"], ["My account", "/account"]]]].map(([h, ls]) => (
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
  return (
    <div className="min-h-screen bg-[#050807] text-white overflow-x-clip">
      <Navbar />
      <AnnouncementBar />
      <main><Outlet /></main>
      <Footer />
      <BottomNav />
    </div>
  );
}
