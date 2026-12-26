import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useApi, dayLabel } from "../lib/api";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { CheckCircle2, XCircle, TrendingUp } from "lucide-react";
import { RESULTS, ACCURACY_TREND } from "../data/mock";
import { Reveal, TeamBadge, Flag, ConfidenceRing, SectionEyebrow } from "../components/Bits";

const FILTERS = [["all", "All"], ["won", "Won"], ["lost", "Lost"], ["football", "Football"], ["basketball", "Basketball"], ["jackpots", "Jackpots"]];

export default function ResultsPage() {
  const [f, setF] = useState("all");
  const { data } = useApi(`/results?filter=${f}`, { items: RESULTS.filter((r) => f === "all" || r.status === f || r.sport === f) });
  const { data: s } = useApi("/stats", null);
  const list = Array.isArray(data?.items) ? data.items : [];
  const trend = s?.trend?.length ? s.trend : ACCURACY_TREND;
  return (
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 md:pt-10 pb-6 md:pb-28" data-testid="results-page">
      <SectionEyebrow>Track record</SectionEyebrow>
      <h1 className="font-display font-black uppercase text-[34px] sm:text-6xl tracking-tight mt-4 overflow-hidden">
        <motion.span className="block" initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>Our <span className="text-green">Results</span></motion.span>
      </h1>
      <p className="text-zinc-300 mt-3 max-w-lg">Every prediction, win or lose, published openly. No hiding behind the numbers.</p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-10">
        {[["Won", s?.won ?? 215, "text-green"], ["Lost", s?.lost ?? 24, "text-red-500"], ["Avg. odds", s?.avg_odds ?? 1.78, "text-white"], ["ROI (30d)", `${(s?.roi ?? 18.4) >= 0 ? "+" : ""}${s?.roi ?? 18.4}%`, (s?.roi ?? 1) >= 0 ? "text-green" : "text-red-500"]].map(([l, v, c], i) => (
          <Reveal key={l} delay={i * 0.06}><div className="panel p-5" data-testid={`results-stat-${l.toLowerCase().replace(/[^a-z]+/g, "-")}`}><div className="text-sm text-zinc-400">{l}</div><div className={`font-display text-3xl sm:text-4xl font-bold mt-2 ${c}`}>{v}</div></div></Reveal>
        ))}
      </div>

      <div className="grid lg:grid-cols-[1fr_300px] gap-5 mt-5">
        <Reveal className="panel p-5 sm:p-6">
          <div className="flex items-center justify-between"><span className="font-display font-bold text-lg flex items-center gap-2"><TrendingUp className="text-green" size={20} />Accuracy trend</span><span className="text-sm text-zinc-400">Last {trend.length} days</span></div>
          <div className="h-56 mt-4" data-testid="accuracy-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend}>
                <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2edb4b" stopOpacity={0.45} /><stop offset="100%" stopColor="#2edb4b" stopOpacity={0} /></linearGradient></defs>
                <XAxis dataKey="day" stroke="#8a948f" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis domain={[40, 100]} stroke="#8a948f" fontSize={12} tickLine={false} axisLine={false} width={30} />
                <Tooltip contentStyle={{ background: "#0d1310", border: "1px solid #1f2b24", borderRadius: 8 }} />
                <Area type="monotone" dataKey="acc" stroke="#2edb4b" strokeWidth={2.5} fill="url(#g)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Reveal>
        <Reveal className="panel p-6 flex flex-col items-center justify-center text-center">
          <ConfidenceRing value={s?.accuracy ?? 90} size={130} stroke={8} label="30 days" />
          <div className="font-semibold mt-4">Overall Accuracy</div>
          <div className="text-sm text-zinc-400 mt-1">{s ? s.won + s.lost : 251} predictions settled</div>
        </Reveal>
      </div>

      <div className="flex gap-2 mt-10 overflow-x-auto no-scrollbar" data-testid="results-filters">
        {FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => setF(k)} data-testid={`results-filter-${k}`} className={`relative px-5 py-2.5 rounded-full text-sm shrink-0 transition-colors ${f === k ? "text-black font-semibold" : "panel !rounded-full text-zinc-200 hover:text-white"}`}>
            {f === k && <motion.span layoutId="res-pill" className="absolute inset-0 rounded-full bg-[var(--green)]" />}<span className="relative">{l}</span>
          </button>
        ))}
      </div>

      <div className="panel mt-5 overflow-hidden" data-testid="results-table">
        <div className="hidden md:grid grid-cols-[80px_160px_1fr_110px_90px_80px_110px] gap-3 px-5 py-4 text-xs tracking-[0.12em] text-zinc-400 border-b border-white/10">
          <span>DATE</span><span>LEAGUE</span><span className="text-center">MATCH</span><span className="text-center">FINAL</span><span className="text-center">PICK</span><span className="text-center">ODDS</span><span className="text-center">STATUS</span>
        </div>
        {list.map((r, i) => (
          <Link to={`/match/${r.id}`} key={r.id} className="block hover:bg-white/[0.025]">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 15) * 0.03 }} data-testid={`result-row-${r.id}`}
            className="grid grid-cols-[1fr_auto] md:grid-cols-[80px_160px_1fr_110px_90px_80px_110px] items-center gap-3 px-4 md:px-5 py-4 border-b border-white/[0.06] last:border-0 text-sm">
            <span className="hidden md:block text-zinc-400">{r.date?.length === 10 ? dayLabel(r.date) : r.date}</span>
            <span className="flex items-center gap-2"><Flag code={r.flag} />{r.league}<span className="md:hidden text-zinc-400">· {r.date?.length === 10 ? dayLabel(r.date) : r.date}</span></span>
            <span className="col-span-2 md:col-span-1 row-start-2 md:row-start-auto flex items-center gap-2 md:justify-center"><TeamBadge name={r.home} size={24} />{r.home}<span className="text-zinc-400">vs</span>{r.away}</span>
            <span className="hidden md:block text-center font-display font-bold">{r.ft}</span>
            <span className="hidden md:block text-center text-green font-bold">{r.pick}</span>
            <span className="hidden md:block text-center">{Number(r.odds).toFixed(2)}</span>
            <span className={`justify-self-end md:justify-self-center inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${r.status === "won" ? "bg-[var(--green)]/15 text-green" : "bg-red-500/15 text-red-400"}`}>
              {r.status === "won" ? <CheckCircle2 size={14} /> : <XCircle size={14} />}{r.status === "won" ? "Won" : "Lost"}<span className="md:hidden font-normal text-zinc-300">· {r.ft}</span>
            </span>
          </motion.div>
          </Link>
        ))}
        {list.length === 0 && <div className="p-10 text-center text-zinc-400">No results for this filter.</div>}
      </div>
    </div>
  );
}
