import { useState } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Clock, Trophy, Sparkles, RotateCcw } from "lucide-react";
import { JACKPOTS, IMG } from "../data/mock";
import { Reveal, TeamBadge, SectionEyebrow } from "../components/Bits";
import { CtaBanner } from "../components/Layout";

const Slip = ({ jp }) => {
  const [picks, setPicks] = useState(() => jp.fixtures.map((f) => f[2]));
  const ai = jp.fixtures.map((f) => f[2]);
  const gold = jp.accent === "gold";
  const c = gold ? "var(--gold)" : "var(--green)";
  const matches = picks.filter((p, i) => p === ai[i]).length;
  return (
    <Reveal className="panel overflow-hidden" data-testid={`jackpot-slip-${jp.id}`}>
      <div className="relative p-6 sm:p-8 border-b border-white/10 overflow-hidden">
        <img src={gold ? IMG.trophy : IMG.ball} alt="" className="absolute right-0 top-0 h-full w-1/2 object-cover img-fade-l opacity-50" />
        <div className="relative">
          <div className="flex items-center gap-2 text-sm" style={{ color: c }}><Trophy size={16} />{jp.games} Games</div>
          <h2 className="font-display text-2xl sm:text-4xl font-black mt-2">{jp.name}</h2>
          <div className="font-display text-xl sm:text-3xl font-bold mt-2 sm:mt-3" style={{ color: c }}>{jp.prize}</div>
          <div className="flex flex-wrap gap-4 mt-4 text-sm text-zinc-300">
            <span className="flex items-center gap-2"><Clock size={15} />Closes {jp.closes}</span>
            <span className="flex items-center gap-2"><Sparkles size={15} style={{ color: c }} />Combined odds {jp.odds.toFixed(2)}</span>
          </div>
        </div>
      </div>
      <div className="divide-y divide-white/[0.06]">
        {jp.fixtures.map(([h, a], i) => (
          <div key={i} className="grid grid-cols-[22px_1fr_auto] items-center gap-3 px-4 sm:px-6 py-3" data-testid={`jackpot-${jp.id}-row-${i}`}>
            <span className="text-xs text-zinc-400">{i + 1}</span>
            <div className="flex items-center gap-2 text-[13px] sm:text-sm min-w-0">
              <TeamBadge name={h} size={24} /><span className="truncate">{h}</span><span className="text-zinc-400 text-xs">vs</span><span className="truncate">{a}</span>
            </div>
            <div className="flex gap-1.5">
              {["1", "X", "2"].map((o) => {
                const on = picks[i] === o;
                return (
                  <motion.button whileTap={{ scale: 0.85 }} key={o} onClick={() => setPicks((p) => p.map((v, k) => (k === i ? o : v)))} data-testid={`jackpot-${jp.id}-pick-${i}-${o}`}
                    className={`relative w-9 h-9 sm:w-10 rounded-md text-sm font-bold transition-colors ${on ? "text-black" : "bg-white/[0.05] text-zinc-300 hover:bg-white/10"}`} style={on ? { background: c } : {}}>
                    {o}{ai[i] === o && !on && <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full" style={{ background: c }} />}
                  </motion.button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="p-5 sm:p-6 border-t border-white/10 flex flex-col sm:flex-row gap-4 sm:items-center justify-between">
        <div className="text-sm text-zinc-300">Matching AI picks: <span className="font-bold" style={{ color: c }} data-testid={`jackpot-${jp.id}-match-count`}>{matches}/{jp.games}</span></div>
        <div className="flex gap-3">
          <button onClick={() => setPicks(ai)} data-testid={`jackpot-${jp.id}-reset`} className="btn-ghost rounded-lg px-4 py-2.5 text-sm flex items-center gap-2"><RotateCcw size={15} />Use AI picks</button>
          <button onClick={() => toast.success(`${jp.name} slip saved (demo)`)} data-testid={`jackpot-${jp.id}-save`} className="rounded-lg px-6 py-2.5 text-sm font-semibold text-black transition-transform hover:-translate-y-0.5" style={{ background: c }}>Save Slip</button>
        </div>
      </div>
    </Reveal>
  );
};

export default function JackpotsPage() {
  return (
    <div data-testid="jackpots-page" className="pb-6 md:pb-24">
      <section className="relative overflow-hidden grain">
        <motion.img initial={{ scale: 1.1, opacity: 0 }} animate={{ scale: 1, opacity: 0.7 }} transition={{ duration: 1.6 }} src={IMG.trophy} alt="Golden trophy" className="absolute right-0 top-0 h-full w-full sm:w-[55%] object-cover img-fade-l" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050807] via-[#050807]/80 sm:via-[#050807]/40 to-transparent" />
        <div className="relative max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-16 sm:py-24">
          <SectionEyebrow>Jackpot Predictions</SectionEyebrow>
          <h1 className="font-display font-black uppercase text-[34px] sm:text-6xl lg:text-7xl tracking-tight leading-[0.95] mt-4 sm:mt-5">
            {["Big odds.", "Bigger"].map((l, i) => <span key={l} className="block overflow-hidden"><motion.span className="block" initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] }}>{l}</motion.span></span>)}
            <span className="block overflow-hidden"><motion.span className="block text-gold" initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}>jackpots.</motion.span></span>
          </h1>
          <p className="text-zinc-200 mt-6 max-w-md text-base sm:text-lg">AI-built slips for this week's Mega and Midweek jackpots. Tap any pick to build your own — the dot marks our AI choice.</p>
          <div className="flex gap-10 mt-8">
            {[["15/17", "Best hit this season"], ["KSh 4.2M", "Bonuses won by members"]].map(([v, l]) => <div key={l}><div className="font-display text-3xl font-bold text-gold">{v}</div><div className="text-sm text-zinc-300">{l}</div></div>)}
          </div>
        </div>
      </section>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 grid lg:grid-cols-2 gap-6 items-start">
        {JACKPOTS.map((j) => <Slip key={j.id} jp={j} />)}
      </div>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 mt-8"><CtaBanner /></div>
    </div>
  );
}
