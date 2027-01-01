import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, Trophy } from "lucide-react";
import { fmtDateTime } from "../lib/api";
import { Matchup } from "./Bits";
import { CheckoutLink } from "./Checkout";

const outcomes = { won: "text-green", lost: "text-red-400", void: "text-zinc-400", pending: "text-gold" };

function Leg({ leg }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-zinc-400">
        <span>{leg.league} · {fmtDateTime(leg.kickoff)}</span>
        <strong className={"capitalize " + outcomes[leg.result]}>{leg.ft && `FT ${leg.ft} · `}{leg.result}</strong>
      </div>
      <Matchup match={leg} size={28} className="mt-3 font-semibold" />
      <div className="mt-2 flex justify-center items-center gap-3 font-bold tabular-nums">
        <span className="text-green">{leg.probability}%</span>
        <span className="text-xs text-zinc-300">{leg.odds.toFixed(2)} odds</span>
      </div>
      <details className="group mt-2">
        <summary className="cursor-pointer list-none flex items-center justify-between gap-2 py-1 text-green font-semibold">
          {leg.label}
          <span className="inline-flex items-center text-xs text-zinc-200 shrink-0">Insight<ChevronDown size={15} className="group-open:rotate-180" /></span>
        </summary>
        <div className="mt-1 text-zinc-300 leading-relaxed">
          <p>{leg.analysis}</p>
          {leg.highlights.slice(1).map(line => <p key={line} className="mt-1 text-xs">{line}</p>)}
        </div>
      </details>
    </li>
  );
}

export default function BasketballTicket({ ticket, day, updated, archive = false }) {
  const finished = ticket && ticket.result !== "pending";
  const closed = ticket && Date.parse(ticket.closes_at) <= Date.now();
  return (
    <section data-testid="basketball-ticket" className="mb-4 overflow-hidden rounded-2xl border border-orange-300/20 bg-gradient-to-br from-[#21190e] via-[#111510] to-[#0b110e] p-4 sm:p-5 text-sm">
      <div className="flex justify-between items-center gap-3">
        <div>
          <div className="flex gap-2 items-center text-gold text-xs font-bold tracking-wider uppercase">
            <Trophy size={16} /> Basketball jackpot
          </div>
          <h2 className="mt-1 font-display font-bold text-lg">
            {ticket ? `${ticket.count} picks · ${ticket.date}` : "Daily target · 3.00+ odds"}
          </h2>
        </div>
        {ticket && <div className="text-right">
          <div className="text-2xl font-bold tabular-nums">{ticket.odds.toFixed(2)}</div>
          <span className="text-xs text-zinc-300">Combined odds</span>
        </div>}
      </div>
      {!ticket ? <>
        <p className="mt-2 text-zinc-300">No ticket published for {day}. Each pick needs an estimated win chance of at least 80%. We skip the day if the combined odds fall short.</p>
        {updated && <p className="mt-2 text-xs text-zinc-400">ESPN · Last checked {fmtDateTime(updated)} · Every 30 minutes</p>}
      </> : <>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-1 rounded-lg bg-black/30 px-3 py-2">
          <span>Estimated chance of all picks winning <strong>{ticket.estimate}%</strong></span>
          <strong className={"capitalize " + outcomes[ticket.result]}>{finished ? ticket.result : closed ? "Awaiting finals" : "Open"}</strong>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          {ticket.book} via ESPN · {fmtDateTime(ticket.created_at)}. Each pick starts at 80% or higher. The combined estimate assumes independent games. No guarantee.
        </p>
        {finished && ticket.settled_odds !== ticket.odds &&
          <p className="mt-2 text-sm">Final odds after void games · {ticket.settled_odds.toFixed(2)}</p>}
        {ticket.locked ? closed ?
          <p className="mt-3 text-zinc-300">Picks and final scores will be public once all games are settled.</p>
          : <CheckoutLink choice="jackpots" className="mt-4 inline-flex items-center justify-center gap-1 btn-green rounded-lg px-4 py-3">
            Unlock jackpot picks <ChevronRight size={16} />
          </CheckoutLink>
          : <ol className="divide-y divide-white/10 mt-2">{ticket.legs.map((leg, i) => <Leg key={i} leg={leg} />)}</ol>}
      </>}
      {ticket && !finished && updated && <p className="mt-3 text-xs text-zinc-400">Last checked {fmtDateTime(updated)}</p>}
      {!archive && <Link to="/results?filter=basketball-jackpots" className="mt-3 flex items-center gap-1 text-green font-semibold">
        View jackpot results <ChevronRight size={15} />
      </Link>}
    </section>
  );
}
