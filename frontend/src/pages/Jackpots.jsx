import { motion } from "framer-motion";
import { ArrowRight, Clock, Trophy, Lock, Crown } from "lucide-react";
import { CheckoutLink } from "../components/Checkout";
import { Link, useSearchParams } from "react-router-dom";
import { IMG } from "../data/mock";
import { useApi, fmtDateTime } from "../lib/api";
import { Reveal, TeamBadge, SectionEyebrow } from "../components/Bits";
import { useMe } from "../lib/me";
import { providers, ProviderTabs, providerPath, providerPreviews } from "../components/JackpotProviders";
import DeepAnalysis from "../components/DeepAnalysis";

const providerNames = Object.fromEntries(providers.map(({ id, name }) => [id, name]));
const OUT = { won: "text-green", lost: "text-red-400", void: "text-zinc-400" };

const doubleChance = { "1X": "Home win or draw", X2: "Draw or away win", "12": "Either team wins" };

const PickInsight = ({ fixture }) => {
  const meaning = Object.hasOwn(doubleChance, fixture.pick) && doubleChance[fixture.pick];
  const selection = { "1": fixture.home, X: "Draw", "2": fixture.away }[fixture.pick];
  const priced = Number.isFinite(fixture.odds) && fixture.odds > 1;
  if (!meaning && !selection && !priced && !fixture.insight) return null;
  return (
    <div className="col-start-2 col-span-2 min-w-0 border-l-2 border-green/40 pl-3 text-xs sm:text-sm leading-relaxed">
      {(meaning || selection || priced) && <div className="font-semibold text-green">
        {meaning ? `Double chance · ${meaning}` : selection || fixture.pick}
        {priced && <span className="text-gold tabular-nums"> · Odds {fixture.odds.toFixed(2)}</span>}
      </div>}
      {fixture.insight && <p className="text-zinc-300 whitespace-pre-line break-words">
        <span className="font-semibold text-white">Why this pick? </span>{fixture.insight}
      </p>}
    </div>
  );
};

export const Ticket = ({ jp, showAnalysis = false }) => (
  <Reveal className="panel overflow-hidden" data-testid={`jackpot-${jp.id}`}>
    <div className="relative p-5 sm:p-8 border-b border-white/10 overflow-hidden">
      <img src={IMG.trophy} alt="" className="absolute right-0 top-0 h-full w-1/2 object-cover img-fade-l opacity-40" />
      <div className="relative">
        <div className="flex items-center gap-2 text-sm text-gold"><Trophy size={16} />{providerNames[jp.provider] && <span className="font-bold">{providerNames[jp.provider]} ·</span>}{jp.fixtures.length} Games{jp.tier === "free" && <span className="ml-2 text-green">Free</span>}</div>
        <h2 className="font-display text-2xl sm:text-4xl font-black mt-2">{jp.name}</h2>
        {jp.prize && <div className="font-display text-xl sm:text-3xl font-bold mt-2 text-gold">{jp.prize}</div>}
        {jp.scheduled ? <div className="flex items-center gap-2 mt-3 text-sm font-semibold text-green"><Clock size={15} />Picks open {fmtDateTime(jp.opens_at)}</div>
          : jp.closes_at && <div className="flex items-center gap-2 mt-3 text-sm text-zinc-300"><Clock size={15} />{Date.parse(jp.closes_at) > Date.now() ? "Closes" : "Closed"} {fmtDateTime(jp.closes_at)}</div>}
        {jp.result_summary && <div className="mt-2 text-sm text-green">{jp.result_summary}</div>}
      </div>
    </div>
    <div className="divide-y divide-white/[0.06]">
      {jp.fixtures.map((f, i) => (
        <div key={i} className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 sm:px-6 py-3" data-testid={`jackpot-${jp.id}-row-${i}`}>
          <span className="text-xs text-zinc-400">{i + 1}</span>
          <div className="min-w-0 text-[13px] sm:text-sm">
            <div className="flex items-center gap-2">
              <TeamBadge name={f.home} size={22} />
              <span className="min-w-0 break-words">{f.home}</span>
              <span className="text-zinc-400 text-xs">vs</span>
              <span className="min-w-0 break-words">{f.away}</span>
            </div>
            {f.outcome && f.outcome !== "pending" && <span className="text-xs text-zinc-300">{f.outcome}</span>}
            {f.ft && <div className="text-xs text-zinc-400 mt-0.5">FT {f.ft}</div>}
          </div>
          {jp.locked ? <Lock size={16} className="text-gold" /> : <span className={`min-w-[44px] text-center rounded-md px-2 py-1.5 text-sm font-bold bg-[var(--gold)]/15 ${OUT[f.outcome] || "text-gold"}`}>{f.pick}</span>}
          {!jp.locked && <PickInsight fixture={f} />}
        </div>
      ))}
    </div>
    {showAnalysis && !jp.locked && <div className="border-t border-white/10"><DeepAnalysis path={`/jackpots/${jp.id}/ai`} /></div>}
    {!jp.scheduled && jp.locked && (!jp.closes_at || Date.parse(jp.closes_at) > Date.now()) && <div className="p-5 text-center border-t border-white/10"><CheckoutLink choice="jackpots" data-testid={`jackpot-${jp.id}-unlock`} className="btn-green rounded-lg px-6 py-3 inline-flex items-center gap-2"><Crown size={16} />Unlock jackpot picks</CheckoutLink></div>}
  </Reveal>
);

function EmptyTickets({ category }) {
  const { data } = useApi(category ? providerPreviews : null, {});
  return (
    <div className="space-y-3" data-testid="jackpots-empty">
      <p className="text-zinc-400">No {category ? category.name + " " : ""}jackpot tickets published right now.</p>
      {providers.filter(({ id }) => id !== category?.id && data[id]).map(({ id, name }) => (
        <Link key={id} to={providerPath(id)} className="panel block p-4 hover:border-green-500">
          <span className="block text-sm text-zinc-300">{name} · {data[id].games} games</span>
          <span className="block font-bold mt-1">{data[id].name}</span>
          {data[id].prize && <span className="block font-bold text-gold">{data[id].prize}</span>}
          <span className="block mt-2 font-semibold text-green">View {name} matches →</span>
        </Link>
      ))}
    </div>
  );
}

function JackpotBanner({ scheduledOnly }) {
  const { loaded, me } = useMe();
  if (!loaded || me?.sports?.includes("jackpots")) return null;
  return (
    <Reveal className="panel mt-8 flex flex-col md:flex-row md:items-center justify-between gap-5 p-5 sm:p-8 bg-gradient-to-r from-green-500/10 to-transparent">
      <div>
        <h2 className="font-display text-lg sm:text-2xl font-bold">One pass for all three jackpots</h2>
        <p className="mt-1 text-sm sm:text-base text-zinc-300">
          Get SportPesa, Betika and Mozzart picks and match analysis.
        </p>
        {scheduledOnly && <p className="mt-2 text-sm text-gold">Scheduled picks are available only after their opening time.</p>}
      </div>
      <CheckoutLink choice="jackpots" data-testid="jackpot-unlock-all"
        className="btn-green rounded-lg px-3 sm:px-8 py-3.5 text-base sm:text-lg inline-flex items-center justify-center gap-2 shrink-0">
        Unlock all the jackpots <ArrowRight size={20} aria-hidden />
      </CheckoutLink>
    </Reveal>
  );
}

export default function JackpotsPage() {
  const [params] = useSearchParams();
  const category = providers.find(({ id }) => id === params.get("provider"));
  const path = providerPath(category?.id) + (category ? "&" : "?") + "include_upcoming=true";
  const { data, loading, error, reload } = useApi(path, []);
  const list = Array.isArray(data) ? data : [];
  return (
    <div data-testid="jackpots-page" className="pb-6 md:pb-24">
      <section className="relative overflow-hidden grain">
        <motion.img initial={{ scale: 1.1, opacity: 0 }} animate={{ scale: 1, opacity: 0.7 }} transition={{ duration: 1.6 }} src={IMG.trophy} alt="Golden trophy" className="absolute right-0 top-0 h-full w-full sm:w-[55%] object-cover img-fade-l" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050807] via-[#050807]/80 sm:via-[#050807]/40 to-transparent" />
        <div className="relative max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-24">
          <SectionEyebrow>Jackpot Predictions</SectionEyebrow>
          <h1 className="font-display font-black uppercase text-[34px] sm:text-6xl lg:text-7xl tracking-tight leading-[0.95] mt-4 sm:mt-5">{category ? <>{category.name} <span className="text-gold">jackpots</span></> : <>Big odds.<br />Bigger <span className="text-gold">jackpots.</span></>}</h1>
          <p className="text-zinc-200 mt-6 max-w-md text-[15px] sm:text-lg">Jackpot tickets built and checked by our analysts for each round.</p>
        </div>
      </section>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 mb-5">
        <ProviderTabs selected={category?.id || ""} />
      </div>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 grid lg:grid-cols-2 gap-6 items-start">
        {loading && <p className="text-zinc-400">Loading jackpots…</p>}
        {error && <button onClick={reload}>Could not load tickets. Retry</button>}
        {!error && !loading && list.length === 0 && <EmptyTickets category={category} />}
        {list.map((j) => <Ticket key={j.id} jp={j} showAnalysis />)}
      </div>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10">
        <JackpotBanner scheduledOnly={list.length > 0 && list.every(j => j.scheduled)} />
      </div>
    </div>
  );
}
