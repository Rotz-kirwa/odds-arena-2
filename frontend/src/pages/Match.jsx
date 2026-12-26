import { useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Sparkles, Clock, AlertTriangle } from "lucide-react";
import { useApi, dayLabel } from "../lib/api";
import { TeamBadge, Flag, ConfidenceRing, Reveal } from "../components/Bits";

const FORM_C = { W: "bg-[var(--green)] text-black", D: "bg-zinc-500 text-black", L: "bg-red-500 text-white" };

const Form = ({ team, form }) => (
  <div className="flex items-center justify-between gap-3 py-3" data-testid={`form-${team.replace(/\s+/g, "-").toLowerCase()}`}>
    <span className="flex items-center gap-3 min-w-0"><TeamBadge name={team} size={30} /><span className="truncate">{team}</span></span>
    <span className="flex gap-1.5">{(form || []).map((r, i) => <span key={i} className={`w-7 h-7 rounded-md text-xs font-bold flex items-center justify-center ${FORM_C[r]}`}>{r}</span>)}</span>
  </div>
);

const Analysis = ({ id }) => {
  const { data, loading, error } = useApi(`/matches/${id}/analysis`, null);
  return (
    <Reveal className="panel p-6 sm:p-8 relative overflow-hidden" data-testid="ai-analysis">
      <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-[var(--green)]/10 blur-3xl" />
      <div className="relative flex items-center gap-2 font-display text-xl font-bold"><Sparkles className="text-green" size={20} />AI reasoning</div>
      {loading && (
        <div className="relative mt-5 space-y-3" data-testid="ai-analysis-loading">
          <p className="text-sm text-zinc-400">Our AI is studying this match…</p>
          {[100, 92, 96, 70].map((w, i) => <div key={i} className="h-3 rounded bg-white/[0.06] animate-pulse" style={{ width: `${w}%` }} />)}
        </div>
      )}
      {error && <p className="relative mt-5 text-sm text-red-400 flex items-center gap-2" data-testid="ai-analysis-error"><AlertTriangle size={16} />{error}</p>}
      {data?.text && <div className="relative mt-5 space-y-4 text-zinc-200 leading-relaxed" data-testid="ai-analysis-text">{data.text.split(/\n+/).map((p, i) => <motion.p key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.12 }}>{p}</motion.p>)}</div>}
    </Reveal>
  );
};

export default function MatchPage() {
  const { id } = useParams();
  const { data: m, loading, error } = useApi(`/matches/${id}`, null);
  if (loading) return <div className="max-w-[1100px] mx-auto px-4 py-20 text-zinc-400" data-testid="match-loading">Loading match…</div>;
  if (!m) return <div className="max-w-[1100px] mx-auto px-4 py-20" data-testid="match-error"><p className="text-zinc-300">{error || "Match not found"}</p><Link to="/predictions" className="text-green mt-4 inline-block">← Back to predictions</Link></div>;
  const settled = m.status === "won" || m.status === "lost";
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-6 md:pt-8 pb-6 md:pb-28" data-testid="match-page">
      <Link to={`/predictions?sport=${m.sport}`} data-testid="match-back-link" className="inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-green"><ArrowLeft size={16} />All predictions</Link>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="panel mt-5 p-5 sm:p-10 relative overflow-hidden grain" data-testid="match-header">
        <div className="flex items-center justify-center gap-2 text-sm text-zinc-300"><Flag code={m.flag} />{m.league}<span className="text-zinc-500">·</span><Clock size={14} />{dayLabel(m.date)}, {m.time}</div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-4 mt-6 sm:mt-8">
          <div className="flex flex-col items-center gap-3 text-center"><TeamBadge name={m.home} size={60} /><span className="font-display text-base sm:text-2xl font-bold">{m.home}</span></div>
          <div className="text-center">
            {settled ? <div className="font-display text-3xl sm:text-5xl font-black" data-testid="match-final-score">{m.ft}</div> : <div className="font-display text-2xl sm:text-4xl font-black text-zinc-500">VS</div>}
            <div className="text-xs text-zinc-400 mt-1">{settled ? "Full time" : "Upcoming"}</div>
          </div>
          <div className="flex flex-col items-center gap-3 text-center"><TeamBadge name={m.away} size={60} /><span className="font-display text-base sm:text-2xl font-bold">{m.away}</span></div>
        </div>
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mt-7 sm:mt-10">
          <div className="rounded-xl bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 p-4 text-center" data-testid="match-pick"><div className="text-xs text-zinc-300">AI PICK</div><div className="font-display text-2xl sm:text-3xl font-bold text-green mt-1">{m.pick}</div><div className="text-xs text-zinc-300">Score {m.score}</div></div>
          <div className="rounded-xl bg-white/[0.04] p-4 flex flex-col items-center justify-center" data-testid="match-confidence"><ConfidenceRing value={m.conf} size={64} stroke={5} /><div className="text-xs text-zinc-300 mt-1">Confidence</div></div>
          <div className="rounded-xl bg-white/[0.04] p-4 text-center" data-testid="match-odds"><div className="text-xs text-zinc-300">ODDS</div><div className="font-display text-2xl sm:text-3xl font-bold mt-1">{Number(m.odds).toFixed(2)}</div>{settled && <div className={`text-xs font-semibold mt-1 ${m.status === "won" ? "text-green" : "text-red-400"}`}>{m.status === "won" ? "Won" : "Lost"}</div>}</div>
        </div>
      </motion.div>

      <div className="grid md:grid-cols-2 gap-5 mt-5">
        <Reveal className="panel p-6" data-testid="match-form"><div className="font-display text-xl font-bold mb-2">Recent form</div><p className="text-xs text-zinc-400 mb-2">Last 5 games, newest first</p><Form team={m.home} form={m.form_home} /><Form team={m.away} form={m.form_away} /></Reveal>
        <Reveal className="panel p-6" data-testid="match-h2h">
          <div className="font-display text-xl font-bold mb-3">Head-to-head</div>
          {[...(m.h2h || [])].sort((a, b) => b.date.localeCompare(a.date)).map((h, i) => (
            <div key={i} className="grid grid-cols-[70px_1fr_auto_1fr] items-center gap-2 py-2.5 border-b border-white/[0.06] last:border-0 text-sm">
              <span className="text-zinc-400 text-xs">{dayLabel(h.date)}</span><span className="text-right truncate">{h.home}</span>
              <span className="font-display font-bold px-2 py-0.5 rounded bg-white/[0.06]">{h.score}</span><span className="truncate">{h.away}</span>
            </div>
          ))}
        </Reveal>
      </div>
      <div className="mt-5"><Analysis id={m.id} /></div>
      <p className="text-xs text-zinc-400 mt-6">Predictions are estimates, not guarantees. Please bet responsibly. 18+</p>
    </div>
  );
}
