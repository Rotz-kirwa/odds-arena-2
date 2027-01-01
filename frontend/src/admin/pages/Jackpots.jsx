import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useSearchParams } from "react-router-dom";
import { CalendarClock, Pencil, Plus, Trash2, Trophy } from "lucide-react";
import { useApi, fmtDateTime, toLocalInput } from "../lib/api";
import { Badge, Btn, Card, Empty, Field, Input, PageHead, Select, Sheet, Skeleton, Textarea, useAction } from "../ui";

const providers = [["sportpesa", "SportPesa"], ["betika", "Betika"], ["mozzart", "Mozzart"]];
const providerNames = Object.fromEntries(providers);
const ROW = { home: "", away: "", pick: "", insight: "" };
const blank = { provider: "", name: "", prize: "", opens_at: "", closes_at: "", tier: "premium", status: "draft", result_summary: "", fixtures: [ROW] };
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const duration = (start, end) => {
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60000);
  if (!(minutes > 0)) return "";
  return [[Math.floor(minutes / 1440), "d"], [Math.floor(minutes / 60) % 24, "h"], [minutes % 60, "m"]]
    .filter(([value]) => value).map(([value, unit]) => value + unit).join(" ");
};

function Schedule({ ticket, change, invalid }) {
  const { opens_at: start, closes_at: end } = ticket;
  const preset = hours => {
    const opens_at = start || toLocalInput(new Date());
    change({ opens_at, closes_at: toLocalInput(new Date(Date.parse(opens_at) + hours * 3600000)) });
  };
  return (
    <fieldset className="a-panel p-3.5 space-y-3" aria-label="Jackpot schedule">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><CalendarClock size={17} className="text-[var(--a-green)]" />Ticket duration</h3>
        <span className="text-xs text-zinc-400">{zone}</span>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Opens" className="min-w-0">
          <Input type="datetime-local" value={start} onChange={e => change({ opens_at: e.target.value })} data-testid="je-opens" />
        </Field>
        <Field label="Closes" className="min-w-0">
          <Input type="datetime-local" value={end} min={start || undefined} aria-invalid={invalid}
            onChange={e => change({ closes_at: e.target.value })} data-testid="je-closes" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        {[[24, "24 hours"], [48, "48 hours"], [168, "7 days"]].map(([hours, label]) =>
          <Btn key={hours} type="button" size="sm" tone="ghost" onClick={() => preset(hours)}>{label}</Btn>)}
        {(start || end) && <button className="text-xs text-zinc-300 underline ml-1" type="button" onClick={() => change({ opens_at: "", closes_at: "" })}>Clear</button>}
      </div>
      {invalid ? <p role="alert" className="text-red-300 text-sm">Closing time must be after opening time.</p> :
        <p className="text-xs text-zinc-300" aria-live="polite">{start && end ? `Duration · ${duration(start, end)}`
          : "Blank dates mean the ticket opens on publication and stays open until you close it."}</p>}
    </fieldset>
  );
}
const outcomes = [["1", "Home"], ["X", "Draw"], ["2", "Away"]];

const doubleChance = [["1X", "Home or draw"], ["X2", "Draw or away"], ["12", "Either wins"]];

const PickButtons = ({ choices, label, pick, setRow }) => (
  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={label}>
    {choices.map(([value, meaning]) => (
      <button key={value} type="button" aria-pressed={pick === value} onClick={() => setRow("pick", value)}
        className={`flex flex-col items-center justify-center min-h-11 rounded-lg border py-1 leading-none transition-colors ${pick === value
          ? "bg-[var(--a-green)] text-black border-transparent" : "border-white/15 text-zinc-200 hover:border-green-400/60"}`}>
        <strong>{value}</strong><span className="text-[11px] leading-tight mt-0.5">{meaning}</span>
      </button>
    ))}
  </div>
);

const FixtureRow = ({ r, i, setRow, remove, canRemove }) => (
  <fieldset className="a-panel p-3 space-y-3" data-testid={`je-row-${i}`} aria-label={`Game ${i + 1}`}>
    <div className="flex items-center justify-between text-sm">
      <span className="font-semibold">Game {i + 1}</span>
      {canRemove && <button type="button" onClick={remove} className="text-xs text-red-300 flex items-center gap-1" data-testid={`je-remove-${i}`}><Trash2 size={14} />Remove</button>}
    </div>
    <div className="grid grid-cols-2 gap-2">
      <Field label="Home team">
        <Input required maxLength={80} pattern=".*\S.*" placeholder="Home" value={r.home} onChange={(e) => setRow("home", e.target.value)} data-testid={`je-home-${i}`} />
      </Field>
      <Field label="Away team">
        <Input required maxLength={80} pattern=".*\S.*" placeholder="Away" value={r.away} onChange={(e) => setRow("away", e.target.value)} data-testid={`je-away-${i}`} />
      </Field>
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)_2fr] items-end gap-2">
      <Field label="Outcome">
        <Input required maxLength={6} placeholder="1 / X / 2" value={r.pick} autoComplete="off"
          onChange={(e) => setRow("pick", e.target.value.toUpperCase().replace(/\s/g, ""))}
          className="text-center font-bold !h-11 !px-1" data-testid={`je-pick-${i}`} />
      </Field>
      <PickButtons choices={outcomes} label={`Game ${i + 1} quick picks`} pick={r.pick} setRow={setRow} />
    </div>
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300 mb-1.5">Double chance</div>
      <PickButtons choices={doubleChance} label={`Game ${i + 1} double chance`} pick={r.pick} setRow={setRow} />
    </div>
    <Field label="Pick insight" hint={`Optional · ${r.insight.length}/320`}>
      <Textarea rows={2} maxLength={320} value={r.insight} onChange={(e) => setRow("insight", e.target.value)}
        className="block resize-y" placeholder="What about recent form or the matchup supports this pick?"
        data-testid={`je-insight-${i}`} />
    </Field>
  </fieldset>
);

const ResultRow = ({ r, i, setRow }) => (
  <div className="a-panel p-3 space-y-3">
    <div className="flex justify-between items-center gap-3 text-sm">
      <span>{i + 1}. {r.home} v {r.away}</span><Badge>{r.pick}</Badge>
    </div>
    <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Game ${i + 1} result`}>
      {["won", "lost", "void"].map((value) => (
        <Btn type="button" key={value} className="capitalize" tone={r.outcome === value ? "green" : "ghost"}
          aria-pressed={r.outcome === value} onClick={() => setRow("outcome", r.outcome === value ? "pending" : value)}>
          {value}
        </Btn>
      ))}
    </div>
  </div>
);

const Editor = ({ initial, resultsOnly, onDone }) => {
  const [f, setF] = useState(() => initial.id ? {
    ...blank, ...initial, provider: initial.provider || "",
    opens_at: toLocalInput(initial.opens_at), closes_at: toLocalInput(initial.closes_at),
    fixtures: initial.fixtures.map((row) => ({ ...ROW, ...row })),
  } : { ...blank, provider: initial.provider || "" });
  const { busy, run } = useAction();
  const invalid = Boolean(f.opens_at && f.closes_at && Date.parse(f.closes_at) <= Date.parse(f.opens_at));
  const timestamp = key => f[key] === toLocalInput(initial[key]) ? initial[key] || "" : f[key] ? new Date(f[key]).toISOString() : "";
  const setRow = (i) => (k, v) => setF({ ...f, fixtures: f.fixtures.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const save = async (e) => {
    e.preventDefault();
    if (invalid) return;
    // Keep the original picks and insights when grading an existing ticket.
    const body = {
      provider: f.provider || undefined, name: f.name, prize: f.prize, tier: f.tier, status: f.status, result_summary: f.result_summary,
      opens_at: timestamp("opens_at"), closes_at: timestamp("closes_at"),
      fixtures: f.fixtures.map(({ home, away, pick, insight, league, kickoff, odds, ft, outcome }) => ({
        home: home.trim(), away: away.trim(), pick: pick.trim(), insight: insight.trim() || undefined, league, kickoff, odds, ft, outcome,
      })),
    };
    if (await run(initial.id ? "put" : "post", initial.id ? `/admin/jackpots/${initial.id}` : "/admin/jackpots", body, "Jackpot saved")) onDone(f.provider);
  };
  return (
    <form onSubmit={save} className="space-y-4" data-testid="jackpot-editor">
      {resultsOnly ? <>
        <div>
          <h3 className="font-semibold">{f.name}</h3>
          <p className="text-sm text-zinc-400 mt-1">Mark each pick after the game. Tap a result again to clear it.</p>
        </div>
        <Field label="Result summary" hint="Leave blank to count the results automatically.">
          <Input maxLength={120} value={f.result_summary} placeholder="14/17 correct" onChange={(e) => setF({ ...f, result_summary: e.target.value })} data-testid="je-summary" />
        </Field>
        {f.fixtures.map((r, i) => <ResultRow key={i} r={r} i={i} setRow={setRow(i)} />)}
      </> : <>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Provider">
            <Select required value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })}
              options={[["", "Select provider"], ...providers]} data-testid="je-provider" />
          </Field>
          <Field label="Ticket name"><Input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Weekend jackpot" data-testid="je-name" /></Field>
          <Field label="Prize" className="sm:col-span-2"><Input maxLength={60} value={f.prize} onChange={(e) => setF({ ...f, prize: e.target.value })} placeholder="KSh 25,000,000" data-testid="je-prize" /></Field>
          <Field label="Access"><Select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })} options={[["premium", "Premium"], ["free", "Free"]]} data-testid="je-tier" /></Field>
          <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={["draft", "published", "archived"]} data-testid="je-status" /></Field>
        </div>
        <Schedule ticket={f} change={values => setF({ ...f, ...values })} invalid={invalid} />
        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">Games ({f.fixtures.length})</div>
          {f.fixtures.map((r, i) => <FixtureRow key={i} r={r} i={i} setRow={setRow(i)} canRemove={f.fixtures.length > 1} remove={() => setF({ ...f, fixtures: f.fixtures.filter((_, j) => j !== i) })} />)}
          <Btn type="button" tone="ghost" disabled={f.fixtures.length >= 30} onClick={() => setF({ ...f, fixtures: [...f.fixtures, { ...ROW }] })} data-testid="je-add-row"><Plus size={15} />Add game</Btn>
        </div>
      </>}
      <div className="flex gap-2 sticky bottom-0 bg-[#0a0f0c] py-3"><Btn disabled={busy || invalid} data-testid="je-save">{resultsOnly ? "Save results" : "Save jackpot"}</Btn><Btn type="button" tone="ghost" onClick={() => onDone()} data-testid="je-cancel">Cancel</Btn></div>
    </form>
  );
};

const JackpotCard = ({ j, now, onEdit, onResults, onDelete }) => {
  const done = j.fixtures.filter((x) => x.outcome !== "pending").length;
  const phase = j.status !== "published" ? j.status : Date.parse(j.opens_at) > now ? "scheduled"
    : Date.parse(j.closes_at) <= now ? "closed" : "live";
  const length = duration(j.opens_at, j.closes_at);
  return (
    <div className="a-panel a-panel-hover p-5 flex flex-col" data-testid={`admin-jackpot-${j.id}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="w-10 h-10 rounded-xl grid place-items-center bg-[rgba(246,196,25,0.12)] text-[var(--a-gold)]"><Trophy size={18} /></span>
        <div className="flex gap-1.5"><Badge tone={phase === "scheduled" ? "gold" : undefined}>{phase}</Badge><Badge>{j.tier}</Badge></div>
      </div>
      <div className="text-xs mt-4 font-bold text-[var(--a-green)]">{providerNames[j.provider] || "Choose provider in Edit ticket"}</div>
      <div className="font-display font-bold text-lg mt-1">{j.name}</div>
      <div className="text-sm text-[var(--a-gold)] font-semibold mt-0.5">{j.prize || "—"}</div>
      <div className="text-xs text-zinc-300 mt-3 space-y-1">
        <p>{j.fixtures.length} {j.fixtures.length === 1 ? "game" : "games"}{length && ` · ${length}`} · {zone}</p>
        <p>Opens · {j.opens_at ? fmtDateTime(j.opens_at) : "On publication"}</p>
        <p>Closes · {j.closes_at ? fmtDateTime(j.closes_at) : "No end date"}</p>
      </div>
      <div className="h-1.5 rounded-full bg-white/5 mt-4 overflow-hidden"><div className="h-full bg-[var(--a-green)]" style={{ width: `${(done / Math.max(1, j.fixtures.length)) * 100}%` }} /></div>
      <div className="text-xs text-zinc-400 mt-1.5">{done}/{j.fixtures.length} results in{j.result_summary ? ` · ${j.result_summary}` : ""}</div>
      <div className="flex flex-wrap gap-2 mt-4">
        <Btn tone="ghost" size="sm" onClick={onEdit} data-testid={`edit-jackpot-${j.id}`}><Pencil size={14} />Edit</Btn>
        <Btn tone="ghost" size="sm" onClick={onResults} data-testid={`results-jackpot-${j.id}`}>Record results</Btn>
        <Btn tone="red" size="sm" onClick={onDelete} data-testid={`delete-jackpot-${j.id}`}><Trash2 size={14} />Delete</Btn>
      </div>
    </div>
  );
};

export default function JackpotsAdmin() {
  const [params, setParams] = useSearchParams();
  const provider = providers.find(([id]) => id === params.get("provider"))?.[0] || "";
  const { data, loading, error, reload } = useApi("/admin/jackpots" + (provider ? `?provider=${provider}` : ""), []);
  const [edit, setEdit] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { busy, run } = useAction();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const deleteTicket = async () => {
    if (await run("delete", `/admin/jackpots/${deleting.id}`, undefined, "Jackpot deleted")) {
      setDeleting(null);
      reload();
    }
  };
  const list = Array.isArray(data) ? data : [];
  const create = () => setEdit({ ticket: { provider } });
  const select = (id) => setParams(id ? { provider: id } : {});
  const finish = (savedProvider) => {
    setNow(Date.now());
    setEdit(null);
    if (savedProvider && provider && savedProvider !== provider) select(savedProvider);
    else if (savedProvider || edit?.resultsOnly) reload();
  };
  return (
    <div data-testid="admin-jackpots">
      <PageHead eyebrow="Tickets" title="Jackpots" sub="Publish tickets by provider and record results after each round."
        actions={<Btn onClick={create} data-testid="new-jackpot-btn"><Plus size={16} />New jackpot</Btn>} />
      <div role="group" aria-label="Jackpot provider" className="grid grid-cols-2 sm:flex gap-2 mb-5">
        {[["", "All tickets"], ...providers].map(([id, name]) => (
          <Btn key={id} tone={provider === id ? "green" : "ghost"} aria-pressed={provider === id}
            onClick={() => select(id)} data-testid={`admin-provider-${id || "all"}`}>{name}</Btn>
        ))}
      </div>
      {error ? <Btn onClick={reload}>Retry tickets</Btn> : loading && !list.length ? <Skeleton rows={3} /> : list.length ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{list.map((j) =>
          <JackpotCard key={j.id} j={j} now={now} onEdit={() => setEdit({ ticket: j })} onDelete={() => setDeleting(j)}
            onResults={() => setEdit({ ticket: j, resultsOnly: true })} />)}</div>
      ) : <Card><Empty title={provider ? `No ${providerNames[provider]} tickets yet` : "No jackpot tickets yet"}
        text="Create the first ticket with its games and picks." action={<Btn onClick={create}>New jackpot</Btn>} testid="jackpots-empty" /></Card>}
      <Sheet open={!!edit} title={edit?.resultsOnly ? "Record results" : edit?.ticket.id ? "Edit jackpot" : "New jackpot"} onClose={() => setEdit(null)} testid="jackpot-sheet">
        {edit && <Editor key={edit.ticket.id || "new"} initial={edit.ticket} resultsOnly={edit.resultsOnly} onDone={finish} />}
      </Sheet>
      <Dialog.Root open={!!deleting} onOpenChange={value => { if (!value && !busy) setDeleting(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm" />
          <Dialog.Content className="oa-admin !min-h-0 fixed z-[61] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl border border-white/15 p-5 shadow-2xl" data-testid="delete-jackpot-dialog">
            <Dialog.Title className="font-display font-bold text-xl">Delete jackpot?</Dialog.Title>
            <div className="my-3 font-semibold break-words">{providerNames[deleting?.provider]} · {deleting?.name}</div>
            <Dialog.Description className="text-sm leading-relaxed text-zinc-300">
              This permanently deletes the ticket, its picks and recorded results. To hide the ticket and keep its data, edit its status to Archived.
            </Dialog.Description>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Btn tone="ghost" disabled={busy} onClick={() => setDeleting(null)}>Cancel</Btn>
              <Btn tone="red" disabled={busy} onClick={deleteTicket} data-testid="confirm-delete-jackpot">
                <Trash2 size={15} aria-hidden />{busy ? "Deleting…" : "Delete jackpot"}
              </Btn>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
