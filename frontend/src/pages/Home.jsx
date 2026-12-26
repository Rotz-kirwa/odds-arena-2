import { useRef } from "react";
import { Link } from "react-router-dom";
import { motion, useScroll, useTransform, useMotionValue, useSpring } from "framer-motion";
import Marquee from "react-fast-marquee";
import { ArrowRight, Target, Shield, Trophy, CalendarDays, Brain, LineChart, BellRing, Gift } from "lucide-react";
import { IMG, FOOTBALL } from "../data/mock";
import { useApi } from "../lib/api";
import { Reveal, TeamBadge, Flag, SectionEyebrow } from "../components/Bits";
import { SportBadge, toneOf } from "../components/SportIcons";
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

const Spark = () => (
  <svg viewBox="0 0 120 50" className="w-24 sm:w-32 h-10 sm:h-12"><motion.path d="M2 46 L20 38 L32 42 L46 28 L58 33 L72 18 L84 24 L98 8 L104 16 L118 2" fill="none" stroke="var(--green)" strokeWidth="2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, delay: 1, ease }} /></svg>
);

const Hero = () => {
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
        <h1 className="font-display font-black uppercase tracking-tight leading-[0.95] text-[36px] sm:text-6xl lg:text-[76px] max-w-[760px]">
          <Line i={0}>AI-Powered</Line>
          <Line i={1} className="text-green">Predictions.</Line>
          <Line i={2}>Maximum Wins.</Line>
        </h1>
        <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.8 }} className="mt-5 sm:mt-6 text-zinc-200 text-[15px] sm:text-lg max-w-[460px] leading-relaxed">
          Advanced AI algorithms. Expert analysis.<br />90% accuracy across Football, Basketball & Jackpots.
        </motion.p>
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.85, duration: 0.8 }} className="mt-8 grid grid-cols-3 gap-3 sm:flex sm:gap-12 max-w-[560px]">
          {[[Target, "90%", "Accuracy Rate"], [Shield, "10K+", "Happy Members"], [Trophy, "24/7", "Expert Support"]].map(([I, v, l]) => (
            <div key={l} className="flex flex-col sm:flex-row items-center sm:items-start gap-2 sm:gap-3 text-center sm:text-left" data-testid={`hero-stat-${l.toLowerCase().replace(" ", "-")}`}>
              <I className="text-green shrink-0 w-6 h-6 sm:w-[30px] sm:h-[30px]" size={30} strokeWidth={1.6} />
              <div><div className="font-display text-xl sm:text-2xl font-bold text-green">{v}</div><div className="text-xs sm:text-sm text-zinc-300">{l}</div></div>
            </div>
          ))}
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.8 }} className="mt-7 sm:mt-9 grid grid-cols-2 sm:flex gap-3 sm:gap-4 max-w-[460px]">
          <Link to="/join" data-testid="hero-join-btn" className="btn-green rounded-lg px-5 sm:px-10 py-3.5 sm:py-4 text-[15px] sm:text-[17px] whitespace-nowrap inline-flex items-center justify-between sm:justify-center gap-4 sm:gap-6">Join Now <ArrowRight size={20} /></Link>
          <Link to="/predictions" data-testid="hero-view-predictions-btn" className="btn-ghost rounded-lg px-4 sm:px-9 py-3.5 sm:py-4 text-[15px] sm:text-[17px] whitespace-nowrap text-center bg-black/30">View Predictions</Link>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.15, duration: 0.8 }} className="sm:hidden mt-6 -mx-4 px-4 flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory" data-testid="hero-mobile-cards">
          <div className="glass rounded-xl p-3.5 shrink-0 w-[62%] snap-start">
            <div className="text-[11px] tracking-[0.12em] text-zinc-200">AI WIN PROBABILITY</div>
            <div className="flex items-end justify-between"><div><div className="font-display text-3xl font-bold text-green">90%</div><div className="text-green text-xs">↑ 12.5%</div></div><Spark /></div>
          </div>
          <div className="glass rounded-xl p-3.5 shrink-0 w-[44%] snap-start">
            <div className="text-[11px] tracking-[0.12em] text-zinc-200">JACKPOT ODDS</div>
            <div className="font-display text-3xl font-bold text-green">15.80</div>
            <div className="flex items-center gap-2 text-xs text-zinc-200"><span className="w-2 h-2 rounded-full bg-[var(--green)] glow-dot" />High Value</div>
          </div>
          <div className="glass rounded-xl p-3.5 shrink-0 w-[56%] snap-start">
            <div className="text-[11px] tracking-[0.12em] text-zinc-200">ACCURATE PREDICTIONS</div>
            <div className="flex items-center gap-3 mt-4"><div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden"><div className="h-full w-[90%] bg-[var(--green)] rounded-full" /></div><span className="font-semibold text-sm">90%</span></div>
          </div>
        </motion.div>

        <FloatCard testid="hero-card-win-prob" delay={1.1} className="hidden sm:block right-[30%] lg:right-[18%] top-8 p-4 pr-6">
          <div className="text-[11px] tracking-[0.12em] text-zinc-200">AI WIN PROBABILITY</div>
          <div className="flex items-end gap-4"><div><div className="font-display text-4xl font-bold text-green mt-1">90%</div><div className="text-green text-sm mt-1">↑ 12.5%</div></div><Spark /></div>
        </FloatCard>
        <FloatCard testid="hero-card-jackpot-odds" delay={1.25} className="hidden sm:block right-4 lg:right-10 top-[34%] p-4 pr-8">
          <div className="text-[11px] tracking-[0.12em] text-zinc-200">JACKPOT ODDS</div>
          <div className="font-display text-3xl font-bold text-green mt-1">15.80</div>
          <div className="flex items-center gap-2 text-xs text-zinc-200 mt-1"><span className="w-2 h-2 rounded-full bg-[var(--green)] glow-dot" />High Value</div>
        </FloatCard>
        <FloatCard testid="hero-card-accuracy" delay={1.4} className="hidden md:block right-4 lg:right-10 bottom-16 p-4 w-64">
          <div className="text-[11px] tracking-[0.12em] text-zinc-200">ACCURATE PREDICTIONS</div>
          <div className="flex items-center gap-3 mt-3"><div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden"><motion.div initial={{ width: 0 }} animate={{ width: "90%" }} transition={{ duration: 1.6, delay: 1.5, ease }} className="h-full bg-[var(--green)] rounded-full" /></div><span className="font-semibold">90%</span></div>
        </FloatCard>
      </div>
    </section>
  );
};

const SPORTS = [
  { t: "Football", tone: "green", icon: "football", d: "Daily predictions for all major leagues worldwide.", img: IMG.ball, to: "/predictions?sport=football", cta: "View Football" },
  { t: "Basketball", tone: "orange", icon: "basketball", d: "NBA & international games with expert analysis.", img: IMG.bball, to: "/predictions?sport=basketball", cta: "View Basketball" },
  { t: "Jackpot", tone: "gold", icon: "trophy", d: "High-odds jackpot opportunities for big wins.", img: IMG.trophy, to: "/jackpots", cta: "View Jackpots" },
];

const SportCards = () => (
  <div className="flex md:grid md:grid-cols-3 gap-3 md:gap-5 overflow-x-auto md:overflow-visible no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:-mx-6 sm:px-6 md:mx-0 md:px-0 pb-1" data-testid="sport-cards">
    {SPORTS.map((s, i) => {
      const t = toneOf(s.tone);
      return (
        <Reveal key={s.t} delay={i * 0.1} className="shrink-0 w-[78%] sm:w-[55%] md:w-auto snap-start">
          <motion.div whileHover={{ y: -6 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.4 }} className="panel relative overflow-hidden p-5 md:p-6 h-full min-h-[200px] md:min-h-[212px] group" data-testid={`sport-card-${s.icon}`}>
            <img src={s.img} alt="" className="absolute right-[-10%] top-0 h-full w-[60%] object-cover img-vignette opacity-70 transition-transform duration-[1.2s] group-hover:scale-110" />
            <div className="relative flex gap-4">
              <SportBadge kind={s.icon} tone={s.tone} size={60} />
              <div className="max-w-[60%]">
                <h3 className="font-display text-xl md:text-2xl font-bold leading-tight">{s.t}<span className="block" style={{ color: t.c }}>Predictions</span></h3>
                <p className="text-zinc-300 text-sm md:text-[15px] mt-2 leading-relaxed">{s.d}</p>
              </div>
            </div>
            <Link to={s.to} data-testid={`sport-card-${s.icon}-cta`} className="relative mt-6 inline-flex items-center gap-4 rounded-full px-5 py-2.5 text-[15px] transition-[gap,background-color] duration-300 hover:gap-6" style={{ color: t.c, border: `1px solid ${t.ring}` }}>{s.cta} <ArrowRight size={17} /></Link>
          </motion.div>
        </Reveal>
      );
    })}
  </div>
);

const EditorialMarquee = () => (
  <div className="py-8 sm:py-14 border-y border-white/[0.05] my-10 md:my-16 overflow-hidden" data-testid="home-marquee">
    <Marquee speed={28} autoFill gradient={false}>
      {["Predict", "Analyze", "Win", "Football", "Basketball", "Jackpots"].map((w, i) => (
        <span key={w} className="flex items-center font-display font-black uppercase text-4xl sm:text-7xl lg:text-8xl tracking-tight mx-4 sm:mx-6">
          <span className={i % 2 ? "marquee-text" : "text-white"}>{w}</span>
          <span className="ml-8 sm:ml-12 w-3 h-3 sm:w-4 sm:h-4 rounded-full bg-[var(--green)] glow-dot" />
        </span>
      ))}
    </Marquee>
  </div>
);

const TopMatches = () => {
  const { data } = useApi("/matches?sport=football", { items: FOOTBALL });
  const list = (Array.isArray(data?.items) ? data.items : []).slice().sort((a, b) => b.conf - a.conf).slice(0, 5);
  return (
  <Reveal className="panel p-4 sm:p-8" data-testid="top-matches">
    <div className="flex items-center justify-between pb-4 sm:pb-5 border-b border-white/10">
      <h2 className="flex items-center gap-3 sm:gap-4 font-display text-lg sm:text-2xl font-bold"><CalendarDays className="text-green" size={22} />Today's Top Matches</h2>
      <Link to="/predictions" data-testid="top-matches-view-all" className="text-green text-[15px] inline-flex items-center gap-3 hover:gap-4 transition-[gap]"><span className="hidden sm:inline">View All Predictions</span><span className="sm:hidden">View All</span><ArrowRight size={18} /></Link>
    </div>
    {list.map((m, i) => (
      <Link to={`/match/${m.id}`} key={m.id} className="block active:bg-white/[0.04] rounded-lg">
      <div className="md:hidden grid grid-cols-[1fr_auto] items-center gap-3 py-3.5 border-b border-white/[0.06]" data-testid={`top-match-mobile-${m.id}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-zinc-400"><Flag code={m.flag} /><span className="truncate">{m.league}</span><span className="text-green font-semibold ml-auto pr-1">{m.time}</span></div>
          <div className="mt-2.5 space-y-1.5">
            {[m.home, m.away].map((tm) => <div key={tm} className="flex items-center gap-2.5 text-[15px]"><TeamBadge name={tm} size={26} /><span className="truncate">{tm}</span></div>)}
          </div>
        </div>
        <div className="text-center rounded-lg bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 px-3 py-2 min-w-[86px]">
          <div className="font-display text-xl font-bold text-green">{Number(m.odds).toFixed(2)}</div>
          <div className="text-[11px] text-zinc-300 leading-tight mt-0.5 max-w-[86px] truncate">{m.pick === "1" ? `${m.home} Win` : m.pick === "2" ? `${m.away} Win` : `Pick ${m.pick}`}</div>
        </div>
      </div>
      <motion.div initial={{ opacity: 0, x: -16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.07, duration: 0.6 }}
        data-testid={`top-match-${m.id}`} className="hidden md:grid grid-cols-[1fr_auto] md:grid-cols-[1.3fr_1fr_90px_1fr_220px] items-center gap-3 md:gap-6 py-4 border-b border-white/[0.06] last:border-0 hover:bg-white/[0.02] transition-colors rounded-lg md:px-2">
        <div className="col-span-2 md:col-span-1 flex items-center gap-3 text-zinc-300 md:text-white text-sm md:text-base"><Flag code={m.flag} />{m.league}</div>
        <div className="col-span-2 md:contents">
          <div className="grid grid-cols-[1fr_70px_1fr] md:contents items-center gap-2">
            <div className="flex items-center justify-end gap-3 text-[15px] md:text-base"><span className="truncate">{m.home}</span><TeamBadge name={m.home} size={38} /></div>
            <div className="text-center"><div className="text-green font-semibold text-lg">{m.time}</div><div className="text-zinc-400 text-sm">Today</div></div>
            <div className="flex items-center gap-3 text-[15px] md:text-base"><TeamBadge name={m.away} size={38} /><span className="truncate">{m.away}</span></div>
          </div>
        </div>
        <div className="col-span-2 md:col-span-1 flex items-center justify-between bg-white/[0.03] rounded-lg px-4 py-2.5">
          <div className="text-sm leading-tight">{m.pick === "1" ? m.home : m.pick === "2" ? m.away : "Draw / Double"}<div className="text-green">{m.pick === "X" ? "Pick X" : m.pick === "1" || m.pick === "2" ? "Win" : m.pick}</div></div>
          <span className="font-display text-xl font-bold text-green bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 rounded-md px-4 py-1.5">{Number(m.odds).toFixed(2)}</span>
        </div>
      </motion.div>
      </Link>
    ))}
  </Reveal>
  );
};

const HowItWorks = () => (
  <section className="mt-14 md:mt-24" data-testid="how-it-works">
    <Reveal><SectionEyebrow>How it works</SectionEyebrow></Reveal>
    <Reveal delay={0.05}><h2 className="font-display font-black text-[28px] sm:text-5xl lg:text-6xl uppercase tracking-tight mt-4 max-w-3xl leading-[0.95]">From raw data to <span className="text-green">winning tips.</span></h2></Reveal>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5 mt-8 md:mt-12">
      {[[Brain, "01", "AI crunches the data", "Form, xG, injuries, lineups and market moves across 120+ leagues — every single day."], [LineChart, "02", "Experts sharpen it", "Our analysts review each model pick and add the context numbers can't see."], [BellRing, "03", "You get the edge", "Tips land on your phone with a confidence score before markets move."]].map(([I, n, t, d], i) => (
        <Reveal key={n} delay={i * 0.1}>
          <div className="panel p-5 md:p-7 h-full relative overflow-hidden group">
            <span className="absolute right-2 -top-3 md:-right-2 md:-top-6 font-display font-black text-[64px] md:text-[120px] leading-none md:leading-normal text-white/[0.04] group-hover:text-[var(--green)]/10 transition-colors duration-500">{n}</span>
            <I className="text-green w-7 h-7 md:w-[34px] md:h-[34px]" size={34} strokeWidth={1.5} />
            <h3 className="font-display text-lg md:text-xl font-bold mt-4 md:mt-6">{t}</h3>
            <p className="text-zinc-400 mt-2 md:mt-3 text-[15px] md:text-base leading-relaxed">{d}</p>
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
        <div className="mt-6"><TopMatches /></div>
      </div>
      <EditorialMarquee />
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10">
        <HowItWorks />
        <div className="mt-12 md:mt-20"><TrustBar /></div>
        <div className="mt-6"><CtaBanner /></div>
        <Reveal className="mt-6 panel p-6 flex items-center gap-4 md:hidden"><Gift className="text-green" /> <span className="text-sm text-zinc-300">New members get a free daily tip.</span></Reveal>
      </div>
    </div>
  );
}
