import { useEffect, useState } from "react";
import { useSearchParams, Link, Navigate } from "react-router-dom";
import { useApi, dateTabs, dayLabel, leaguePreview, predictionSources, timeOf } from "../lib/api";
import { useMe } from "../lib/me";
import { Search, Star, ChevronRight, ChevronDown, Trophy, Lock, SlidersHorizontal, ChartNoAxesColumn, CircleHelp, History, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "../components/ui/dialog";
import { IMG } from "../data/mock";
import { LeagueBadge, Matchup, ConfidenceRing, Reveal } from "../components/Bits";
import { FootballIcon, BasketballIcon } from "../components/SportIcons";
import BasketballTicket from "../components/BasketballTicket";
import { CheckoutLink } from "../components/Checkout";
import { TrustBar } from "../components/Layout";

const SPORTS = [["football", "Football", FootballIcon], ["basketball", "Basketball", BasketballIcon]];
const rank = (a, b) => (b.probability ?? -1) - (a.probability ?? -1);
const metricNames = { "BTTS potential": "Both score", "Over 2.5 potential": "Over 2.5", "Average goals potential": "Avg. goals" };

function Highlights({ match, first }) {
  const [open, setOpen] = useState(first);
  const metrics = match.source === "footystats" ? match.highlights.map(line => line.split(": ")).filter(([name]) => metricNames[name]) : [];
  return <>
    <button className="flex gap-1.5 items-center min-h-11 text-zinc-200 hover:text-[var(--green)]" aria-expanded={open} onClick={() => setOpen(!open)}>
      <ChartNoAxesColumn size={16} className="text-green" />Highlights<ChevronDown size={15} className={open ? "rotate-180" : ""}/>
    </button>
    {open && <div className="order-last w-full pb-4" data-testid={"highlights-" + match.id}>
      {metrics.length ? <dl className="flex bg-black/25 rounded-lg py-2.5 divide-x divide-white/10">
        {metrics.map(([name, value]) => <div className="flex-1 text-center" key={name}>
          <dt className="text-[11px] sm:text-xs text-zinc-400">{metricNames[name]}</dt>
          <dd className="mt-0.5 font-display font-bold text-base">{value}</dd>
        </div>)}
      </dl> : <ul className="text-zinc-300 space-y-1.5 font-normal">{match.highlights.slice(0, 3).map((h, i) => <li key={i}>{h}</li>)}</ul>}
    </div>}
  </>;
}

function Row({ m, fav, onFav, first, back, upcoming }) {
  const link = { to: "/match/" + m.id, state: { back } };
  return <article data-testid={"prediction-row-" + m.id} className="panel px-3.5 sm:px-5 hover:border-white/20 transition-colors">
    <div className="flex items-center gap-2.5 border-b border-white/[.07] py-1.5 text-xs sm:text-sm">
      <LeagueBadge logo={m.league_logo} size={34} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-tight text-zinc-100">{m.league}</div>
        <div className="text-[11px] text-zinc-400">{predictionSources[m.source]}</div>
      </div>
      <time dateTime={m.kickoff} className="shrink-0 text-right font-semibold tabular-nums text-white">
        {upcoming && <span className="block text-xs text-zinc-400">{dayLabel(m.kickoff)}</span>}{timeOf(m.kickoff)}
      </time>
      <button aria-pressed={!!fav} onClick={onFav} data-testid={"fav-btn-" + m.id} aria-label={"Favourite " + m.home + " vs " + m.away} className="shrink-0 grid place-items-center h-11 w-10 -mr-2">
        <Star size={18} className={fav ? "fill-[var(--gold)] text-gold" : "text-zinc-400 hover:text-gold"} />
      </button>
    </div>
    <Link {...link} aria-label={m.home + " vs " + m.away} className="block py-4 sm:py-5">
      <Matchup match={m} size={40} className="text-sm sm:text-lg font-bold" />
      {!m.locked && <div className="mt-4 flex items-center justify-between gap-3 rounded-lg px-3 py-2 bg-[var(--green)]/[0.06]">
        <div className="min-w-0">
          <div className="text-xs text-zinc-300">{m.recent_form ? "Last 10 per team" : m.market}</div>
          <strong className="text-sm sm:text-base text-green">{m.label || m.pick}</strong>
        </div>
        {m.odds > 1 && <span className="ml-auto text-zinc-300 text-xs whitespace-nowrap">Odds {Number(m.odds).toFixed(2)}</span>}
        {m.probability != null && <span className="shrink-0">
          <span className="hidden sm:block"><ConfidenceRing value={m.probability} size={48} /></span>
          <span className="sm:hidden text-green text-xl font-display font-bold">{m.probability}%</span>
        </span>}
      </div>}
    </Link>
    <div className="flex flex-wrap items-center border-t border-white/[.07] font-semibold text-xs sm:text-sm">
      {m.locked ? <>
        <span className="flex items-center gap-1.5 text-gold text-sm sm:text-base font-bold" data-testid={"locked-" + m.id}>
          <Lock size={24} strokeWidth={2.4} aria-hidden />Premium
        </span>
        <CheckoutLink choice={m.sport} className="unlock-picks ml-auto flex items-center min-h-12 pl-2 text-green font-bold min-[360px]:text-sm sm:text-base">
          <span className="inline-flex items-center gap-0.5">Unlock all today’s picks<ChevronRight size={17} aria-hidden /></span>
        </CheckoutLink>
      </> : <>
        {m.highlights?.length > 0 && <Highlights match={m} first={first}/>}
        <Link {...link} className="flex items-center ml-auto gap-1 min-h-11 text-green hover:underline">Full analysis<ChevronRight size={15}/></Link>
      </>}
    </div>
  </article>;
}

function TopPicks({ picks, sport, back }) {
  return <aside data-testid="predictions-right-rail" className="hidden lg:block">
    <div className="panel overflow-hidden">
      <div className="relative px-5 py-6 bg-black">
        <img alt="" src={sport === "football" ? IMG.ball : IMG.bball} className="absolute right-0 top-0 w-36 h-full object-cover img-vignette"/>
        <h2 className="relative font-display text-2xl font-extrabold">Top picks</h2>
        <p className="relative text-xs text-zinc-300 mt-1">Ranked by published percentage</p>
      </div>
      {picks.map((m, i) => <Link key={m.id} data-testid={"top-pick-" + i} to={"/match/" + m.id} state={{ back }}
        className="block p-4 border-t border-white/10 hover:bg-white/5">
        <div className="flex items-center justify-between mb-3 text-xs text-zinc-400">
          <span>0{i + 1} · {dayLabel(m.kickoff)}</span>
          <span className="text-green font-display text-base font-bold">{m.probability}%</span>
        </div>
        <Matchup match={m} size={28} className="text-[13px] font-semibold" />
        <div className="mt-3 text-center text-xs text-zinc-300">{m.label || m.pick}{m.recent_form && " · Last 10 per team"}</div>
      </Link>)}
      <Link to="/results" data-testid="view-performance-btn" className="flex justify-between items-center px-5 py-4 border-t border-white/10 text-green text-sm font-semibold">Results history<ChevronRight size={16}/></Link>
    </div>
    <p className="text-zinc-400 text-xs leading-relaxed p-4">Percentages are pre-match estimates. Open a match to see how the pick was calculated.</p>
  </aside>;
}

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
  const tabs = dateTabs();
  const sport = params.get("sport") === "basketball" ? "basketball" : "football";
  const upcoming = sport === "football" && !params.get("date");
  const day = upcoming ? "" : params.get("date") || tabs[1].iso;
  const league = params.get("league") || "";
  const q = params.get("q") || "";
  const saved = params.has("saved");
  const defaultOrder = upcoming ? "preview" : "time";
  const order = params.get("sort") || defaultOrder;
  const [limit, setLimit] = useState(12);
  const [filters, setFilters] = useState(false);
  const change = (values, replace = false) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([k, v]) => v ? next.set(k, v) : next.delete(k));
    setLimit(12);
    setParams(next, { replace });
  };
  const fullCalendar = upcoming && params.get("calendar") === "all";
  const query = upcoming ? { sport, upcoming: "true", ...(!fullCalendar && { days_ahead: "2" }) } : { sport, date: day };
  const { data, loading, error, reload } = useApi("/predictions?" + new URLSearchParams(query), null, [me?.sports?.join()]);
  const jumping = !upcoming && !params.has("date") && data?.date === day && !!data?.next_date;
  useEffect(() => {
    if (jumping) {
      const next = new URLSearchParams(params);
      next.set("date", data.next_date);
      next.set("jump", "1");
      setParams(next, { replace: true });
    }
  }, [data, jumping, params, setParams]);
  if (params.get("sport") === "jackpots") return <Navigate replace to="/jackpots" />;
  const all = (data?.items || []).filter(m => m.sport === sport);
  const leagues = [...new Set(all.map(m => m.league))].sort();
  const matches = all.filter(m => (!saved || ids[m.id]) && (!league || m.league === league) &&
    [m.home, m.away, m.league, m.country].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  const rows = order === "preview" ? leaguePreview(matches) : matches;
  if (order === "confidence") rows.sort(rank);
  if (order === "league") rows.sort((a, b) => a.league.localeCompare(b.league));
  const picks = rows.filter(m => !m.locked && m.probability != null).sort(rank).slice(0, 3);
  const selectDay = date => change({ date, calendar: "", league: "", jump: "", sort: order === "preview" ? "" : params.get("sort") });
  const back = "/predictions?" + params;
  const filtered = !!(q || league || saved);
  const clear = () => change({ q: "", league: "", saved: "", sort: "" });
  const busy = loading || jumping;
  const firstOpen = rows.find(m => !m.locked && m.highlights?.length);
  return (
    <div className="max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-10 pt-5 sm:pt-9 pb-20" data-testid="predictions-page">
      <div className="flex justify-between items-center gap-1 mb-4 sm:mb-6">
        <h1 className="font-display text-[clamp(1.25rem,6.6vw,2.5rem)] font-black tracking-tight">Match <span className="text-green">predictions</span></h1>
        <div className="flex gap-1 sm:gap-4 text-sm text-zinc-300">
          <Link to="/results" aria-label="Results history" className="flex items-center gap-2 hover:text-[var(--green)] p-2"><History size={19}/><span className="hidden sm:inline">Results history</span></Link>
          <Dialog><DialogTrigger aria-label="How it works" className="flex items-center gap-2 hover:text-[var(--green)] p-2"><CircleHelp size={19}/><span className="hidden sm:inline">How it works</span></DialogTrigger>
            <DialogContent><DialogTitle>Reading a pick</DialogTitle>
              <DialogDescription>Green dots mark days with published picks. Dates follow Nairobi time and kick-off times use your device’s clock. Select a star to save a match on this device.</DialogDescription>
              <p className="text-sm text-zinc-200">{sport === "football" ? "Football picks use FootyStats pre-match data or ESPN three-way odds with the bookmaker margin removed. 1 means home win, X means draw and 2 means away win. A double chance covers two outcomes. Over and under refer to total goals." : "Basketball estimates use moneyline odds from ESPN with the bookmaker margin removed. 1 means a home win and 2 means an away win."}</p>
              {sport === "football" && <p className="text-sm text-zinc-300">Upcoming covers today and the next two days. Each day starts with one match per league. Use Filters to sort by kick-off. “Last 10 per team” shows the average frequency of the pick in each team’s ten most recent games.</p>}
              <p className="text-sm text-zinc-400">Each match shows its source. Percentages are estimates and outcomes can differ.</p>
            </DialogContent>
          </Dialog>
        </div>
      </div>
      <div className={picks.length ? "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] gap-6" : ""}>
        <div className="min-w-0">
          <nav aria-label="Prediction sports" className="flex gap-1 sm:gap-5 border-b border-white/10 mb-3 text-[13px] sm:text-base font-bold">
            {SPORTS.map(([key, label, Icon]) => <button key={key} className="flex-1 sm:flex-none flex items-center justify-center gap-1 sm:gap-2 min-h-11 sm:px-4 text-zinc-400 hover:text-white border-b-2 border-transparent aria-pressed:text-[var(--green)] aria-pressed:border-[var(--green)]"
              aria-pressed={key === sport} data-testid={"sport-tab-" + key} onClick={() => { setLimit(12); setFilters(false); setParams({ sport: key }); }}>
              <Icon size={18}/>{label}
            </button>)}
            <Link to="/jackpots" className="flex-1 sm:flex-none sm:px-4 flex items-center justify-center gap-1 sm:gap-2 text-zinc-400 hover:text-white"><Trophy size={16} className="text-gold"/>Jackpots</Link>
          </nav>
          {sport === "football" && (
            <div className="flex gap-2 items-center mb-3">
              <button className="oa-chip shrink-0" aria-pressed={upcoming && !fullCalendar} data-testid="upcoming-football"
                onClick={() => selectDay("")}>Upcoming</button>
              <select className="oa-filter flex-1 min-w-0" aria-label="League" value={league}
                onChange={e => change({ league: e.target.value })}>
                <option value="">All leagues{leagues.length ? ` (${leagues.length})` : ""}</option>
                {leagues.map(l => <option key={l}>{l}</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-7 gap-1 mb-3" aria-label="Match days">
            {tabs.map((t, i) => {
              const available = data?.available_dates?.includes(t.iso);
              return <button key={t.iso} data-testid={"date-tab-" + i} aria-pressed={day === t.iso} onClick={() => selectDay(t.iso)}
                aria-label={t.name + " " + t.label + (available ? ", predictions available" : "")}
                className="group flex flex-col items-center rounded-xl pt-2 pb-1.5 text-zinc-400 hover:bg-white/5 aria-pressed:bg-[var(--green)] aria-pressed:text-black">
                <span className="text-xs font-medium"><span className="sm:hidden">{["Yest", "Today", "Tmrw"][i] || t.name}</span><span className="hidden sm:inline">{t.name}</span></span>
                <span className="font-display text-base font-bold text-white group-aria-pressed:text-black">{t.label.slice(0, 2)}<span className="hidden sm:inline">{t.label.slice(2)}</span></span>
                <span className={"w-1.5 h-1.5 rounded-full mt-1 " + (available ? "bg-[var(--green)] group-aria-pressed:bg-black" : "")}/>
              </button>;
            })}
          </div>
          {sport === "basketball" && !busy && !error && !filtered && <BasketballTicket ticket={data?.ticket} day={day} updated={data?.updated} />}
          <div className="flex items-center gap-2">
            <label className="relative grow min-w-0"><Search className="absolute left-3 top-3 text-zinc-400" size={18}/>
                <input id="fixture-search" type="search" autoFocus={params.has("search")} className="oa-filter w-full !pl-10" aria-label="Search fixtures" placeholder="Team, league or country" value={q} onChange={e => change({ q: e.target.value }, true)} /></label>
            <button className="oa-chip shrink-0" aria-expanded={filters} aria-controls="more-filters" aria-label="Filters" onClick={() => setFilters(!filters)}><SlidersHorizontal size={17} className={filters || league || order !== "time" ? "text-green" : ""}/><span className="hidden sm:inline">Filters</span></button>
            <button className="oa-chip shrink-0" aria-label="Favourites" aria-pressed={saved} onClick={() => change({ saved: saved ? "" : "1" })}><Star size={17} fill={saved ? "currentColor" : "none"}/><span className="hidden sm:inline">Favourites</span></button>
          </div>
          <div id="more-filters" hidden={!filters}>
            <div className={`grid gap-2 mt-2 ${sport === "football" ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
              <input className="oa-filter" type="date" aria-label="Match date" value={day} onChange={e => selectDay(e.target.value)} />
              {sport !== "football" && <select className="oa-filter" aria-label="League" value={league} onChange={e => change({ league: e.target.value })}><option value="">All leagues</option>{leagues.map(l => <option key={l}>{l}</option>)}</select>}
              <select className="oa-filter" aria-label="Sort matches" value={order} onChange={e => change({ sort: e.target.value })}>{upcoming && <option value="preview">One per league first</option>}<option value="time">Kick-off time</option><option value="confidence">Top picks</option><option value="league">League</option></select>
            </div>
          </div>
          <div className="flex items-center justify-between gap-1 py-4 text-xs sm:text-sm">
            <h2 className="font-semibold">{upcoming ? "Upcoming matches" : <>{params.has("jump") && <span className="text-green">Next available · </span>}{dayLabel(day)} {day.slice(0, 4)}</>}</h2>
            {filtered || order !== defaultOrder ? <button onClick={clear} className="flex items-center gap-1 text-green">Clear filters<X size={14}/></button> :
              !busy && !error && <span className="text-zinc-400">{rows.length} {rows.length === 1 ? "match" : "matches"} · Local time</span>}
          </div>
          {upcoming && <div className="flex justify-between items-center gap-2 text-xs text-zinc-300 mb-3">
            <span>{fullCalendar ? "All upcoming dates" : "Today and the next 2 days"}</span>
            <button type="button" className="text-green font-semibold py-1" onClick={() => change({ calendar: fullCalendar ? "" : "all", league: "" })}>
              {fullCalendar ? "Show next 3 days" : "Full calendar"}
            </button>
          </div>}
          <div id="fixtures" className={busy ? "space-y-3 min-h-[70svh]" : "space-y-3"} aria-busy={busy}>
            {busy ? <p className="panel p-8" role="status">Loading {sport} predictions…</p> :
              error ? <div role="alert" className="panel p-6 text-center">Couldn’t load predictions. <button className="text-green" onClick={reload}>Retry</button></div> :
              !rows.length ? <div className="panel p-8 text-center text-zinc-300 text-sm" data-testid="predictions-empty">
                {filtered ? <><p>{saved ? "No favourites match this selection." : "No matches fit your filters."}</p><button className="mt-4 btn-ghost px-5 py-2 rounded-lg" onClick={clear}>Show all matches</button></> :
                  <><p>{upcoming ? "No upcoming football picks published yet." : `No ${sport} picks published for ${dayLabel(day)}.`}</p>
                    {data?.next_date ? <button className="mt-4 btn-green px-5 py-2 rounded-lg" onClick={() => selectDay(data.next_date)}>See picks for {dayLabel(data.next_date)} →</button> :
                      <button className="mt-4 text-green" onClick={() => params.has("date") ? setParams({ sport }) : reload()}>{params.has("date") ? "Find upcoming picks" : "Refresh predictions"}</button>}</>}
              </div> :
              rows.slice(0, limit).map(m => <Row key={m.id} m={m} upcoming={upcoming} first={m === firstOpen} back={back} fav={ids[m.id]} onFav={() => toggle(m.id)} />)}
            {!busy && rows.length > limit && <button className="mx-auto flex p-4 text-green" onClick={() => setLimit(limit + 12)}>Load more matches <ChevronDown /></button>}
          </div>
        </div>
        {!!picks.length && <TopPicks sport={sport} picks={picks} back={back}/>}
      </div>
      <Reveal><TrustBar /></Reveal>
    </div>
  );
}
