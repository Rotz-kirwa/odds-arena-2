import { useState } from "react";
import { useApi, fmtDateTime } from "../../lib/api";
import { Badge, Btn, Card, Field, Input, Select, Table, Td, inputCls, useAction } from "./kit";

const EMPTY = { sport: "basketball", league: "", home: "", away: "", kickoff: "", market: "Match winner", pick: "", label: "", probability: "", odds: "", analysis: "", highlights: "", tier: "premium", status: "draft" };

const toForm = (p) => ({ ...EMPTY, ...p, kickoff: p.kickoff ? new Date(p.kickoff).toISOString().slice(0, 16) : "", probability: p.probability ?? "", odds: p.odds ?? "", highlights: (p.highlights || []).join("\n") });

const Editor = ({ initial, onDone }) => {
  const [f, setF] = useState(toForm(initial || {}));
  const { busy, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const body = { league: f.league, home: f.home, away: f.away, kickoff: new Date(f.kickoff).toISOString(), market: f.market, pick: f.pick.trim(), label: f.label,
      probability: f.probability === "" ? null : Number(f.probability), odds: f.odds === "" ? null : Number(f.odds), analysis: f.analysis,
      highlights: f.highlights.split("\n").map((s) => s.trim()).filter(Boolean), tier: f.tier, status: f.status };
    const r = initial?.id ? await run("patch", `/admin/predictions/${initial.id}`, body, "Saved") : await run("post", "/admin/predictions", { ...body, sport: f.sport }, "Created");
    if (r) onDone();
  };
  return (
    <form onSubmit={save} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3" data-testid="prediction-editor">
      {!initial?.id && <Field label="Sport"><Select value={f.sport} onChange={set("sport")} options={["basketball", "football"]} data-testid="pe-sport" /></Field>}
      <Field label="League"><Input required value={f.league} onChange={set("league")} data-testid="pe-league" /></Field>
      <Field label="Home"><Input required value={f.home} onChange={set("home")} data-testid="pe-home" /></Field>
      <Field label="Away"><Input required value={f.away} onChange={set("away")} data-testid="pe-away" /></Field>
      <Field label="Kick-off (your time)"><Input required type="datetime-local" value={f.kickoff} onChange={set("kickoff")} data-testid="pe-kickoff" /></Field>
      <Field label="Market"><Input required value={f.market} onChange={set("market")} data-testid="pe-market" /></Field>
      <Field label="Pick code (1, X, 2, 1X, O2.5, U215.5, GG…)"><Input required value={f.pick} onChange={set("pick")} data-testid="pe-pick" /></Field>
      <Field label="Pick label"><Input required value={f.label} onChange={set("label")} placeholder="Lakers to win" data-testid="pe-label" /></Field>
      <Field label="Probability % (your own estimate)"><Input type="number" step="0.1" min="0" max="100" value={f.probability} onChange={set("probability")} data-testid="pe-probability" /></Field>
      <Field label="Odds"><Input type="number" step="0.01" min="1.01" value={f.odds} onChange={set("odds")} data-testid="pe-odds" /></Field>
      <Field label="Access"><Select value={f.tier} onChange={set("tier")} options={["premium", "free"]} data-testid="pe-tier" /></Field>
      <Field label="Status"><Select value={f.status} onChange={set("status")} options={initial?.id ? ["draft", "published", "archived"] : ["draft", "published"]} data-testid="pe-status" /></Field>
      <Field label="Analysis" className="sm:col-span-2"><textarea value={f.analysis} onChange={set("analysis")} rows={3} className={inputCls} data-testid="pe-analysis" /></Field>
      <Field label="Highlights (one per line)" className="sm:col-span-2"><textarea value={f.highlights} onChange={set("highlights")} rows={3} className={inputCls} data-testid="pe-highlights" /></Field>
      <div className="sm:col-span-2 lg:col-span-4 flex gap-2"><Btn disabled={busy} data-testid="pe-save">{initial?.id ? "Save changes" : "Create prediction"}</Btn><Btn type="button" tone="ghost" onClick={onDone} data-testid="pe-cancel">Cancel</Btn></div>
    </form>
  );
};

const ResultBox = ({ p, onDone }) => {
  const [ft, setFt] = useState(p.ft || "");
  const { busy, run } = useAction();
  const go = async (result) => { if (await run("post", `/admin/predictions/${p.id}/result`, result ? { result } : { ft }, "Result saved")) onDone(); };
  return (
    <div className="flex flex-wrap gap-1.5 items-center">
      <input value={ft} onChange={(e) => setFt(e.target.value)} placeholder="2 - 1" className={`${inputCls} !w-20 !py-1.5`} data-testid={`result-ft-${p.id}`} />
      <Btn disabled={busy || !ft} onClick={() => go()} className="!px-2.5 !py-1.5" data-testid={`result-grade-${p.id}`}>Grade</Btn>
      <Btn tone="ghost" disabled={busy} onClick={() => go("won")} className="!px-2.5 !py-1.5">Won</Btn>
      <Btn tone="ghost" disabled={busy} onClick={() => go("lost")} className="!px-2.5 !py-1.5">Lost</Btn>
      <Btn tone="ghost" disabled={busy} onClick={() => go("void")} className="!px-2.5 !py-1.5">Void</Btn>
    </div>
  );
};

export default function PredictionsAdmin() {
  const [flt, setFlt] = useState({ sport: "", status: "", result: "", source: "", q: "" });
  const [edit, setEdit] = useState(null);
  const [skip, setSkip] = useState(0);
  const qs = new URLSearchParams(Object.entries({ ...flt, skip, limit: 30 }).filter(([, v]) => v !== "")).toString();
  const { data, reload } = useApi(`/admin/predictions?${qs}`, { items: [], total: 0 });
  const { run } = useAction();
  const quick = async (p, patch, msg) => { if (await run("patch", `/admin/predictions/${p.id}`, patch, msg)) reload(); };
  const set = (k) => (e) => { setSkip(0); setFlt({ ...flt, [k]: e.target.value }); };
  return (
    <div className="space-y-5">
      {edit && <Card title={edit.id ? "Edit prediction" : "New prediction"}><Editor initial={edit} onDone={() => { setEdit(null); reload(); }} /></Card>}
      <Card title={`Predictions (${data.total})`} testid="admin-predictions" actions={<Btn onClick={() => setEdit({})} data-testid="new-prediction-btn">New prediction</Btn>}>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4">
          <Input placeholder="Search team or league" value={flt.q} onChange={set("q")} data-testid="pf-search" />
          <Select value={flt.sport} onChange={set("sport")} options={[["", "All sports"], "football", "basketball"]} data-testid="pf-sport" />
          <Select value={flt.status} onChange={set("status")} options={[["", "Any status"], "draft", "published", "archived"]} data-testid="pf-status" />
          <Select value={flt.result} onChange={set("result")} options={[["", "Any result"], "pending", "won", "lost", "void"]} data-testid="pf-result" />
          <Select value={flt.source} onChange={set("source")} options={[["", "Any source"], "footystats", "manual"]} data-testid="pf-source" />
        </div>
        <Table head={["Match", "Kick-off", "Pick", "Prob.", "Access", "Status", "Result", "Actions"]}>
          {data.items.map((p) => (
            <tr key={p.id} data-testid={`admin-pred-${p.id}`}>
              <Td><div className="font-semibold">{p.home} vs {p.away}</div><div className="text-xs text-zinc-400">{p.league} · {p.sport} · {p.source}</div></Td>
              <Td className="whitespace-nowrap">{fmtDateTime(p.kickoff)}</Td>
              <Td><div className="text-green font-bold">{p.pick}</div><div className="text-xs text-zinc-400">{p.label}</div></Td>
              <Td>{p.probability != null ? `${p.probability}%` : "—"}</Td>
              <Td><button onClick={() => quick(p, { tier: p.tier === "free" ? "premium" : "free" }, "Access updated")} data-testid={`toggle-tier-${p.id}`}><Badge tone={p.tier}>{p.tier}</Badge></button></Td>
              <Td><Badge>{p.status}</Badge></Td>
              <Td>{p.result === "pending" ? <ResultBox p={p} onDone={reload} /> : <span><Badge>{p.result}</Badge> <span className="text-xs text-zinc-400">{p.ft}</span></span>}</Td>
              <Td><div className="flex flex-wrap gap-1.5">
                <Btn tone="ghost" className="!px-2.5 !py-1.5" onClick={() => setEdit(p)} data-testid={`edit-pred-${p.id}`}>Edit</Btn>
                {p.status !== "published" ? <Btn className="!px-2.5 !py-1.5" onClick={() => quick(p, { status: "published" }, "Published")} data-testid={`publish-pred-${p.id}`}>Publish</Btn>
                  : <Btn tone="ghost" className="!px-2.5 !py-1.5" onClick={() => quick(p, { status: "draft" }, "Unpublished")} data-testid={`unpublish-pred-${p.id}`}>Unpublish</Btn>}
                {p.status !== "archived" && <Btn tone="red" className="!px-2.5 !py-1.5" onClick={() => quick(p, { status: "archived" }, "Archived")} data-testid={`archive-pred-${p.id}`}>Archive</Btn>}
              </div></Td>
            </tr>
          ))}
        </Table>
        {!data.items.length && <p className="text-sm text-zinc-400 py-6 text-center">No predictions match these filters.</p>}
        <div className="flex justify-end gap-2 mt-3"><Btn tone="ghost" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - 30))}>Previous</Btn><Btn tone="ghost" disabled={skip + 30 >= data.total} onClick={() => setSkip(skip + 30)}>Next</Btn></div>
      </Card>
    </div>
  );
}
