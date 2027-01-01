import { useRef } from "react";
import { Link } from "react-router-dom";
import { motion, useScroll, useTransform, useMotionValue, useSpring } from "framer-motion";
import Marquee from "react-fast-marquee";
import { ArrowRight, Target, Shield, Trophy, CalendarDays, Brain, LineChart, Lock } from "lucide-react";
import { IMG } from "../data/mock";
import { useApi, dayLabel, leaguePreview, predictionSources, timeOf } from "../lib/api";
import { useMe } from "../lib/me";
import { LeagueBadge, Matchup, Reveal } from "../components/Bits";
import { SportBadge, toneOf } from "../components/SportIcons";
import JackpotProviders from "../components/JackpotProviders";
import { TrustBar, CtaBanner } from "../components/Layout";

const ease = [0.22, 1, 0.36, 1];
const Line = ({ children, i, className = "" }) => (
  <span className="block overflow-hidden pb-1">
    <motion.span className={`block ${className}`} initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ duration: 1, delay: 0.15 + i * 0.13, ease }}>{children}</motion.span>
  </span>
);

const FloatCard = ({ className, delay, children, testid }) => (
  <motion.div data-testid={testid} initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8, delay, ease }} className={`absolute glass rounded-xl ${className}`}>
    <div className="float-y" style={{ animationDelay: `${delay}s` }}>{children}</div>
  </motion.div>
);

const TARGETS = [
  [Target, "95%", "Accuracy", "accuracy"],
  [Shield, "2K", "Picks settled / mo", "settled-picks"],
  [Trophy, "15K", "Lifetime wins", "won"],
];

const Hero = () => {
  const { signedIn, loaded } = useMe();
  const { data: stats } = useApi("/stats", null);
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const mx = useMotionValue(0), my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [5, -5]), { stiffness: 80, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-7, 7]), { stiffness: 80, damping: 18 });
  const desk = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;
  const onMove = (e) => { if (!desk) return; const r = e.currentTarget.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width - 0.5); my.set((e.clientY - r.top) / r.height - 0.5); };

  return (
    <section ref={ref} onMouseMove={onMove} onMouseLeave={() => { mx.set(0); my.set(0); }} className="relative grain overflow-hidden" data-testid="home-hero" style={{ perspective: desk ? 1400 : undefined }}>
      <motion.div style={desk ? { y: imgY, rotateX: rx, rotateY: ry } : undefined} className="absolute inset-y-0 right-[-35%] sm:right-[-10%] lg:right-0 w-[120%] sm:w-[85%] lg:w-[64%]">
        <motion.img initial={{ scale: 1.15, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 1.8, ease }} src={IMG.hero} alt="Footballer, trophy and basketballer in green arena light" className="w-full h-full object-cover object-center img-fade-l opacity-60 sm:opacity-80 lg:opacity-100" />
      </motion.div>
      <div className="absolute inset-0 bg-gradient-to-r from-[#050807] via-[#050807]/70 lg:via-[#050807]/20 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#050807] to-transparent" />

      <div className="relative max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-12 sm:pt-16 lg:pt-20 pb-10 sm:pb-14 lg:pb-24 sm:min-h-[600px] lg:min-h-[640px]">
        <h1 className="font-display font-black uppercase tracking-tight leading-[0.95] text-[min(9.6vw,76px)] max-w-[760px]">
          <Line i={0}>AI-POWERED</Line>
          <Line i={1} className="text-green">PREDICTIONS.</Line>
          <Line i={2}>SMARTER PICKS.</Line>
        </h1>
        <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.8 }} className="mt-5 sm:mt-6 text-zinc-200 text-[15px] sm:text-lg max-w-[460px] leading-relaxed">
          Advanced AI. Deep match analysis. Data-driven football, basketball and jackpot predictions.
        </motion.p>
        <motion.section aria-labelledby="hero-targets" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.85, duration: 0.8 }} className="mt-6 max-w-[500px]">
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
        </motion.section>
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.8 }} className="mt-7 sm:mt-9 grid grid-cols-2 sm:flex gap-3 sm:gap-4 max-w-[460px]">
          {loaded ? (
            <Link to={signedIn ? "/results" : "/join"} data-testid={signedIn ? "hero-results-btn" : "hero-join-btn"}
              className="btn-green rounded-lg px-3 sm:px-10 py-3.5 sm:py-4 text-[15px] sm:text-[17px] whitespace-nowrap inline-flex items-center justify-center gap-2 sm:gap-6">
              {signedIn ? "View results" : "Join Now"} <ArrowRight size={20} aria-hidden />
            </Link>
          ) : <span aria-hidden className="rounded-lg bg-white/5 sm:w-44" />}
          <Link to="/predictions" data-testid="hero-view-predictions-btn" className="inline-flex items-center justify-center rounded-lg bg-[#ffda29] hover:bg-[#ffe55c] text-[#151205] font-bold px-2 sm:px-9 py-3.5 sm:py-4 text-sm min-[360px]:text-[15px] sm:text-[17px] whitespace-nowrap transition-colors active:scale-[.97]">View Predictions</Link>
        </motion.div>
        {stats?.settled > 0 && <FloatCard testid="hero-card-accuracy" delay={1} className="hidden lg:block right-12 bottom-14 p-5 w-64">
          <Link to="/results" className="block">
            <span className="text-xs tracking-widest text-zinc-300">30-DAY RECORD</span>
            <div className="mt-2 font-display text-2xl font-bold">{stats.won} won · {stats.lost} lost</div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-[var(--green)]" style={{ width: stats.accuracy + "%" }} /></div>
            <span className="text-green mt-4 block text-sm">Explore results →</span>
          </Link>
        </FloatCard>}
      </div>
    </section>
  );
};

const SPORTS = [
  { t: "Football", tone: "green", icon: "football", d: "Browse published picks by league and day.", img: IMG.ball, to: "/predictions?sport=football", cta: "View Football" },
  { t: "Basketball", tone: "orange", icon: "basketball", d: "NBA & international games with expert analysis.", img: IMG.bball, to: "/predictions?sport=basketball", cta: "View Basketball" },
  { t: "Jackpot", tone: "gold", icon: "trophy", d: "Check ticket selections and closing times.", img: IMG.trophy, to: "/jackpots", cta: "View Jackpots" },
];

const SportCards = () => (
  <div className="grid grid-cols-3 gap-2 sm:gap-3 md:gap-5 pb-1" data-testid="sport-cards">
    {SPORTS.map((s, i) => {
      const t = toneOf(s.tone);
      return (
        <Reveal key={s.t} delay={i * 0.1} className="min-w-0">
          <motion.div whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }} className="panel relative overflow-hidden h-full lg:p-6 lg:min-h-[212px] group" data-testid={`sport-card-${s.icon}`}>
            <img src={s.img} alt="" className="mx-auto w-full max-w-[168px] h-[clamp(60px,18vw,96px)] object-cover img-vignette lg:absolute lg:right-[-10%] lg:top-0 lg:h-full lg:w-[60%] lg:max-w-none lg:opacity-70 transition-transform duration-1000 lg:group-hover:scale-110" />
            <div className="relative hidden lg:flex gap-4">
              <SportBadge kind={s.icon} tone={s.tone} size={60} />
              <div className="max-w-[60%]">
                <h3 className="font-display text-xl md:text-2xl font-bold leading-tight">{s.t}<span className="block" style={{ color: t.c }}>Predictions</span></h3>
                <p className="text-zinc-300 text-sm md:text-[15px] mt-2 leading-relaxed">{s.d}</p>
              </div>
            </div>
            <Link to={s.to} data-testid={`sport-card-${s.icon}-cta`} className="block text-center pb-3 after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-white lg:relative lg:mt-6 lg:inline-flex lg:items-center lg:gap-4 lg:rounded-full lg:border lg:px-5 lg:py-2.5 lg:text-[15px] transition-[gap,background-color] duration-300 lg:hover:gap-6" style={{ color: t.c, borderColor: t.ring }}>
              <span className="block lg:hidden">
                <span className="block font-display font-bold text-white text-[clamp(12px,3.6vw,16px)] leading-tight">{s.t}</span>
                <span className="block mt-0.5 text-[11px] sm:text-xs leading-tight font-semibold">Predictions</span>
              </span>
              <span className="hidden lg:inline">{s.cta}</span>
              <ArrowRight size={17} className="hidden lg:block" />
            </Link>
          </motion.div>
        </Reveal>
      );
    })}
  </div>
);

const MARQUEE_WORDS = [
  ["Predict", "text-sky-400"],
  ["Analyze", "text-violet-400"],
  ["Win", "text-pink-400"],
  ["Football", "text-green"],
  ["Basketball", "text-orange-400"],
  ["Jackpots", "text-gold"],
];

const EditorialMarquee = () => (
  <div className="py-8 sm:py-14 border-y border-white/[0.05] my-10 md:my-16 overflow-hidden" data-testid="home-marquee">
    <Marquee speed={28} autoFill gradient={false}>
      {MARQUEE_WORDS.map(([word, color]) => (
        <span key={word} className="flex items-center font-display font-black uppercase text-4xl sm:text-7xl lg:text-8xl tracking-tight mx-4 sm:mx-6">
          <span className={color}>{word}</span>
          <span className="ml-8 sm:ml-12 w-3 h-3 sm:w-4 sm:h-4 rounded-full bg-[var(--green)] glow-dot" />
        </span>
      ))}
    </Marquee>
  </div>
);

const TopMatches = () => {
  const { data } = useApi("/predictions?sport=football&upcoming=true&days_ahead=2", null);
  const list = leaguePreview(data?.items || []).slice(0, 6).map(p => ({ ...p, time: timeOf(p.kickoff) }));
  return (
  <Reveal className="panel p-4 sm:p-8" data-testid="top-matches">
    <div className="flex items-center justify-between pb-4 sm:pb-5 border-b border-white/10">
      <h2 className="flex items-center gap-3 sm:gap-4 font-display text-lg sm:text-2xl font-bold"><CalendarDays className="text-green" size={22} />Upcoming football</h2>
      <Link to="/predictions" data-testid="top-matches-view-all" className="text-green text-[15px] inline-flex items-center gap-3 hover:gap-4 transition-[gap]"><span className="hidden sm:inline">View All Predictions</span><span className="sm:hidden">View All</span><ArrowRight size={18} /></Link>
    </div>
    {list.map((m, i) => (
      <Link to={`/match/${m.id}`} key={m.id} className="block border-b border-white/[0.06] last:border-0 hover:bg-white/[0.025]">
        <motion.div initial={{ opacity: 0, x: -16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.07, duration: 0.6 }}
          data-testid={`top-match-${m.id}`} className="grid grid-cols-1 lg:grid-cols-[1fr_2.5fr_1fr] items-center gap-3 lg:gap-5 py-4">
          <div className="flex items-center gap-2 lg:gap-3 text-xs lg:text-sm text-zinc-200">
            <LeagueBadge logo={m.league_logo} size={28} />
            <div className="lg:flex-1">
              <div className="font-semibold">{m.league}</div>
              <div className="text-[11px] text-zinc-400">{predictionSources[m.source]}</div>
              <time dateTime={m.kickoff} className="hidden lg:block text-green font-semibold mt-1">{dayLabel(m.kickoff)} · {m.time}</time>
            </div>
            <time dateTime={m.kickoff} className="lg:hidden text-green font-semibold ml-auto shrink-0">{dayLabel(m.kickoff)} · {m.time}</time>
          </div>
          <Matchup match={m} size={34} className="font-bold text-sm sm:text-base" />
          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-3 py-2">
            <div className="text-sm leading-tight">
              <div className="text-xs text-zinc-400">{m.recent_form ? "Last 10 per team" : m.market}</div>
              <div className="font-semibold">{m.locked ? "Premium pick" : m.label || m.pick}</div>
            </div>
            {m.locked ? <Lock size={24} strokeWidth={2.4} className="shrink-0 text-gold" aria-hidden /> :
              <span className="font-display text-base font-bold text-green bg-[var(--green)]/10 rounded-md px-2 py-1">{m.probability == null ? "—" : Math.round(m.probability) + "%"}</span>}
          </div>
        </motion.div>
      </Link>
    ))}
  </Reveal>
  );
};

const STEPS = [
  [LineChart, "01", "Deep Data Analysis",
    "Advanced algorithms process historical statistics, team form, player performance and market trends."],
  [Brain, "02", "Multi-Model AI Intelligence",
    "Powerful large language models (LLMs) combine with predictive algorithms to evaluate patterns, probabilities and match scenarios."],
  [Target, "03", "Intelligent Match Predictions",
    "AI combines statistical insights and contextual intelligence to deliver probability-driven picks backed by transparent reasoning."],
];

const HowItWorks = () => (
  <section className="mt-14 md:mt-24" data-testid="how-it-works" aria-labelledby="how-it-works-heading">
    <Reveal>
      <p className="text-green text-[10px] min-[360px]:text-[11px] sm:text-xs font-bold tracking-[.1em] sm:tracking-[.2em]">THE INTELLIGENCE BEHIND ODDSARENA</p>
      <h2 id="how-it-works-heading" className="font-display font-black text-[clamp(24px,7.5vw,60px)] tracking-tight mt-3 leading-[1.06]">
        From complex data to <span className="block text-green">intelligent predictions.</span>
      </h2>
    </Reveal>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-5 mt-6 md:mt-10">
      {STEPS.map(([Icon, number, title, description], i) => (
        <Reveal key={number} delay={i * 0.1}>
          <div className="panel p-4 lg:p-6 h-full">
            <div className="flex items-center justify-between">
              <Icon className="text-green w-6 h-6 md:w-8 md:h-8" aria-hidden="true" strokeWidth={1.6} />
              <span className="font-display text-2xl md:text-3xl font-black leading-none text-zinc-400">{number}</span>
            </div>
            <h3 className="font-display text-lg lg:text-xl font-bold mt-3 md:mt-5 leading-tight text-balance">{title}</h3>
            <p className="text-zinc-300 mt-2 text-sm lg:text-[15px] leading-relaxed">{description}</p>
          </div>
        </Reveal>
      ))}
    </div>
  </section>
);

export default function HomePage() {
  return (
    <div data-testid="home-page">
      <Hero />
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 -mt-4 relative">
        <SportCards />
        <JackpotProviders />
        <div className="mt-6"><TopMatches /></div>
      </div>
      <EditorialMarquee />
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10">
        <HowItWorks />
        <div className="mt-12 md:mt-20"><TrustBar /></div>
        <div className="mt-6"><CtaBanner /></div>
      </div>
    </div>
  );
}
