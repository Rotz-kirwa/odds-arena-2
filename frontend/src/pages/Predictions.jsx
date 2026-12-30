import { useEffect, useMemo, useState } from "react";
import { useSearchParams, Link, Navigate } from "react-router-dom";
import { useApi, dateTabs, timeOf } from "../lib/api";
import { useMe } from "../lib/me";
import { motion } from "framer-motion";
import { Search, Star, ChevronRight, ChevronDown, Trophy, Crown, Lock } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "../components/ui/dialog";
import { IMG } from "../data/mock";
import { TeamBadge, ConfidenceRing, Reveal } from "../components/Bits";
import { FootballIcon, BasketballIcon } from "../components/SportIcons";
import { TrustBar } from "../components/Layout";

const SPORT_TABS = [["all", "All sports", Trophy], ["football", "Football", FootballIcon],
  ["basketball", "Basketball", BasketballIcon], ["jackpots", "Jackpots", Trophy]];

const Row = ({ m, fav, onFav, i, back }) => (
  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04, duration: 0.45 }} data-testid={`prediction-row-${m.id}`}
    className="relative grid grid-cols-[28px_1fr_auto] md:grid-cols-[28px_140px_1fr_70px_90px_80px_20px] items-center gap-x-3 gap-y-2 px-3 md:px-5 py-4 border-b border-white/[0.06] hover:bg-white/[0.025] transition-colors">
    <button aria-pressed={!!fav} onClick={onFav} data-testid={`fav-btn-${m.id}`} aria-label={"Favourite " + m.home + " vs " + m.away} className="relative z-10 transition-transform active:scale-75"><Star size={18} className={fav ? "fill-[var(--gold)] text-gold" : "text-zinc-400"} /></button>
    <div className="flex items-center gap-2.5 text-sm"><span className="leading-tight">{m.league}</span><span className="md:hidden text-zinc-400 ml-auto">{timeOf(m.kickoff)}</span></div>
    <div className="col-span-3 md:col-span-1 row-start-2 md:row-start-auto grid grid-cols-[1fr_24px_1fr] items-center gap-2 text-[14px]">
      <span className="flex items-center justify-end gap-2 text-right"><span className="leading-tight">{m.home}</span><TeamBadge name={m.home} size={28} /></span>
      <span className="text-zinc-400 text-center text-xs">vs</span>
      <span className="flex items-center gap-2"><TeamBadge name={m.away} size={28} /><span className="leading-tight">{m.away}</span></span>
    </div>
    <span className="hidden md:block text-sm">{timeOf(m.kickoff)}</span>
    <span className="row-start-1 col-start-3 md:row-start-auto md:col-start-auto justify-self-end md:justify-self-center flex md:flex-col items-center gap-2 md:gap-0 bg-[var(--green)]/10 ring-1 ring-[var(--green)]/25 rounded-md px-3 py-1 min-w-[48px]">
      {m.locked ? <span className="flex md:flex-col items-center gap-1 py-1 text-gold" data-testid={`locked-${m.id}`}><Lock size={16} /><span className="text-[11px]">Premium</span></span> : <><span className="font-display text-green font-bold text-lg leading-tight">{m.pick}</span><span className="text-[11px] text-zinc-300 max-w-[90px] truncate">{m.market}</span></>}
    </span>
    <span className="hidden md:flex justify-center">{m.locked ? <span className="text-xs text-zinc-400">Locked</span> : m.probability == null ? "—" : <ConfidenceRing value={Math.round(m.probability)} size={44} />}</span>
    <Link aria-label={m.home + " vs " + m.away} state={{ back }} to={"/match/" + m.id} className="absolute inset-0 flex items-center justify-end pr-3"><ChevronRight size={18} className="hidden md:block text-zinc-400" /></Link>
  </motion.div>
);

const RightRail = ({ stats, picks }) => (
  <aside className="w-full xl:w-[290px] shrink-0 grid sm:grid-cols-2 xl:grid-cols-1 gap-5 content-start" data-testid="predictions-right-rail">
    <div className="panel p-5 text-center">
      <div className="text-left font-display font-bold text-lg">Match accuracy</div>
      <div className="my-4 flex justify-center" data-testid="rail-accuracy">{stats?.accuracy != null ? <ConfidenceRing value={stats.accuracy} size={110} stroke={7} /> : "—"}</div>
      <div className="font-semibold">Overall Accuracy</div><div className="text-green text-sm">Last 30 Days</div>
      <div className="grid grid-cols-3 mt-5 text-center">
        {[["WON", stats?.won ?? "—", "text-green"], ["LOST", stats?.lost ?? "—", "text-red-500"], ["PENDING", stats?.pending ?? "—", "text-gold"]].map(([l, v, c]) => <div key={l}><div className="text-[11px] text-zinc-400">{l}</div><div className={`font-display text-2xl font-bold ${c}`}>{v}</div></div>)}
      </div>
      <Link to="/results" data-testid="view-performance-btn" className="block mt-4 btn-ghost rounded-lg py-2.5 text-sm">View Performance</Link>
    </div>
    <div className="panel p-5">
      <div className="font-display font-bold text-lg mb-3">How we pick</div>
      <ul className="space-y-2 text-sm text-zinc-300" data-testid="rail-how-we-pick">
        <li>Football picks come from FootyStats data, refreshed every 4 hours.</li>
        <li>Automated football estimates meet a minimum threshold of 70%.</li>
        <li>Basketball and jackpots are set by our analysts.</li>
      </ul>
    </div>
    <div className="panel p-5">
      <div className="flex justify-between items-center mb-3"><span className="font-display font-bold text-lg">Top picks for this date</span><a href="#fixtures" className="text-green text-sm">View all</a></div>
      {!picks.length && <p className="text-sm text-zinc-400">No ranked picks available.</p>}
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

function FavouriteList({ storageKey, ...props }) {
  const [ids, setIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { return {}; }
  });
  const [warning, setWarning] = useState(false);
  const toggle = id => {
    const next = { ...ids };
    if (next[id]) delete next[id]; else next[id] = true;
    setIds(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { setWarning(true); }
  };
  return <>{warning && <p role="alert">Favourites are only available in this tab.</p>}<Fixtures {...props} ids={ids} toggle={toggle} /></>;
}

export default function PredictionsPage() {
  const { me } = useMe();
  const key = "oa:favourites:" + (me?.user_id || "guest");
  return <FavouriteList key={key} storageKey={key} me={me} />;
}

function Fixtures({ ids, toggle, me }) {
  const [params, setParams] = useSearchParams();
  const tabs = useMemo(dateTabs, []);
  const sport = params.get("sport") || "all";
  const day = params.get("date") || tabs[1].iso;
  const league = params.get("league") || "";
  const q = params.get("q") || "";
  const saved = params.has("saved");
  const order = params.get("sort") || "time";
  const [limit, setLimit] = useState(12);
  const change = (values, replace = false) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([k, v]) => v ? next.set(k, v) : next.delete(k));
    setLimit(12);
    setParams(next, { replace });
  };
  const { data, loading, error, reload } = useApi("/predictions?" + new URLSearchParams({ sport, date: day }), null, [me?.sports?.join()]);
  const { data: stats } = useApi("/stats", null);
  useEffect(() => {
    if (!loading && data?.date === day && !params.has("date") && data.next_date) {
      const next = new URLSearchParams(params);
      next.set("date", data.next_date);
      next.set("jump", "1");
      setParams(next, { replace: true });
    }
  }, [data, day, loading, params, setParams]);
  if (sport === "jackpots") return <Navigate replace to="/jackpots" />;
  const all = data?.items || [];
  const leagues = [...new Set(all.map(m => m.league))].sort();
  const ranked = (a, b) => (b.probability ?? -1) - (a.probability ?? -1);
  const rows = all.filter(m => (!saved || ids[m.id]) && (!league || m.league === league) &&
    [m.home, m.away, m.league].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  if (order === "confidence") rows.sort(ranked);
  if (order === "league") rows.sort((a, b) => a.league.localeCompare(b.league));
  const picks = rows.filter(m => m.probability != null).sort(ranked).slice(0, 3);
  const selectDay = date => change({ date, league: "", jump: "" });
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 pb-24" data-testid="predictions-page">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div><h1 className="font-display text-3xl md:text-5xl font-black">Match <span className="text-green">predictions</span></h1>
          <p className="mt-2 text-sm text-zinc-300">Fixtures grouped by Nairobi date · Kick-off in your local time</p></div>
        <div className="flex gap-4 text-sm text-green">
          <Link to="/results">Results history</Link>
          <Dialog><DialogTrigger>How it works</DialogTrigger>
            <DialogContent><DialogTitle>Reading a pick</DialogTitle>
              <DialogDescription>1 means home win, X means draw and 2 means away win. A double chance covers two outcomes. O and U mean over or under the goal line. GG means both teams score and NG means at least one does not. Percentages are estimates. Open a match for its source.</DialogDescription>
            </DialogContent>
          </Dialog>
        </div>
      </div>
      <div className="flex flex-col xl:flex-row gap-6">
        <div className="flex-1 min-w-0">
          <div className="panel p-3 sm:p-5 mb-5 space-y-4">
            <div className="flex flex-wrap gap-2">{SPORT_TABS.map(([key, label, Icon]) => {
              const content = <><Icon size={17} /> {label} {data?.counts?.[key] != null && "(" + data.counts[key] + ")"}</>;
              return key === "jackpots" ? <Link key={key} className="oa-chip" to="/jackpots">{content}</Link> :
                <button key={key} className="oa-chip" aria-pressed={key === sport} data-testid={"sport-tab-" + key} onClick={() => change({ sport: key, league: "" })}>{content}</button>;
            })}</div>
            <div className="flex gap-1 overflow-auto pb-1">{tabs.map((t, i) =>
              <button key={t.iso} className="oa-date" data-testid={"date-tab-" + i} aria-pressed={day === t.iso} onClick={() => selectDay(t.iso)}>{t.name}<span className="block text-xs mt-1">{t.label}</span></button>)}</div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative grow min-w-0"><Search className="absolute left-3 top-3 text-zinc-400" size={18}/>
                <input id="fixture-search" autoFocus={params.has("search")} className="oa-filter w-full !pl-10" aria-label="Search fixtures" placeholder="Team or league" value={q} onChange={e => change({ q: e.target.value }, true)} /></label>
              <input className="oa-filter" type="date" aria-label="Match date" value={day} onChange={e => selectDay(e.target.value)} />
              <select className="oa-filter" aria-label="League" value={league} onChange={e => change({ league: e.target.value })}><option value="">All leagues</option>{leagues.map(l => <option key={l}>{l}</option>)}</select>
              <select className="oa-filter" aria-label="Sort matches" value={order} onChange={e => change({ sort: e.target.value })}><option value="time">Start time</option><option value="confidence">Top picks</option><option value="league">League</option></select>
              <button className="oa-chip" aria-pressed={saved} onClick={() => change({ saved: saved ? "" : "1" })}><Star size={17}/>Favourites</button>
            </div>
          </div>
          {params.has("jump") && <p role="status" className="mb-4 text-sm text-zinc-300">No matches today. Showing the next available date, {day}.</p>}
          <div id="fixtures" className="panel">
            {loading ? <p className="p-8" role="status">Loading matches…</p> : error ? <button className="p-6 text-green" onClick={reload}>{error} · Retry</button> :
              !rows.length ? <div className="p-8 text-center text-zinc-300" data-testid="predictions-empty">No matches for this selection.
                {data?.next_date && <button className="block mx-auto mt-3 text-green" onClick={() => selectDay(data.next_date)}>See {data.next_date} →</button>}
                <button className="block mx-auto mt-3 text-green" onClick={() => setParams({ date: tabs[1].iso })}>Reset filters</button></div> :
              rows.slice(0, limit).map((m, i) => <Row key={m.id} m={m} i={i} back={"/predictions?" + params} fav={ids[m.id]} onFav={() => toggle(m.id)} />)}
            {!loading && rows.length > limit && <button className="mx-auto flex p-4 text-green" onClick={() => setLimit(limit + 12)}>Load more matches <ChevronDown /></button>}
          </div>
        </div>
        <RightRail stats={stats} picks={picks} />
      </div>
      <Reveal><TrustBar /></Reveal>
    </div>
  );
}
