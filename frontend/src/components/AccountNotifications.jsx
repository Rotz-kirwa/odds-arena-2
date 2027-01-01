import { Link } from "react-router-dom";
import { ArrowRight, Bell, BookOpen, CheckCheck, CircleCheck } from "lucide-react";
import { useApi } from "../lib/api";
import { WELCOME_TITLE } from "./WelcomeMessage";

// Older accounts have a saved snapshot of the welcome, including outdated prices.
const welcomeTitles = new Set(["Welcome to Odds Arena", "WELCOME TO ODDSARENA AI!", WELCOME_TITLE]);
const icons = { "daily-football": "⚽", "daily-basketball": "🏀", "daily-jackpot": "🎰", weekly: "🔥", monthly: "👑" };

function WelcomeCard() {
  const { data, loading } = useApi("/packages", []);
  const plans = Array.isArray(data) ? data.filter(p => p.active !== false && p.price > 0) : [];
  return (
    <>
      <div className="relative isolate overflow-hidden rounded-xl bg-[#06100b] border border-white/10 px-4 py-4">
        <img src="/assets/card-football.jpg" alt="" className="absolute -z-10 inset-y-0 right-0 w-[42%] min-[360px]:w-[47%] h-full object-cover [mask-image:linear-gradient(to_right,transparent,black_48%)]" />
        <div className="flex gap-1.5 items-center text-green text-[11px] font-bold tracking-wider uppercase">
          <CircleCheck size={14} aria-hidden /> Account ready
        </div>
        <h3 className="mt-2 text-xl min-[360px]:text-[22px] min-[380px]:text-2xl font-extrabold !leading-[1.1] tracking-tight">
          Welcome to<br />OddsArena <span className="text-green">AI!</span>
        </h3>
      </div>
      <p className="mt-3 text-zinc-300 leading-[1.5]">
        Explore daily picks for football, basketball and jackpots. See the stats and AI analysis behind each pick.
      </p>
      {loading ? <div className="mt-3 h-36 rounded-lg bg-white/5 motion-safe:animate-pulse" role="status" aria-label="Loading plans" /> :
        plans.length > 0 && (
          <div className="mt-4">
            <h4 className="text-[11px] font-bold tracking-[0.12em] uppercase text-zinc-400">Choose your plan</h4>
            <ul className="divide-y divide-white/[0.07] mt-1">
              {plans.map(p => (
                <li key={p.id}>
                  <Link to={"?checkout=plan:" + encodeURIComponent(p.id)} className="py-2 min-h-11 flex gap-1 min-[360px]:gap-2 items-center hover:text-green">
                  <span aria-hidden className="text-base leading-none w-5 text-center shrink-0">{icons[p.slug] || "⚡"}</span>
                  <span className="min-w-0 flex-1 text-[13px] min-[380px]:text-sm font-medium">
                    {p.name === "Jackpot Premium Package" ? "Jackpot Premium" : p.name}
                  </span>
                  <span className="text-xs text-zinc-400 whitespace-nowrap">{p.days === 1 ? "24 hrs" : `${p.days} days`}</span>
                  <span className="min-w-[68px] text-right font-bold tabular-nums whitespace-nowrap">KSh {p.price.toLocaleString("en-KE")}</span>
                  <ArrowRight size={14} className="text-green shrink-0" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      <Link to="/pricing" className="btn-green mt-3 flex min-h-11 scroll-mb-24 items-center justify-center gap-2 rounded-lg text-[15px]">
        View pricing insights <ArrowRight size={17} aria-hidden />
      </Link>
    </>
  );
}

export default function AccountNotifications({ notes, error, loading, retry, mark }) {
  const items = Array.isArray(notes) ? notes : [];
  const unread = items.filter(n => !n.read).length;
  return (
    <section className="panel px-4 pt-4 pb-2 sm:px-5 sm:pt-5 md:col-start-2 md:row-start-1 md:row-span-2 scroll-mb-24" data-testid="account-notifications">
      <h2 className="text-lg font-bold flex items-center gap-2 mb-3">
        <Bell size={18} className="text-green" aria-hidden />Notifications
        {unread > 0 && <span className="ml-auto rounded-full bg-[#2edb4b]/10 px-2.5 py-1 text-green text-xs font-semibold">{unread} unread</span>}
      </h2>
      <div className="divide-y divide-white/10">
        {items.map(n => {
          const welcome = welcomeTitles.has(n.title);
          return (
            <article key={n.id} className="text-sm py-3 first:pt-0 last:pb-0">
              {welcome ? <WelcomeCard /> : <>
                <h3 className="font-semibold">{n.title}</h3>
                <p className="mt-1 text-zinc-400 whitespace-pre-line">{n.body}</p>
              </>}
              <div className="flex items-center justify-between flex-wrap gap-x-2 text-[13px] font-semibold text-zinc-300 mt-1 [&>*]:scroll-mb-24">
                {welcome && <Link to="/welcome" className="inline-flex items-center gap-1.5 min-h-11 hover:text-white"><BookOpen size={15} aria-hidden />Full guide</Link>}
                {!n.read && <button className="inline-flex items-center gap-1.5 min-h-11 hover:text-green" onClick={() => mark(n.id)}>
                  <CheckCheck size={16} aria-hidden />Mark as read
                </button>}
              </div>
            </article>
          );
        })}
      </div>
      {error ? <button className="min-h-11 text-green" onClick={retry}>Retry notifications</button> :
        !items.length && <p className="text-sm text-zinc-400 pb-3">{loading ? "Loading…" : "Nothing yet."}</p>}
    </section>
  );
}
