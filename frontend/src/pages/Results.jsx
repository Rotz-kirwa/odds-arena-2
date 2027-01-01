import BasketballTicket from "../components/BasketballTicket";
import { Ticket } from "./Jackpots";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { useApi, dayLabel } from "../lib/api";
import { CheckCircle2, XCircle } from "lucide-react";
import AccuracyTrend from "../components/AccuracyTrend";
import { LeagueBadge, Reveal, Matchup, ConfidenceRing, SectionEyebrow } from "../components/Bits";
import { StreakBadge } from "../components/StreakBadge";

const FILTERS = [["all", "All"], ["won", "Won"], ["lost", "Lost"], ["football", "Football"], ["basketball", "Basketball"], ["jackpots", "Jackpots"], ["basketball-jackpots", "Basketball jackpots"]];

const TARGETS = [
  { id: "won", label: "Matches won", target: "5,000", color: "text-green" },
  { id: "lost", label: "Max. losses", target: "50", color: "text-red-400" },
  { id: "avg-odds", label: "Average daily odds", target: "10", color: "text-white" },
  { id: "roi", label: "ROI target (30d)", target: "+95%", color: "text-green" },
];

export default function ResultsPage() {
  const [params, setParams] = useSearchParams();
  const f = FILTERS.find(([id]) => id === params.get("filter"))?.[0] || "all";
  const [skip, setSkip] = useState(0);
  const { data, loading, error, reload } = useApi(`/results?filter=${f}&skip=${skip}&limit=25`, { items: [] });
  const { data: s, loading: statsLoading, error: statsError, reload: retryStats } = useApi("/stats", null);
  const list = Array.isArray(data?.items) ? data.items : [];
  const trend = s?.trend || [];
  return (
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 md:pt-10 pb-6 md:pb-28" data-testid="results-page">
      <SectionEyebrow>Track record</SectionEyebrow>
      <h1 className="font-display font-black uppercase text-[34px] sm:text-6xl tracking-tight mt-4 overflow-hidden">
        <motion.span className="block" initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>Our <span className="text-green">Results</span></motion.span>
      </h1>
      <section className="mt-6" aria-labelledby="results-targets">
        <h2 id="results-targets" className="flex items-center gap-3 text-xs uppercase tracking-[.14em] font-bold text-zinc-200">
          Performance targets <span className="h-px bg-white/20 flex-1" />
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-3">
          {TARGETS.map(({ id, label, target, color }, i) => (
            <Reveal key={id} delay={i * 0.06}>
              <div className="panel p-3.5 sm:p-5 h-full" data-testid={`results-stat-${id}`}>
                <div className={`font-display text-3xl sm:text-4xl font-bold ${color}`}>{target}</div>
                <h3 className="mt-1.5 text-xs sm:text-sm text-zinc-300">{label}</h3>
              </div>
            </Reveal>
          ))}
        </div>
      </section>
      <p className="text-zinc-400 text-sm mt-4">These figures are goals. Returns are never guaranteed.</p>
      {statsError && <button className="oa-chip mt-3" onClick={retryStats}>Retry statistics</button>}
      <StreakBadge streak={s?.streak} />

      <div className="grid lg:grid-cols-[1fr_300px] gap-5 mt-5">
        <AccuracyTrend trend={trend} status={statsError ? "Recorded accuracy unavailable." : statsLoading ? "Loading results…" : ""} />
        <Reveal className="panel p-6 flex flex-col items-center justify-center text-center">
          {s?.accuracy != null ? <ConfidenceRing value={s.accuracy} size={130} stroke={8} label="30 days" /> : <span>Awaiting results</span>}
          <div className="font-semibold mt-4">Overall Accuracy</div>
          <div className="text-sm text-zinc-400 mt-1">{s?.settled ?? "—"} {s?.settled === 1 ? "prediction" : "predictions"} settled</div>
        </Reveal>
      </div>

      <div className="flex flex-wrap gap-2 mt-10" data-testid="results-filters">
        {FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => { setParams(k === "all" ? {} : { filter: k }); setSkip(0); }} data-testid={`results-filter-${k}`} className={`relative px-5 py-2.5 rounded-full text-sm shrink-0 transition-colors ${f === k ? "text-black font-semibold" : "panel !rounded-full text-zinc-200 hover:text-white"}`}>
            {f === k && <motion.span layoutId="res-pill" className="absolute inset-0 rounded-full bg-[var(--green)]" />}<span className="relative">{l}</span>
          </button>
        ))}
      </div>

      <div className="panel mt-5 overflow-hidden" data-testid="results-table">
        {loading ? <div className="p-6" role="status">Loading results…</div> : error ? <button onClick={reload} className="p-6">Could not load results. Retry</button> : <>
        {!f.endsWith("jackpots") && <div className="hidden lg:grid grid-cols-[56px_150px_1fr_85px_55px_50px_95px] gap-3 px-5 py-4 text-xs tracking-[0.12em] text-zinc-400 border-b border-white/10">
          <span>DATE</span><span>LEAGUE</span><span className="text-center">MATCH</span><span className="text-center">FINAL</span><span className="text-center">PICK</span><span className="text-center">ODDS</span><span className="text-center">STATUS</span>
        </div>}
        {list.map((r, i) => f === "basketball-jackpots" ? <BasketballTicket key={r.date} ticket={r} archive /> : f === "jackpots" ? <Ticket key={r.id} jp={r} /> : (
          <Link to={`/match/${r.id}`} key={r.id} className="block hover:bg-white/[0.025]">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 15) * 0.03 }} data-testid={`result-row-${r.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[56px_150px_1fr_85px_55px_50px_95px] items-center gap-3 px-4 lg:px-5 py-4 border-b border-white/[0.06] last:border-0 text-sm">
            <span className="hidden lg:block text-zinc-400">{dayLabel(r.kickoff)}</span>
            <span className="flex items-center gap-2"><LeagueBadge logo={r.league_logo} size={26} /><span>{r.league}<span className="lg:hidden text-zinc-400"> · {dayLabel(r.kickoff)}</span></span></span>
            <Matchup match={r} size={28} className="col-span-2 lg:col-span-1 row-start-2 lg:row-start-auto font-semibold" />
            <span className="hidden lg:block text-center font-display font-bold">{r.ft}</span>
            <span className="hidden lg:block text-center text-green font-bold">{r.pick}</span>
            <span className="hidden lg:block text-center">{r.odds ? Number(r.odds).toFixed(2) : "—"}</span>
            <span className={`justify-self-end lg:justify-self-center inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${r.result === "won" ? "bg-[var(--green)]/15 text-green" : "bg-red-500/15 text-red-400"}`}>
              {r.result === "won" ? <CheckCircle2 size={14} /> : <XCircle size={14} />}{r.result === "won" ? "Won" : "Lost"}<span className="lg:hidden font-normal text-zinc-300">· {r.ft}</span>
            </span>
            <span className="col-span-2 lg:hidden text-center text-xs text-zinc-300">Pick <strong className="text-green">{r.pick}</strong>{r.odds && ` · Odds ${Number(r.odds).toFixed(2)}`}</span>
          </motion.div>
          </Link>
        ))}
        {list.length === 0 && <div className="p-10 text-center text-zinc-400" data-testid="results-empty">No settled predictions yet.</div>}
        {data.total > 25 && <div className="flex justify-between p-4 text-sm"><button disabled={!skip} onClick={() => setSkip(skip-25)}>Previous</button><span>{skip+1}–{skip+list.length} of {data.total}</span><button disabled={skip+25 >= data.total} onClick={() => setSkip(skip+25)}>Next</button></div>}
        </>}
      </div>
    </div>
  );
}
