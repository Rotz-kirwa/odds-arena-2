import { useState } from "react";
import { motion } from "framer-motion";
import { Clock, Trophy, Lock, Crown } from "lucide-react";
import { Link } from "react-router-dom";
import { IMG } from "../data/mock";
import { useApi, fmtDateTime } from "../lib/api";
import { Reveal, TeamBadge, SectionEyebrow } from "../components/Bits";
import { CtaBanner } from "../components/Layout";

const OUT = { won: "text-green", lost: "text-red-400", void: "text-zinc-400" };

export const Ticket = ({ jp }) => (
  <Reveal className="panel overflow-hidden" data-testid={`jackpot-${jp.id}`}>
    <div className="relative p-5 sm:p-8 border-b border-white/10 overflow-hidden">
      <img src={IMG.trophy} alt="" className="absolute right-0 top-0 h-full w-1/2 object-cover img-fade-l opacity-40" />
      <div className="relative">
        <div className="flex items-center gap-2 text-sm text-gold"><Trophy size={16} />{jp.fixtures.length} Games{jp.tier === "free" && <span className="ml-2 text-green">Free</span>}</div>
        <h2 className="font-display text-2xl sm:text-4xl font-black mt-2">{jp.name}</h2>
        {jp.prize && <div className="font-display text-xl sm:text-3xl font-bold mt-2 text-gold">{jp.prize}</div>}
        {jp.closes_at && <div className="flex items-center gap-2 mt-3 text-sm text-zinc-300"><Clock size={15} />{Date.parse(jp.closes_at) > Date.now() ? "Closes" : "Closed"} {fmtDateTime(jp.closes_at)}</div>}
        {jp.result_summary && <div className="mt-2 text-sm text-green">{jp.result_summary}</div>}
      </div>
    </div>
    <div className="divide-y divide-white/[0.06]">
      {jp.fixtures.map((f, i) => (
        <div key={i} className="grid grid-cols-[22px_1fr_auto] items-center gap-3 px-4 sm:px-6 py-3" data-testid={`jackpot-${jp.id}-row-${i}`}>
          <span className="text-xs text-zinc-400">{i + 1}</span>
          <div className="min-w-0 text-[13px] sm:text-sm"><div className="flex items-center gap-2"><TeamBadge name={f.home} size={22} /><span className="truncate">{f.home}</span><span className="text-zinc-400 text-xs">vs</span><span className="truncate">{f.away}</span></div>{f.outcome !== "pending" && <span className="text-xs text-zinc-300">{f.outcome}</span>}{f.ft && <div className="text-xs text-zinc-400 mt-0.5">FT {f.ft}</div>}</div>
          {jp.locked ? <Lock size={16} className="text-gold" /> : <span className={`min-w-[44px] text-center rounded-md px-2 py-1.5 text-sm font-bold bg-[var(--gold)]/15 ${OUT[f.outcome] || "text-gold"}`}>{f.pick}</span>}
        </div>
      ))}
    </div>
    {jp.locked && (!jp.closes_at || Date.parse(jp.closes_at) > Date.now()) && <div className="p-5 text-center border-t border-white/10"><Link to="/pricing" data-testid={`jackpot-${jp.id}-unlock`} className="btn-green rounded-lg px-6 py-3 inline-flex items-center gap-2"><Crown size={16} />Unlock jackpot picks</Link></div>}
  </Reveal>
);

export default function JackpotsPage() {
  const { data, loading, error, reload } = useApi("/jackpots", []);
  const list = Array.isArray(data) ? data : [];
  return (
    <div data-testid="jackpots-page" className="pb-6 md:pb-24">
      <section className="relative overflow-hidden grain">
        <motion.img initial={{ scale: 1.1, opacity: 0 }} animate={{ scale: 1, opacity: 0.7 }} transition={{ duration: 1.6 }} src={IMG.trophy} alt="Golden trophy" className="absolute right-0 top-0 h-full w-full sm:w-[55%] object-cover img-fade-l" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050807] via-[#050807]/80 sm:via-[#050807]/40 to-transparent" />
        <div className="relative max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-24">
          <SectionEyebrow>Jackpot Predictions</SectionEyebrow>
          <h1 className="font-display font-black uppercase text-[34px] sm:text-6xl lg:text-7xl tracking-tight leading-[0.95] mt-4 sm:mt-5">Big odds.<br />Bigger <span className="text-gold">jackpots.</span></h1>
          <p className="text-zinc-200 mt-6 max-w-md text-[15px] sm:text-lg">Jackpot tickets built and checked by our analysts for each round.</p>
        </div>
      </section>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 grid lg:grid-cols-2 gap-6 items-start">
        {loading && <p className="text-zinc-400">Loading jackpots…</p>}
        {error && <button onClick={reload}>Could not load tickets. Retry</button>}
        {!error && !loading && list.length === 0 && <p className="text-zinc-400" data-testid="jackpots-empty">No jackpot tickets published right now. Check back before the next round.</p>}
        {list.map((j) => <Ticket key={j.id} jp={j} />)}
      </div>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 mt-8"><CtaBanner /></div>
    </div>
  );
}
