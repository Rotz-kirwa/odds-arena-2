import { useParams, Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Clock, Lock, Crown, ListChecks } from "lucide-react";
import { useApi, fmtDateTime } from "../lib/api";
import { useMe } from "../lib/me";
import { LeagueBadge, TeamBadge, ConfidenceRing, Reveal } from "../components/Bits";
import { CheckoutLink } from "../components/Checkout";
import DeepAnalysis from "../components/DeepAnalysis";

const LockedCard = ({ sport }) => {
  const { signedIn } = useMe();
  return (
    <Reveal className="panel p-6 sm:p-8 text-center" data-testid="match-locked">
      <Lock className="mx-auto text-gold" size={46} strokeWidth={2.3} aria-hidden />
      <div className="font-display text-xl font-bold mt-3">Premium prediction</div>
      <p className="text-zinc-300 mt-2 text-sm max-w-sm mx-auto">The pick, probability, analysis and highlights unlock with a premium plan.</p>
      <CheckoutLink choice={sport} data-testid="match-unlock-btn" className="mt-5 btn-green rounded-lg px-6 py-3 inline-flex items-center gap-2"><Crown size={16} />{signedIn ? "Unlock with M-Pesa" : "Sign in to unlock"}</CheckoutLink>
    </Reveal>
  );
};

export default function MatchPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const { data: m, loading, error } = useApi(`/predictions/${id}`, null);
  if (loading) return <div className="max-w-[1100px] mx-auto px-4 py-20 text-zinc-400" data-testid="match-loading">Loading match…</div>;
  if (!m) return <div className="max-w-[1100px] mx-auto px-4 py-20" data-testid="match-error"><p className="text-zinc-300">{error || "Prediction not found"}</p><Link to="/predictions" className="text-green mt-4 inline-block">← Back to predictions</Link></div>;
  const settled = m.result === "won" || m.result === "lost";
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-6 md:pt-8 pb-6 md:pb-28" data-testid="match-page">
      <Link to={state?.back || `/predictions?sport=${m.sport}&date=${m.date}`} data-testid="match-back-link" className="inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-green"><ArrowLeft size={16} />All predictions</Link>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="panel mt-5 p-5 sm:p-10" data-testid="match-header">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-zinc-300">
          <div className="flex items-center gap-2 font-semibold text-white"><LeagueBadge logo={m.league_logo} size={36} />{m.league}</div>
          <div className="flex items-center gap-1.5"><Clock size={14} />{fmtDateTime(m.kickoff)}</div>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-4 mt-6 sm:mt-8">
          <div className="flex flex-col items-center gap-3 text-center"><TeamBadge name={m.home} logo={m.home_logo} size={72} /><span className="font-display text-base sm:text-2xl font-bold">{m.home}</span></div>
          <div className="text-center">{settled ? <div className="font-display text-3xl sm:text-5xl font-black" data-testid="match-final-score">{m.ft}</div> : <div className="font-display text-2xl sm:text-4xl font-black text-zinc-500">VS</div>}<div className="text-xs text-zinc-400 mt-1">{settled ? "Full time" : "Upcoming"}</div></div>
          <div className="flex flex-col items-center gap-3 text-center"><TeamBadge name={m.away} logo={m.away_logo} size={72} /><span className="font-display text-base sm:text-2xl font-bold">{m.away}</span></div>
        </div>
        {!m.locked && (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mt-7 sm:mt-10">
            <div className="rounded-xl bg-[var(--green)]/10 ring-1 ring-[var(--green)]/30 p-3 sm:p-4 text-center" data-testid="match-pick"><div className="text-xs text-zinc-300">{m.market}</div><div className="font-display text-2xl sm:text-3xl font-bold text-green mt-1">{m.pick}</div><div className="text-xs text-zinc-300">{m.label}</div></div>
            <div className="rounded-xl bg-white/[0.04] p-3 sm:p-4 flex flex-col items-center justify-center" data-testid="match-confidence">{m.probability == null ? "—" : <ConfidenceRing value={Math.round(m.probability)} size={64} stroke={5} />}<div className="text-xs text-zinc-300 text-center mt-1">{m.recent_form ? "Last 10 per team" : "Probability"}</div></div>
            <div className="rounded-xl bg-white/[0.04] p-3 sm:p-4 text-center" data-testid="match-odds"><div className="text-xs text-zinc-300">ODDS</div><div className="font-display text-2xl sm:text-3xl font-bold mt-1">{m.odds ? Number(m.odds).toFixed(2) : "—"}</div>{settled && <div className={`text-xs font-semibold mt-1 ${m.result === "won" ? "text-green" : "text-red-400"}`}>{m.result === "won" ? "Won" : "Lost"}</div>}</div>
          </div>
        )}
      </motion.div>
      {m.locked ? <div className="mt-5"><LockedCard sport={m.sport} /></div> : (
        <>
          <div className="grid md:grid-cols-2 gap-5 mt-5">
            <Reveal className="panel p-5 sm:p-6" data-testid="match-analysis"><div className="font-display text-xl font-bold mb-3">Analysis</div><p className="text-zinc-200 leading-relaxed">{m.analysis || "—"}</p>{m.source === "manual" && <p className="text-xs text-zinc-400">Analyst selection</p>}{m.basis && <p className="text-xs text-zinc-400 mt-4">Probability source: {m.basis}</p>}</Reveal>
            <Reveal className="panel p-5 sm:p-6" data-testid="match-highlights">
              <div className="font-display text-xl font-bold mb-3 flex items-center gap-2"><ListChecks className="text-green" size={20} />Highlights</div>
              <ul className="space-y-2 text-sm text-zinc-200">{(m.highlights || []).map((h, i) => <li key={i} className="flex gap-2"><span className="text-green">•</span>{h}</li>)}</ul>
              {m.alternatives?.length > 0 && <div className="mt-4 text-xs text-zinc-400">Other qualifying markets: {m.alternatives.map((a) => `${a.label} (${a.probability}%)`).join(", ")}</div>}
            </Reveal>
          </div>
          <div className="panel mt-5"><DeepAnalysis key={m.id} path={`/predictions/${m.id}/ai`} /></div>
        </>
      )}
      <p className="text-xs text-zinc-400 mt-6">Predictions are estimates, not guarantees. Please bet responsibly. 18+</p>
    </div>
  );
}
