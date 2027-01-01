import { Home, FileText, Trophy, BarChart3, User } from "lucide-react";
import { NavLink } from "react-router-dom";

export default function BottomNav({ Indicator = "span" }) {
  const items = [["Home", "/", Home], ["Predictions", "/predictions", FileText], ["Jackpots", "/jackpots", Trophy], ["Results", "/results", BarChart3], ["Profile", "/account", User]];
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#070b09]/90 backdrop-blur-xl border-t border-white/[0.07] grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]" data-testid="mobile-bottom-nav">
      {items.map(([l, to, Icon]) => (
        <NavLink key={l} to={to} end={to === "/"} data-testid={`bottom-nav-${l.toLowerCase()}`} className={({ isActive }) => `relative flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-medium transition-colors active:scale-90 ${isActive ? "text-green" : "text-zinc-400"}`}>
          {({ isActive }) => (
            <>
              {isActive && <Indicator {...(Indicator === "span" ? {} : { layoutId: "bottom-pill" })} className="absolute top-0 h-[3px] w-8 rounded-full bg-[var(--green)] shadow-[0_0_12px_var(--green)]" />}
              <span className={`flex items-center justify-center w-11 h-7 rounded-full transition-colors ${isActive ? "bg-[var(--green)]/12" : ""}`}><Icon size={21} strokeWidth={isActive ? 2.4 : 1.8} /></span>
              {l}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
