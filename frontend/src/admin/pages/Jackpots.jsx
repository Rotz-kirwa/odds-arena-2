import { useState } from "react";
import { Plus, Trash2, Trophy } from "lucide-react";
import { useApi, fmtDateTime, toLocalInput } from "../lib/api";
import { Badge, Btn, Card, Empty, Field, Input, PageHead, Select, Sheet, Skeleton, useAction } from "../ui";

const ROW = { home: "", away: "", league: "", kickoff: "", pick: "", odds: "", ft: "", outcome: "pending" };
const blank = { name: "", prize: "", closes_at: "", tier: "premium", status: "draft", result_summary: "", fixtures: [{ ...ROW }] };

const FixtureRow = ({ r, i, setRow, remove, canRemove }) => (
  <div className="a-panel p-3 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end" data-testid={`je-row-${i}`}>
    <div className="col-span-2 sm:col-span-6 flex items-center justify-between text-xs text-zinc-400"><span className="font-semibold">Game {i + 1}</span>
      <button type="button" onClick={remove} disabled={!canRemove} className="text-red-300 disabled:opacity-30 flex items-center gap-1" data-testid={`je-remove-${i}`}><Trash2 size={13} />Remove</button></div>
    <Input required placeholder="Home" value={r.home} onChange={(e) => setRow("home", e.target.value)} className="sm:col-span-2" data-testid={`je-home-${i}`} />
    <Input required placeholder="Away" value={r.away} onChange={(e) => setRow("away", e.target.value)} className="sm:col-span-2" data-testid={`je-away-${i}`} />
    <Input placeholder="League" value={r.league} onChange={(e) => setRow("league", e.target.value)} className="col-span-2 sm:col-span-2" />
    <Input required placeholder="Pick (1/X/2)" value={r.pick} onChange={(e) => setRow("pick", e.target.value)} data-testid={`je-pick-${i}`} />
    <Input placeholder="Odds" type="number" step="0.01" value={r.odds} onChange={(e) => setRow("odds", e.target.value)} />
    <Input placeholder="Final score" value={r.ft} onChange={(e) => setRow("ft", e.target.value)} />
    <Select aria-label={"Game " + (i+1) + " outcome"} value={r.outcome} onChange={(e) => setRow("outcome", e.target.value)} options={["pending", "won", "lost", "void"]} data-testid={`je-outcome-${i}`} />
  </div>
);

const Editor = ({ initial, onDone }) => {
  const [f, setF] = useState(initial.id ? { ...blank, ...initial, closes_at: toLocalInput(initial.closes_at), fixtures: initial.fixtures.map((x) => ({ ...ROW, ...x, odds: x.odds ?? "", ft: x.ft ?? "" })) } : blank);
  const { busy, run } = useAction();
  const setRow = (i) => (k, v) => setF({ ...f, fixtures: f.fixtures.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const save = async (e) => {
    e.preventDefault();
    const body = { name: f.name, prize: f.prize, closes_at: f.closes_at ? new Date(f.closes_at).toISOString() : "", tier: f.tier, status: f.status, result_summary: f.result_summary,
      fixtures: f.fixtures.map((r) => ({ home: r.home, away: r.away, league: r.league, kickoff: r.kickoff, pick: r.pick.trim(), odds: r.odds === "" ? null : Number(r.odds), ft: r.ft || null, outcome: r.outcome })) };
    if (await run(initial.id ? "put" : "post", initial.id ? `/admin/jackpots/${initial.id}` : "/admin/jackpots", body, "Jackpot saved")) onDone();
  };
  return (
    <form onSubmit={save} className="space-y-4" data-testid="jackpot-editor">
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Name" className="sm:col-span-2"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="SportPesa Mega Jackpot" data-testid="je-name" /></Field>
        <Field label="Prize"><Input value={f.prize} onChange={(e) => setF({ ...f, prize: e.target.value })} placeholder="KSh 25,000,000" data-testid="je-prize" /></Field>
        <Field label="Closes"><Input type="datetime-local" value={f.closes_at} onChange={(e) => setF({ ...f, closes_at: e.target.value })} data-testid="je-closes" /></Field>
        <Field label="Access"><Select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })} options={[["premium", "Premium"], ["free", "Free"]]} data-testid="je-tier" /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={["draft", "published", "archived"]} data-testid="je-status" /></Field>
        <Field label="Result summary" hint="After the round, e.g. 14/17 correct" className="sm:col-span-2"><Input value={f.result_summary} onChange={(e) => setF({ ...f, result_summary: e.target.value })} data-testid="je-summary" /></Field>
      </div>
      <div className="space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">Games ({f.fixtures.length})</div>
        {f.fixtures.map((r, i) => <FixtureRow key={i} r={r} i={i} setRow={setRow(i)} canRemove={f.fixtures.length > 1} remove={() => setF({ ...f, fixtures: f.fixtures.filter((_, j) => j !== i) })} />)}
        <Btn type="button" tone="ghost" onClick={() => setF({ ...f, fixtures: [...f.fixtures, { ...ROW }] })} data-testid="je-add-row"><Plus size={15} />Add game</Btn>
      </div>
      <div className="flex gap-2 sticky bottom-0 bg-[#0a0f0c] py-3"><Btn disabled={busy} data-testid="je-save">Save jackpot</Btn><Btn type="button" tone="ghost" onClick={onDone} data-testid="je-cancel">Cancel</Btn></div>
    </form>
  );
};

const JackpotCard = ({ j, onEdit }) => {
  const done = j.fixtures.filter((x) => x.outcome !== "pending").length;
  return (
    <div className="a-panel a-panel-hover p-5 flex flex-col" data-testid={`admin-jackpot-${j.id}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="w-10 h-10 rounded-xl grid place-items-center bg-[rgba(246,196,25,0.12)] text-[var(--a-gold)]"><Trophy size={18} /></span>
        <div className="flex gap-1.5"><Badge>{j.status}</Badge><Badge>{j.tier}</Badge></div>
      </div>
      <div className="font-display font-bold text-lg mt-4">{j.name}</div>
      <div className="text-sm text-[var(--a-gold)] font-semibold mt-0.5">{j.prize || "—"}</div>
      <div className="text-xs text-zinc-400 mt-2">{j.fixtures.length} games · closes {fmtDateTime(j.closes_at)}</div>
      <div className="h-1.5 rounded-full bg-white/5 mt-4 overflow-hidden"><div className="h-full bg-[var(--a-green)]" style={{ width: `${(done / Math.max(1, j.fixtures.length)) * 100}%` }} /></div>
      <div className="text-xs text-zinc-400 mt-1.5">{done}/{j.fixtures.length} results in{j.result_summary ? ` · ${j.result_summary}` : ""}</div>
      <Btn tone="ghost" className="mt-4" onClick={onEdit} data-testid={`edit-jackpot-${j.id}`}>Edit / add results</Btn>
    </div>
  );
};

export default function JackpotsAdmin() {
  const { data, loading, error, reload } = useApi("/admin/jackpots", []);
  const [edit, setEdit] = useState(null);
  const list = Array.isArray(data) ? data : [];
  return (
    <div data-testid="admin-jackpots">
      <PageHead eyebrow="Tickets" title="Jackpots" sub="Build jackpot tickets, publish them, then fill in results after the round." actions={<Btn onClick={() => setEdit({})} data-testid="new-jackpot-btn"><Plus size={16} />New jackpot</Btn>} />
      {error ? <Btn onClick={reload}>Retry tickets</Btn> : loading && !list.length ? <Skeleton rows={3} /> : list.length ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{list.map((j) => <JackpotCard key={j.id} j={j} onEdit={() => setEdit(j)} />)}</div>
      ) : <Card><Empty title="No jackpot tickets yet" text="Create the first ticket with its games and picks." action={<Btn onClick={() => setEdit({})}>New jackpot</Btn>} testid="jackpots-empty" /></Card>}
      <Sheet open={!!edit} title={edit?.id ? "Edit jackpot" : "New jackpot"} onClose={() => setEdit(null)} testid="jackpot-sheet">
        {edit && <Editor key={edit.id || "new"} initial={edit} onDone={() => { setEdit(null); reload(); }} />}
      </Sheet>
    </div>
  );
}
