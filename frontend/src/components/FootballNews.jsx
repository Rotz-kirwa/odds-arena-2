import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Search } from "lucide-react";
import { ReadMore } from "./BlogStory";
import { IMG } from "../data/mock";
import { api } from "../lib/api";

const dateLabel = day => new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", {
  timeZone: "Africa/Nairobi", day: "numeric", month: "short",
});
const clock = iso => new Date(iso).toLocaleTimeString("en-GB", {
  timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit",
});

// Football365 sends a cropped WordPress thumbnail in its RSS feed.
function StoryPhoto({ image, lead }) {
  const original = image?.startsWith("https://d2x51gyc4ptf2q.cloudfront.net/")
    ? image.replace(/-150x150(?=\.(?:jpe?g|png|webp)$)/i, "")
    : image;
  const [src, setSrc] = useState(original || IMG.ball);
  return (
    <div className="aspect-video overflow-hidden bg-zinc-900">
      <img src={src} alt="" width="1600" height="900" loading={lead ? "eager" : "lazy"}
        className="w-full h-full rounded-none object-cover motion-safe:transition-transform duration-500 motion-safe:group-hover:scale-[1.03]"
        referrerPolicy="no-referrer" onError={() => setSrc(src === original && original !== image ? image : IMG.ball)} />
    </div>
  );
}

function Story({ story, lead }) {
  return (
    <article data-testid="news-story" className={lead ? "col-span-full border-b border-white/15 pb-7 lg:pb-9" : ""}>
      <a href={story.url} target="_blank" rel="noopener noreferrer"
        className={`group grid gap-4 focus-visible:outline-green-400 outline-offset-4 ${lead ? "lg:grid-cols-[1.4fr_1fr] lg:gap-8 xl:gap-10 lg:items-center" : ""}`}>
        <StoryPhoto key={story.image} image={story.image} lead={lead} />
        <div className="min-w-0 text-green">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px]">
            <span className="font-bold uppercase tracking-wider">{story.source}</span>
            <time className="text-zinc-400 border-l border-white/25 pl-3" dateTime={story.published}>
              {dateLabel(story.day)} · {clock(story.published)} EAT
            </time>
          </div>
          <h2 className={`font-display font-bold tracking-tight mt-2 [overflow-wrap:anywhere] ${lead ? "text-[26px] sm:text-4xl lg:text-[clamp(1.875rem,2.6vw,2.5rem)] leading-[1.12] sm:mt-3" : "text-[21px] xl:text-2xl leading-tight"}`}>{story.title}</h2>
          {story.preview && <p className={`text-zinc-300 leading-relaxed ${lead ? "mt-3 text-base" : "mt-2 text-[15px] line-clamp-2"}`}>{story.preview}</p>}
          <ReadMore publisher={story.source} />
        </div>
      </a>
    </article>
  );
}

const PAGE_SIZE = 6;

export default function FootballNews() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["blog", "news"],
    queryFn: async ({ signal }) => (await api.get("/blog/news", { signal })).data,
    refetchInterval: 5 * 60 * 1000,
    retry: 2,
  });
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(1 + PAGE_SIZE);
  const today = data?.dates?.[0];
  const day = data?.dates?.includes(selected) ? selected : null;
  const search = query.trim().toLowerCase();
  const visible = (data?.stories || []).filter(s => (!day || s.day === day) &&
    (!search || [s.source, s.title, s.preview].some(value => value?.toLowerCase().includes(search))));
  return <section aria-label="Football news" data-testid="blog-news">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <h1 className="font-display font-black uppercase text-[clamp(1.875rem,7vw,2.25rem)] sm:text-4xl lg:text-[52px] leading-none tracking-tight">
        Football <span className="text-green">News</span>
      </h1>
      <label className="flex gap-2.5 items-center border border-white/20 rounded-md px-3.5 h-11 sm:w-64 lg:w-80 focus-within:border-green-400">
        <Search className="text-zinc-400" size={18} aria-hidden />
        <input className="bg-transparent sm:text-sm min-w-0 flex-1 outline-none" aria-label="Search football news" type="search" value={query}
          placeholder="Search clubs or players" onChange={e => { setQuery(e.target.value); setLimit(1 + PAGE_SIZE); }} />
      </label>
    </div>
    {!today ? <div className="mt-6">
      {isLoading ? <p role="status" className="text-zinc-400">Loading the latest stories…</p> :
        <button className="text-green" onClick={() => refetch()}>Couldn’t load football news. Try again</button>}
    </div> : <>
      <div className="mt-2 sm:mt-4 lg:flex lg:justify-between lg:items-center lg:border-b lg:border-white/15 mb-4 lg:mb-6">
        <div className="flex justify-between sm:justify-start gap-0.5 sm:gap-7 overflow-x-auto no-scrollbar border-b border-white/15 lg:border-0" role="group" aria-label="News archive">
          {[null, ...data.dates].map(d => (
            <button key={d || "latest"} aria-pressed={d === day} data-testid={"news-day-" + (d || "latest")}
              onClick={() => { setSelected(d); setLimit(1 + PAGE_SIZE); }}
              className={`shrink-0 py-3 text-xs min-[375px]:text-[13px] sm:text-[15px] font-semibold border-b-[3px] ${day === d ? "text-green border-[var(--green)]" : "border-transparent text-zinc-300 hover:text-white"}`}>
              {!d ? "Latest" : d === today ? "Today" : dateLabel(d)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 justify-between items-center mt-3 lg:mt-0 text-xs sm:text-sm text-zinc-400">
          <span aria-live="polite">{visible.length} {visible.length === 1 ? "article" : "articles"}</span>
          <span className="hidden lg:inline" aria-hidden>·</span>
          <span>Updated {new Date(data.updated).toLocaleDateString("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short" })} · {clock(data.updated)} EAT</span>
        </div>
      </div>
      {(isError || data.partial) && <p role="status" className="text-sm text-amber-200 mb-4">Some publishers couldn’t refresh. Showing available articles.</p>}
      {visible.length ? <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-7 lg:gap-y-9">
        {visible.slice(0, limit).map((story, i) => <Story key={story.url} story={story} lead={i === 0} />)}
      </div> : <div className="panel p-6 text-zinc-300">
        {search ? "No articles matched your search." : "No articles have been published for this date yet."}
        <button className="block mt-3 text-green" onClick={() => { setQuery(""); setSelected(null); setLimit(1 + PAGE_SIZE); }}>See latest stories</button>
      </div>}
      {limit < visible.length && <button className="flex gap-2 items-center mx-auto mt-6 border border-red-500 text-[#ff5252] hover:bg-red-500/10 focus-visible:outline-red-400 px-5 py-3 rounded-full text-base font-display font-black"
        onClick={() => setLimit(n => n + PAGE_SIZE)}>More stories <ChevronDown size={16} aria-hidden /></button>}
    </>}
  </section>;
}
