import { useState } from "react";
import { useApi } from "../../lib/api";
import { Badge, Btn, Card, Field, Input, Select, useAction } from "./kit";

const ROW = { home: "", away: "", league: "", kickoff: "", pick: "", odds: "", ft: "", outcome: "pending" };
const blank = { name: "", prize: "", closes_at: "", tier: "premium", status: "draft", result_summary: "", fixtures: [{ ...ROW }] };

const Editor = ({ initial, onDone }) => {
  const [f, setF] = useState(initial?.id ? { ...blank, ...initial, fixtures: initial.fixtures.map((x) => ({ ...ROW, ...x, odds: x.odds ?? "", ft: x.ft ?? "" })) } : blank);
  const { busy, run } = useAction();
  const setRow = (i, k, v) => setF({ ...f, fixtures: f.fixtures.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const save = async (e) => {
    e.preventDefault();
    const body = { name: f.name, prize: f.prize, closes_at: f.closes_at, tier: f.tier, status: f.status, result_summary: f.result_summary,
      fixtures: f.fixtures.map((r) => ({ home: r.home, away: r.away, league: r.league, kickoff: r.kickoff, pick: r.pick.trim(), odds: r.odds === "" ? null : Number(r.odds), ft: r.ft || null, outcome: r.outcome })) };
    if (await run(initial?.id ? "put" : "post", initial?.id ? `/admin/jackpots/${initial.id}` : "/admin/jackpots", body, "Jackpot saved")) onDone();
  };
  return (
    <form onSubmit={save} className="space-y-4" data-testid="jackpot-editor">
      <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Field label="Name" className="sm:col-span-2"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="je-name" /></Field>
        <Field label="Prize"><Input value={f.prize} onChange={(e) => setF({ ...f, prize: e.target.value })} placeholder="KSh 25,000,000" data-testid="je-prize" /></Field>
        <Field label="Closes"><Input type="datetime-local" value={f.closes_at?.slice(0, 16)} onChange={(e) => setF({ ...f, closes_at: e.target.value })} data-testid="je-closes" /></Field>
        <Field label="Access"><Select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })} options={["premium", "free"]} data-testid="je-tier" /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={["draft", "published", "archived"]} data-testid="je-status" /></Field>
        <Field label="Result summary (after the round)" className="sm:col-span-3 lg:col-span-6"><Input value={f.result_summary} onChange={(e) => setF({ ...f, result_summary: e.target.value })} placeholder="14/17 correct" data-testid="je-summary" /></Field>
      </div>
      <div className="space-y-2">
        {f.fixtures.map((r, i) => (
          <div key={i} className="grid grid-cols-2 md:grid-cols-[24px_1fr_1fr_1fr_90px_80px_80px_110px_32px] gap-2 items-center" data-testid={`je-row-${i}`}>
            <span className="hidden md:block text-xs text-zinc-400">{i + 1}</span>
            <Input required placeholder="Home" value={r.home} onChange={(e) => setRow(i, "home", e.target.value)} />
            <Input required placeholder="Away" value={r.away} onChange={(e) => setRow(i, "away", e.target.value)} />
            <Input placeholder="League" value={r.league} onChange={(e) => setRow(i, "league", e.target.value)} />
            <Input required placeholder="Pick" value={r.pick} onChange={(e) => setRow(i, "pick", e.target.value)} />
            <Input placeholder="Odds" type="number" step="0.01" value={r.odds} onChange={(e) => setRow(i, "odds", e.target.value)} />
            <Input placeholder="FT" value={r.ft} onChange={(e) => setRow(i, "ft", e.target.value)} />
            <Select value={r.outcome} onChange={(e) => setRow(i, "outcome", e.target.value)} options={["pending", "won", "lost", "void"]} />
            <button type="button" onClick={() => setF({ ...f, fixtures: f.fixtures.filter((_, j) => j !== i) })} disabled={f.fixtures.length === 1} className="text-red-300 text-sm" aria-label="Remove row">✕</button>
          </div>
        ))}
        <Btn type="button" tone="ghost" onClick={() => setF({ ...f, fixtures: [...f.fixtures, { ...ROW }] })} data-testid="je-add-row">Add fixture</Btn>
      </div>
      <div className="flex gap-2"><Btn disabled={busy} data-testid="je-save">Save jackpot</Btn><Btn type="button" tone="ghost" onClick={onDone}>Cancel</Btn></div>
    </form>
  );
};

export default function JackpotsAdmin() {
  const { data, reload } = useApi("/admin/jackpots", []);
  const [edit, setEdit] = useState(null);
  const list = Array.isArray(data) ? data : [];
  return (
    <div className="space-y-5">
      {edit && <Card title={edit.id ? "Edit jackpot" : "New jackpot"}><Editor initial={edit} onDone={() => { setEdit(null); reload(); }} /></Card>}
      <Card title={`Jackpot tickets (${list.length})`} testid="admin-jackpots" actions={<Btn onClick={() => setEdit({})} data-testid="new-jackpot-btn">New jackpot</Btn>}>
        {list.map((j) => (
          <div key={j.id} className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-white/5" data-testid={`admin-jackpot-${j.id}`}>
            <div><div className="font-semibold">{j.name} <span className="text-xs text-zinc-400">· {j.fixtures.length} games · {j.prize}</span></div><div className="flex gap-2 mt-1"><Badge>{j.status}</Badge><Badge tone={j.tier}>{j.tier}</Badge></div></div>
            <Btn tone="ghost" onClick={() => setEdit(j)} data-testid={`edit-jackpot-${j.id}`}>Edit / results</Btn>
          </div>
        ))}
        {!list.length && <p className="text-sm text-zinc-400">No jackpot tickets yet.</p>}
      </Card>
    </div>
  );
}
