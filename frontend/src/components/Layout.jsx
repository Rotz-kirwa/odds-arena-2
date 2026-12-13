import { useEffect } from "react";
import { Outlet, useLocation, NavLink, Link } from "react-router-dom";
import Lenis from "lenis";
import { Home, FileText, Trophy, BarChart3, User, ShieldCheck, Zap, Lock, Headphones, CircleDollarSign, Users, ArrowRight } from "lucide-react";
import { Navbar } from "./Navbar";
import { Logo } from "./Logo";
import { Reveal } from "./Bits";

let lenis;
const useSmooth = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    lenis = new Lenis({ duration: 1.15, smoothWheel: true });
    let id;
    const raf = (t) => { lenis.raf(t); id = requestAnimationFrame(raf); };
    id = requestAnimationFrame(raf);
    return () => { cancelAnimationFrame(id); lenis.destroy(); };
  }, []);
  useEffect(() => { if (lenis) lenis.scrollTo(0, { immediate: true }); else window.scrollTo(0, 0); }, [pathname]);
};

const BottomNav = () => {
  const items = [["Home", "/", Home], ["Predictions", "/predictions", FileText], ["Jackpots", "/jackpots", Trophy], ["Results", "/results", BarChart3], ["Profile", "/login", User]];
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#070b09]/95 backdrop-blur-xl border-t border-white/[0.07] grid grid-cols-5 pb-[env(safe-area-inset-bottom)]" data-testid="mobile-bottom-nav">
      {items.map(([l, to, Icon]) => (
        <NavLink key={l} to={to} end={to === "/"} data-testid={`bottom-nav-${l.toLowerCase()}`} className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[12px] transition-colors ${isActive ? "text-green" : "text-zinc-400"}`}>
          <Icon size={22} /> {l}
        </NavLink>
      ))}
    </nav>
  );
};

export const TrustBar = ({ items }) => {
  const def = [[ShieldCheck, "90% Accuracy", "Proven track record"], [Zap, "Instant Delivery", "Predictions delivered daily"], [Lock, "Secure Payment", "100% safe & secure"], [Headphones, "24/7 Support", "We're here to help"], [CircleDollarSign, "Money Back", "7-day guarantee"]];
  return (
    <Reveal className="panel grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-y-6 px-6 py-6" data-testid="trust-bar">
      {(items || def).map(([Icon, t, s], i) => (
        <div key={t} className={`flex items-center gap-4 lg:justify-center ${i > 0 ? "lg:border-l border-white/10" : ""}`}>
          <Icon size={34} strokeWidth={1.5} className="text-green shrink-0" />
          <div><div className="font-semibold text-[15px] sm:text-[17px]">{t}</div><div className="text-[13px] text-zinc-400">{s}</div></div>
        </div>
      ))}
    </Reveal>
  );
};

export const CtaBanner = () => (
  <Reveal className="panel relative overflow-hidden flex flex-col md:flex-row md:items-center gap-5 justify-between px-6 sm:px-10 py-6" data-testid="cta-banner">
    <div className="absolute -left-20 top-1/2 -translate-y-1/2 w-72 h-72 rounded-full bg-[var(--green)]/10 blur-3xl" />
    <div className="relative flex items-center gap-5">
      <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 flex items-center justify-center shrink-0"><Users className="text-green" size={28} /></span>
      <div>
        <div className="font-display text-lg sm:text-2xl font-bold">Join thousands of smart bettors winning big with Odds Arena!</div>
        <div className="text-zinc-400 text-sm sm:text-base mt-1">Don't just bet. Bet smart. Bet with Odds Arena.</div>
      </div>
    </div>
    <Link to="/join" data-testid="cta-banner-join-btn" className="relative btn-green rounded-lg px-8 py-3.5 text-base sm:text-lg inline-flex items-center justify-center gap-3 shrink-0">Join Now & Start Winning <ArrowRight size={20} /></Link>
  </Reveal>
);

const Footer = () => (
  <footer className="border-t border-white/[0.06] mt-20 pb-24 md:pb-0">
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-14 grid grid-cols-2 md:grid-cols-5 gap-10">
      <div className="col-span-2">
        <Logo />
        <p className="text-zinc-400 text-sm mt-5 max-w-sm leading-relaxed">AI-powered predictions for football, basketball and jackpots. Play responsibly — predictions are not guarantees. 18+ only.</p>
      </div>
      {[["Predictions", [["Football", "/predictions?sport=football"], ["Basketball", "/predictions?sport=basketball"], ["Jackpots", "/jackpots"]]], ["Company", [["About Us", "/about"], ["Blog", "/blog"], ["Pricing", "/pricing"]]], ["Account", [["Login", "/login"], ["Join Now", "/join"], ["Results", "/results"]]]].map(([h, ls]) => (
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

export default function Layout() {
  useSmooth();
  return (
    <div className="min-h-screen bg-[#050807] text-white overflow-x-clip">
      <Navbar />
      <main><Outlet /></main>
      <Footer />
      <BottomNav />
    </div>
  );
}
