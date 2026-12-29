import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { useApi, dateTabs, timeOf } from "../lib/api";
import { useMe } from "../lib/me";
import { motion } from "framer-motion";
import { PlayCircle, CalendarDays, Star, ChevronRight, ChevronDown, LayoutGrid, Trophy, Flame, History, Crown, Lock } from "lucide-react";
import { IMG } from "../data/mock";
import { Flag, TeamBadge, ConfidenceRing, Reveal } from "../components/Bits";
import { FootballIcon, BasketballIcon } from "../components/SportIcons";
import { TrustBar } from "../components/Layout";
import { ShieldCheck, Zap, Award, Headphones } from "lucide-react";

const SPORT_TABS = [["football", "Football", 126, FootballIcon, "#2edb4b"], ["basketball", "Basketball", 48, BasketballIcon, "#ff7a1a"], ["jackpots", "Jackpots", 16, Trophy, "#f6c419"]];

const Sidebar = ({ sport, setSport, all, dayText }) => (
  <aside className="hidden lg:block w-[230px] shrink-0 space-y-6" data-testid="predictions-sidebar">
    <div>
      <div className="text-xs tracking-[0.2em] text-zinc-400 mb-3">PREDICTIONS</div>
      {[[LayoutGrid, "All Predictions", "all"], [FootballIcon, "Football", "football"], [BasketballIcon, "Basketball", "basketball"], [Trophy, "Jackpots", "jackpots"], [Star, "Top Leagues"], [Flame, "Today's Top Picks"], [History, "Predictions History"]].map(([I, l, s]) => {
        const active = s === "all" ? all : !all && s === sport;
        return (
          <button key={l} onClick={() => s && setSport(s === "all" ? null : s)} data-testid={`sidebar-${l.toLowerCase().replace(/[^a-z]+/g, "-")}`}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-[15px] transition-colors ${active ? "bg-[var(--green)]/10 text-green border-l-2 border-[var(--green)]" : "text-zinc-300 hover:bg-white/[0.04] hover:text-white"}`}>
            <I size={19} /> {l}
          </button>
        );
      })}
    </div>
    <div className="border-t border-white/10 pt-5 space-y-4 text-sm">
      <div className="text-xs tracking-[0.2em] text-zinc-400">FILTERS</div>
      {[["Date", dayText], ["Leagues", "All Leagues"], ["Sort By", "Start Time"]].map(([l, v], i) => (
        <div key={l}>
          <div className="text-zinc-200 mb-2">{l}</div>
          <button data-testid={`filter-${l.toLowerCase().replace(" ", "-")}`} className="w-full panel flex items-center justify-between px-3 py-3 text-[13px] hover:border-[var(--green)]/40 transition-colors">{v}<ChevronDown size={16} /></button>
          {i === 0 && (
            <div className="mt-4">
              <div className="text-zinc-200 mb-2">Sports</div>
              <div className="grid grid-cols-4 gap-2">
                {[["All", null], [FootballIcon, "football"], [BasketballIcon, "basketball"], [Trophy, "jackpots"]].map(([I, s], k) => (
                  <button key={k} onClick={() => setSport(s)} data-testid={`filter-sport-${k}`} className={`h-10 rounded-lg flex items-center justify-center transition-colors ${k === 0 ? "bg-[var(--green-deep)] text-black text-xs font-bold" : sport === s ? "bg-white/10 text-green" : "bg-white/[0.04] text-zinc-300 hover:bg-white/10"}`}>
                    {typeof I === "string" ? I : <I size={18} />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
    <div className="panel relative overflow-hidden p-5">
      <img src={IMG.ball} alt="" className="absolute -right-10 -bottom-6 w-40 opacity-40 img-vignette" />
      <div className="relative font-display text-lg font-bold leading-tight">Get 90% Accurate<span className="block text-green">Predictions Daily</span></div>
      <p className="relative text-sm text-zinc-300 mt-3">Join thousands of winners who trust our AI.</p>
      <Link to="/pricing" data-testid="sidebar-upgrade-btn" className="relative mt-4 btn-green rounded-md px-4 py-2 text-sm inline-flex items-center gap-2"><Crown size={15} />Upgrade Now</Link>
    </div>
  </aside>
);

const Row = ({ m, fav, onFav, i, onOpen }) => (
  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.45 }} data-testid={`prediction-row-${m.id}`}
    role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()}
    className="cursor-pointer grid grid-cols-[28px_1fr_auto] md:grid-cols-[28px_140px_1fr_70px_90px_80px_20px] items-center gap-x-3 gap-y-2 px-3 md:px-5 py-4 border-b border-white/[0.06] hover:bg-white/[0.025] transition-colors">
    <button onClick={(e) => { e.stopPropagation(); onFav(); }} data-testid={`fav-btn-${m.id}`} aria-label="Favourite" className="transition-transform active:scale-75"><Star size={18} className={fav ? "fill-[var(--gold)] text-gold" : "text-zinc-400"} /></button>
    <div className="flex items-center gap-2.5 text-sm"><Flag code={m.flag} /><span className="leading-tight">{m.league}</span><span className="md:hidden text-zinc-400 ml-auto">{timeOf(m.kickoff)}</span></div>
    <div className="col-span-3 md:col-span-1 row-start-2 md:row-start-auto grid grid-cols-[1fr_24px_1fr] items-center gap-2 text-[14px]">
      <span className="flex items-center justify-end gap-2 text-right"><span className="leading-tight">{m.home}</span><TeamBadge name={m.home} size={28} /></span>
      <span className="text-zinc-400 text-center text-xs">vs</span>
      <span className="flex items-center gap-2"><TeamBadge name={m.away} size={28} /><span className="leading-tight">{m.away}</span></span>
    </div>
    <span className="hidden md:block text-sm">{timeOf(m.kickoff)}</span>
    <span className="row-start-1 col-start-3 md:row-start-auto md:col-start-auto justify-self-end md:justify-self-center flex md:flex-col items-center gap-2 md:gap-0 bg-[var(--green)]/10 ring-1 ring-[var(--green)]/25 rounded-md px-3 py-1 min-w-[48px]">
      {m.locked ? <span className="flex md:flex-col items-center gap-1 py-1 text-gold" data-testid={`locked-${m.id}`}><Lock size={16} /><span className="text-[11px]">Premium</span></span> : <><span className="font-display text-green font-bold text-lg leading-tight">{m.pick}</span><span className="text-[11px] text-zinc-300 max-w-[90px] truncate">{m.market}</span></>}
    </span>
    <span className="hidden md:flex justify-center">{m.locked ? <span className="text-xs text-zinc-400">70%+</span> : <ConfidenceRing value={Math.round(m.probability || 0)} size={44} />}</span>
    <ChevronRight size={18} className="hidden md:block text-zinc-400" />
  </motion.div>
);

const RightRail = ({ stats, picks }) => (
  <aside className="w-full xl:w-[290px] shrink-0 grid sm:grid-cols-2 xl:grid-cols-1 gap-5 content-start" data-testid="predictions-right-rail">
    <div className="panel p-5 text-center">
      <div className="text-left font-display font-bold text-lg">AI Accuracy</div>
      <div className="my-4 flex justify-center" data-testid="rail-accuracy"><ConfidenceRing value={stats?.accuracy ?? 0} size={110} stroke={7} /></div>
      <div className="font-semibold">Overall Accuracy</div><div className="text-green text-sm">Last 30 Days</div>
      <div className="grid grid-cols-3 mt-5 text-center">
        {[["WON", stats?.won ?? 0, "text-green"], ["LOST", stats?.lost ?? 0, "text-red-500"], ["PENDING", stats?.pending ?? 0, "text-gold"]].map(([l, v, c]) => <div key={l}><div className="text-[11px] text-zinc-400">{l}</div><div className={`font-display text-2xl font-bold ${c}`}>{v}</div></div>)}
      </div>
      <Link to="/results" data-testid="view-performance-btn" className="block mt-4 btn-ghost rounded-lg py-2.5 text-sm">View Performance</Link>
    </div>
    <div className="panel p-5">
      <div className="font-display font-bold text-lg mb-3">How we pick</div>
      <ul className="space-y-2 text-sm text-zinc-300" data-testid="rail-how-we-pick">
        <li>Football picks come from FootyStats data, refreshed every 4 hours.</li>
        <li>Only markets with a probability of 70% or more are published.</li>
        <li>Basketball and jackpots are set by our analysts.</li>
      </ul>
    </div>
    <div className="panel p-5">
      <div className="flex justify-between items-center mb-3"><span className="font-display font-bold text-lg">Today's Top Picks</span><span className="text-green text-sm">View All</span></div>
      {picks.map((m, i) => (
        <Link to={`/match/${m.id}`} key={m.id} data-testid={`top-pick-${i}`} className="hover:bg-white/[0.03] flex items-center gap-3 py-2.5 text-xs border-b border-white/5 last:border-0">
          <span className="text-zinc-400 w-3">{i + 1}</span><TeamBadge name={m.home} size={24} />
          <div className="flex-1 leading-tight"><div className="text-[13px]">{m.home} vs {m.away}</div><div className="text-zinc-400">{timeOf(m.kickoff)}</div></div>
          {m.locked ? <Lock size={14} className="text-gold" /> : <><span className="text-green font-bold text-base">{m.pick}</span><span className="text-green w-10 text-right">{Math.round(m.probability)}%</span></>}
        </Link>
      ))}
    </div>
    <div className="panel relative overflow-hidden p-5">
      <img src={IMG.lock} alt="" className="absolute -right-8 top-4 w-36 opacity-70 img-vignette" />
      <div className="relative font-display font-bold text-lg">Unlock Premium Predictions</div>
      <p className="relative text-sm text-zinc-300 mt-3 max-w-[170px]">Get access to high-value jackpots and exclusive tips.</p>
      <Link to="/pricing" data-testid="rail-upgrade-btn" className="relative mt-5 btn-green rounded-md px-5 py-2.5 text-sm inline-flex items-center gap-2"><Crown size={15} />Upgrade Now</Link>
    </div>
  </aside>
);

export default function PredictionsPage() {
  const [params, setParams] = useSearchParams();
  const navTo = useNavigate();
  const { me } = useMe();
  const sport = params.get("sport") === "basketball" ? "basketball" : "football";
  const setSport = (s) => (s === "jackpots" ? navTo("/jackpots") : setParams(s ? { sport: s } : {}));
  const nav = useNavigate();
  const tabs = useMemo(dateTabs, []);
  const [day, setDay] = useState(1);
  const [favs, setFavs] = useState({});
  const [count, setCount] = useState(8);
  const fallback = useMemo(() => ({ items: [], counts: null }), []);
  const { data, loading } = useApi(`/predictions?sport=${sport}&date=${tabs[day].iso}`, fallback, [me?.sports?.join()]);
  const { data: stats } = useApi("/stats", null);
  const rows = Array.isArray(data?.items) ? data.items : [];
  const nextIdx = data?.next_date ? tabs.findIndex((t) => t.iso === data.next_date) : -1;
  const jumped = useRef(false);
  useEffect(() => {
    if (!loading && !jumped.current && day === 1 && rows.length === 0 && nextIdx > 1) { jumped.current = true; setDay(nextIdx); }
  }, [loading, rows.length, nextIdx, day]);
  const picks = rows.filter((r) => !r.locked).sort((a, b) => b.probability - a.probability).slice(0, 3);

  return (
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 sm:pt-10 pb-6 md:pb-28" data-testid="predictions-page">
      <div className="flex flex-col xl:flex-row gap-7">
        <div className="flex gap-7 flex-1 min-w-0">
          <Sidebar sport={sport} setSport={setSport} all={!params.get("sport")} dayText={`${tabs[day].name}, ${tabs[day].label}`} />
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-4">
              <div>
                <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="font-display text-2xl sm:text-4xl font-bold">All Predictions</motion.h1>
                <p className="text-zinc-300 mt-2">AI-powered predictions for today's top matches.</p>
              </div>
              <button data-testid="how-it-works-btn" className="panel px-4 py-2.5 text-sm flex items-center gap-2 hover:border-[var(--green)]/40 transition-colors shrink-0"><PlayCircle size={17} /><span className="hidden sm:inline">How It Works</span></button>
            </div>

            <div className="panel mt-6 flex items-stretch overflow-x-auto no-scrollbar" data-testid="date-tabs">
              {tabs.map(({ name: d, label: n }, i) => (
                <button key={d} onClick={() => { setDay(i); setCount(8); }} data-testid={`date-tab-${i}`} className={`relative px-5 py-4 text-center shrink-0 flex-1 min-w-[92px] transition-colors ${day === i ? "text-green" : "text-zinc-200 hover:text-white"}`}>
                  <div className="text-[15px]">{d}</div><div className={`text-sm ${day === i ? "text-green" : "text-zinc-400"}`}>{n}</div>
                  {day === i && <motion.span layoutId="date-underline" className="absolute bottom-0 left-4 right-4 h-[2px] bg-[var(--green)]" />}
                </button>
              ))}
              <button data-testid="date-calendar-btn" className="px-5 border-l border-white/10 text-zinc-300 shrink-0"><CalendarDays size={20} /></button>
            </div>

            <div className="flex gap-2 mt-5 overflow-x-auto no-scrollbar" data-testid="sport-tabs">
              {SPORT_TABS.map(([k, l, n, I, c]) => (
                <button key={k} onClick={() => { setSport(k); setCount(8); }} data-testid={`sport-tab-${k}`} className={`relative flex items-center gap-2.5 px-6 py-3.5 rounded-t-xl text-[15px] shrink-0 transition-colors ${sport === k ? "bg-[var(--green)]/10 text-green" : "panel !rounded-b-none text-zinc-200 hover:text-white"}`}>
                  <I size={19} color={c} /> {l} <span className="text-zinc-400">({data?.counts?.[k] ?? n})</span>
                  {sport === k && <motion.span layoutId="sport-underline" className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--green)]" />}
                </button>
              ))}
            </div>

            <div className="panel !rounded-tl-none overflow-hidden" data-testid="predictions-table">
              <div className="hidden md:grid grid-cols-[28px_140px_1fr_70px_90px_80px_20px] gap-x-3 px-5 py-4 text-xs tracking-[0.12em] text-zinc-400 border-b border-white/10">
                <span /><span>LEAGUE</span><span className="text-center">MATCH</span><span>TIME</span><span className="text-center">PREDICTION</span><span className="text-center">CONFIDENCE</span><span />
              </div>
              {loading && <div className="p-10 text-center text-zinc-400" data-testid="predictions-loading">Loading matches…</div>}
              {!loading && rows.length === 0 && <div className="p-10 text-center text-zinc-400" data-testid="predictions-empty">No published predictions for this day yet. Only picks with a 70%+ probability are published.{nextIdx > -1 && <div className="mt-4"><button data-testid="predictions-next-day-btn" onClick={() => setDay(nextIdx)} className="btn-green rounded-lg px-5 py-2.5 text-sm font-semibold">See {tabs[nextIdx].name}'s tips</button></div>}</div>}
              {!loading && rows.slice(0, count).map((m, i) => <Row key={m.id} m={m} i={i} onOpen={() => nav(`/match/${m.id}`)} fav={!!favs[m.id]} onFav={() => setFavs((f) => ({ ...f, [m.id]: !f[m.id] }))} />)}
              <div className="p-4 flex justify-center">
                <button data-testid="load-more-btn" disabled={count >= rows.length} onClick={() => setCount((c) => c + 4)} className="btn-ghost rounded-lg px-16 sm:px-24 py-3 text-sm flex items-center gap-2 disabled:opacity-40">{count >= rows.length ? "All matches loaded" : "Load More Matches"} <ChevronDown size={15} /></button>
              </div>
            </div>
          </div>
        </div>
        <RightRail stats={stats} picks={picks} />
      </div>
      <Reveal className="mt-8"><TrustBar items={[[ShieldCheck, "90% Accuracy", "Proven AI track record"], [Zap, "Instant Delivery", "Predictions delivered daily"], [Award, "Expert Analysis", "AI + Expert insights"], [Headphones, "24/7 Support", "We're here to help"], [Lock, "Secure Payments", "100% safe & secure"]]} /></Reveal>
    </div>
  );
}
