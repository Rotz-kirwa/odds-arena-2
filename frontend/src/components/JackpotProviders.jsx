import { ArrowRight, ChevronRight, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { fmtDateTime, useApi } from "../lib/api";
import "./JackpotProviders.css";

export const providers = [
  { id: "sportpesa", name: "SportPesa", logo: "/brand/providers/sportpesa.svg" },
  { id: "betika", name: "Betika", logo: "/brand/providers/betika.png" },
  { id: "mozzart", name: "Mozzart", logo: "/brand/providers/mozzart.svg" },
];

function prizeLabel(prize) {
  return /^\d{4,15}$/.test(prize) ? Number(prize).toLocaleString("en-KE") : prize;
}

export const providerPath = (id) => id ? `/jackpots?provider=${id}` : "/jackpots";
export const providerPreviews = "/jackpots/providers?include_upcoming=true";

const tabColors = {
  sportpesa: "bg-[#1149ac] text-white",
  betika: "bg-[#006438] text-[#ffea36]",
  mozzart: "bg-[#123d91] text-[#ffdf28]",
};

export const ProviderTabs = ({ selected }) => (
  <nav aria-label="Jackpot providers" className="relative grid grid-cols-[0.6fr_1fr_1fr_1fr] sm:flex gap-2">
    {[{ id: "", name: "All" }, ...providers].map(({ id, name }) => (
      <Link key={id} to={providerPath(id)} aria-current={id === selected ? "page" : undefined}
        data-testid={`jackpot-filter-${id || "all"}`}
        className={`rounded-full text-center font-bold py-2.5 sm:px-5 text-xs sm:text-sm border border-white/15 transition hover:brightness-110 ${id
          ? tabColors[id] : selected ? "text-zinc-200" : "text-black bg-[var(--gold)]"} ${id && id === selected
          ? "ring-2 ring-white ring-offset-2 ring-offset-[#050807]" : ""}`}>
        {name}
      </Link>
    ))}
  </nav>
);

export default function JackpotProviders() {
  const { data, loading, error } = useApi(providerPreviews, {});
  return (
    <section className="mt-6" aria-labelledby="jackpot-heading" data-testid="home-jackpots">
      <div className="flex items-center justify-between mb-3 sm:mb-4">
        <h2 id="jackpot-heading" className="flex items-center gap-2.5 font-display text-lg sm:text-2xl font-bold">
          <Trophy size={21} className="text-gold" />Jackpot predictions
        </h2>
        <Link to="/jackpots" className="inline-flex items-center gap-2 text-green text-sm">View all <ArrowRight size={16} /></Link>
      </div>
      <div className="grid md:grid-cols-3 gap-2.5 lg:gap-4">
        {providers.map(({ id, name, logo }) => {
          const ticket = data?.[id];
          return (
            <Link key={id} to={providerPath(id)} data-testid={`home-jackpot-${id}`}
              aria-label={`View ${name} jackpots`}
              className={`jackpot-provider jackpot-provider--${id} group`}>
              <h3 className="jackpot-provider__brand">
                <img src={logo} loading="lazy" decoding="async" fetchPriority="low" alt={name} />
              </h3>
              <div className="min-w-0 py-3">
                {ticket ? <>
                  <p className="text-sm font-bold truncate text-white">{ticket.name}</p>
                  {ticket.prize && <p className="text-base font-display font-bold tabular-nums leading-tight">{prizeLabel(ticket.prize)}</p>}
                  <p className="text-xs text-white/80 mt-1">{ticket.games} {ticket.games === 1 ? "game" : "games"}
                    {ticket.scheduled ? <> · <span className="inline-block">Opens {fmtDateTime(ticket.opens_at)}</span></>
                      : ticket.closes_at && <> · <span className="inline-block">Closes {fmtDateTime(ticket.closes_at)}</span></>}
                  </p>
                </> : <p className="text-sm font-medium text-white/85">
                  {loading ? "Checking tickets…" : error ? "View tickets" : "No open ticket yet"}
                </p>}
              </div>
              <ChevronRight size={18} aria-hidden className="transition-transform group-hover:translate-x-1" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
