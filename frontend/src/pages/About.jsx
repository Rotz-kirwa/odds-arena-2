import { motion, useScroll, useTransform } from "framer-motion";
import { useApi } from "../lib/api";
import { useRef } from "react";
import { Brain, Eye, Scale, HeartHandshake } from "lucide-react";
import { IMG } from "../data/mock";
import { Reveal, SectionEyebrow } from "../components/Bits";
import { TrustBar, CtaBanner } from "../components/Layout";

export default function AboutPage() {
  const { data: s } = useApi("/stats", null);
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [-60, 60]);
  return (
    <div data-testid="about-page" className="pb-6 md:pb-24">
      <section className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-10 sm:pt-20">
        <SectionEyebrow>About Odds Arena</SectionEyebrow>
        <h1 className="font-display font-black uppercase text-[32px] sm:text-6xl lg:text-[88px] tracking-tight leading-[0.95] mt-5 sm:mt-6 max-w-5xl">
          {["We turn data", "into match", "insights."].map((l, i) => (
            <span key={l} className="block overflow-hidden"><motion.span className={`block ${i === 2 ? "text-green" : ""}`} initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ duration: 1, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] }}>{l}</motion.span></span>
          ))}
        </h1>
        <p className="text-zinc-300 mt-6 sm:mt-8 max-w-xl text-[15px] sm:text-lg leading-relaxed">Odds Arena combines football statistics with analyst selections to publish clear, honest predictions for football, basketball and jackpots — so every bet you place is a considered one.</p>
      </section>

      <section ref={ref} className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 mt-10 sm:mt-16 grid lg:grid-cols-[1.3fr_1fr] gap-4 sm:gap-5">
        <div className="relative overflow-hidden rounded-[14px] h-[240px] sm:h-[460px] [clip-path:polygon(0_0,100%_0,100%_88%,88%_100%,0_100%)]">
          <motion.img style={{ y, scale: 1.2 }} src={IMG.hero} alt="Odds Arena athletes" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050807] via-transparent" />
          <div className="absolute left-6 bottom-6 glass rounded-xl px-5 py-4"><div className="font-display text-3xl font-bold text-green">30 days</div><div className="text-sm text-zinc-200">Match results window</div></div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {[[s?.accuracy == null ? "—" : s.accuracy + "%", "Accuracy"], [s?.settled ?? "—", "Settled matches"], [s?.won ?? "—", "Won"], [s?.lost ?? "—", "Lost"]].map(([v, l], i) => (
            <Reveal key={l} delay={i * 0.08} className="panel p-5 sm:p-6 flex flex-col justify-end min-h-[110px] sm:min-h-[140px]" data-testid={`about-stat-${i}`}>
              <div className="font-display text-3xl sm:text-5xl font-black text-green">{v}</div><div className="text-zinc-300 mt-1">{l}</div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 mt-24">
        <Reveal><SectionEyebrow>What we stand for</SectionEyebrow></Reveal>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5 mt-8">
          {[[Brain, "Data sources", "Our automated football picks use FootyStats frequencies and market odds."], [Eye, "Track record", "Published match outcomes appear on the Results page."], [Scale, "Uncertainty", "Estimates cannot guarantee a result or a return."], [HeartHandshake, "Play responsibly", "Set limits and only spend what you can afford to lose. For adults aged 18 and over."]].map(([I, t, d], i) => (
            <Reveal key={t} delay={i * 0.08}>
              <motion.div whileHover={{ y: -6 }} className="panel p-7 h-full group">
                <span className="w-12 h-12 rounded-full bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 flex items-center justify-center group-hover:bg-[var(--green)] transition-colors duration-300"><I size={22} className="text-green group-hover:text-black transition-colors" /></span>
                <h3 className="font-display text-xl font-bold mt-6">{t}</h3>
                <p className="text-zinc-400 mt-3 leading-relaxed">{d}</p>
              </motion.div>
            </Reveal>
          ))}
        </div>
      </section>

      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 mt-20 space-y-6"><TrustBar /><CtaBanner /></div>
    </div>
  );
}
