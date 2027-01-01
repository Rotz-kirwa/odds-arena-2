import { Link } from "react-router-dom";
import { ArrowRight, Target, Shield, Trophy } from "lucide-react";

const TARGETS = [
  [Target, "95%", "Accuracy", "accuracy"],
  [Shield, "2K", "Picks settled / mo", "settled-picks"],
  [Trophy, "15K", "Lifetime wins", "won"],
];

// Shared by the static first paint and the interactive home page.
export default function HeroContent({ Artwork = "div", artStyle, loaded, signedIn, prefetch, children }) {
  return (
    <>
      <Artwork style={artStyle} className="absolute inset-y-0 right-[-35%] sm:right-[-10%] lg:right-0 w-[120%] sm:w-[85%] lg:w-[64%]">
        <img fetchPriority="high" decoding="sync" width={1264} height={848} src="/assets/hero.webp"
          srcSet="/assets/hero-768.webp 768w, /assets/hero.webp 1264w"
          sizes="(max-width: 639px) 120vw, (max-width: 1023px) 85vw, 64vw" alt="Footballer, trophy and basketballer in green arena light" className="w-full h-full object-cover object-center img-fade-l" />
      </Artwork>
      <div className="absolute inset-0 bg-gradient-to-r from-[#050807] via-[#050807]/70 lg:via-[#050807]/20 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#050807] to-transparent" />

      <div className="relative max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-12 sm:pt-16 lg:pt-20 pb-10 sm:pb-14 lg:pb-24 sm:min-h-[600px] lg:min-h-[640px]">
        <h1 className="font-display font-black uppercase tracking-tight leading-[0.95] text-[min(9.6vw,76px)] max-w-[760px]">
          <span className="block pb-1">AI-POWERED</span>
          <span className="block pb-1 text-green">PREDICTIONS.</span>
          <span className="block pb-1">SMARTER PICKS.</span>
        </h1>
        <p className="mt-5 sm:mt-6 text-zinc-200 text-[15px] sm:text-lg max-w-[460px] leading-relaxed">
          Advanced AI. Deep match analysis. Data-driven football, basketball and jackpot predictions.
        </p>
        <section aria-labelledby="hero-targets" className="mt-6 max-w-[500px]">
          <h2 id="hero-targets" className="flex items-center gap-3 text-xs uppercase tracking-[.14em] font-bold text-zinc-200 mb-3">
            Performance targets <span className="h-px bg-white/20 flex-1" />
          </h2>
          <div className="grid grid-cols-[1fr_1.3fr_1fr] gap-1 sm:flex sm:gap-10 rounded-xl bg-black/45 sm:bg-transparent py-2 sm:py-0">
            {TARGETS.map(([Icon, value, label, id]) => (
              <div key={id} data-testid={`hero-stat-${id}`} className="flex flex-col sm:flex-row items-center gap-1 sm:gap-3 text-center sm:text-left">
                <Icon className="text-green shrink-0 w-5 h-5 sm:w-7 sm:h-7" aria-hidden="true" strokeWidth={1.6} />
                <div><div className="font-display text-xl sm:text-2xl font-bold text-green">{value}</div><div className="text-xs sm:text-sm text-zinc-300">{label}</div></div>
              </div>
            ))}
          </div>
        </section>
        <div className="mt-7 sm:mt-9 grid grid-cols-2 sm:flex gap-3 sm:gap-4 max-w-[460px]">
          {loaded ? (
            <Link to={signedIn ? "/results" : "/join"} data-testid={signedIn ? "hero-results-btn" : "hero-join-btn"}
              className="btn-green rounded-lg px-3 sm:px-10 py-3.5 sm:py-4 text-[15px] sm:text-[17px] whitespace-nowrap inline-flex items-center justify-center gap-2 sm:gap-6">
              {signedIn ? "View results" : "Join Now"} <ArrowRight size={20} aria-hidden />
            </Link>
          ) : <span aria-hidden className="rounded-lg bg-white/5 sm:w-44" />}
          <Link to="/predictions" onPointerEnter={prefetch} onFocus={prefetch} onPointerDown={prefetch} data-testid="hero-view-predictions-btn" className="inline-flex items-center justify-center rounded-lg bg-[#ffda29] hover:bg-[#ffe55c] text-[#151205] font-bold px-2 sm:px-9 py-3.5 sm:py-4 text-sm min-[360px]:text-[15px] sm:text-[17px] whitespace-nowrap transition-colors active:scale-[.97]">View Predictions</Link>
        </div>
        {children}
      </div>
    </>
  );
}
