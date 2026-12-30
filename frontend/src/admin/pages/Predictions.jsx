import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { useApi, fmtDateTime, toLocalInput } from "../lib/api";
import { Badge, Btn, Card, DataList, Empty, Field, Input, PageHead, Pager, Select, Sheet, Skeleton, Textarea, useAction } from "../ui";

const EMPTY = { sport: "basketball", league: "", home: "", away: "", kickoff: "", market: "Match winner", pick: "", label: "", probability: "", odds: "", analysis: "", highlights: "", tier: "premium", status: "draft" };
const toForm = (p) => ({ ...EMPTY, ...p, publish_at: toLocalInput(p.publish_at), kickoff: toLocalInput(p.kickoff), probability: p.probability ?? "", odds: p.odds ?? "", highlights: (p.highlights || []).join("\n") });

const Editor = ({ initial, onDone }) => {
  const [f, setF] = useState(toForm(initial));
  const { busy, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const body = { league: f.league, home: f.home, away: f.away, kickoff: new Date(f.kickoff).toISOString(), market: f.market, pick: f.pick.trim(), label: f.label,
      probability: f.probability === "" ? null : Number(f.probability), odds: f.odds === "" ? null : Number(f.odds), analysis: f.analysis,
      highlights: f.highlights.split("\n").map((s) => s.trim()).filter(Boolean), tier: f.tier, status: f.status };
    body.publish_at = f.publish_at ? new Date(f.publish_at).toISOString() : null;
    if (initial.id && initial.tier === body.tier) delete body.tier;
    const r = initial.id ? await run("patch", `/admin/predictions/${initial.id}`, body, "Prediction saved") : await run("post", "/admin/predictions", { ...body, sport: f.sport }, "Prediction created");
    if (r) onDone();
  };
  return (
    <form onSubmit={save} className="grid sm:grid-cols-2 gap-4" data-testid="prediction-editor">
      {!initial.id && <Field label="Sport" className="sm:col-span-2"><Select value={f.sport} onChange={set("sport")} options={["basketball", "football"]} data-testid="pe-sport" /></Field>}
      <Field label="Home team"><Input required value={f.home} onChange={set("home")} data-testid="pe-home" /></Field>
      <Field label="Away team"><Input required value={f.away} onChange={set("away")} data-testid="pe-away" /></Field>
      <Field label="League"><Input required value={f.league} onChange={set("league")} data-testid="pe-league" /></Field>
      <Field label="Kick-off (your time)"><Input required type="datetime-local" value={f.kickoff} onChange={set("kickoff")} data-testid="pe-kickoff" /></Field>
      <Field label="Publish after (optional, your time)"><Input type="datetime-local" value={f.publish_at} onChange={set("publish_at")} /></Field>
      <Field label="Market"><Input required value={f.market} onChange={set("market")} data-testid="pe-market" /></Field>
      <Field label="Pick code" hint="1, X, 2, 1X, O2.5, GG…"><Input required value={f.pick} onChange={set("pick")} data-testid="pe-pick" /></Field>
      <Field label="Pick label" className="sm:col-span-2"><Input required value={f.label} onChange={set("label")} placeholder="Lakers to win" data-testid="pe-label" /></Field>
      <Field label="Probability %" hint="Your own estimate"><Input type="number" step="0.1" min="0" max="100" value={f.probability} onChange={set("probability")} data-testid="pe-probability" /></Field>
      <Field label="Odds"><Input type="number" step="0.01" min="1.01" value={f.odds} onChange={set("odds")} data-testid="pe-odds" /></Field>
      <Field label="Access"><Select value={f.tier} onChange={set("tier")} options={[["premium", "Premium"], ["free", "Free"]]} data-testid="pe-tier" /></Field>
      <Field label="Status"><Select value={f.status} onChange={set("status")} options={initial.id ? ["draft", "published", "archived"] : ["draft", "published"]} data-testid="pe-status" /></Field>
      <Field label="Analysis" className="sm:col-span-2"><Textarea value={f.analysis} onChange={set("analysis")} rows={4} data-testid="pe-analysis" /></Field>
      <Field label="Highlights" hint="One per line" className="sm:col-span-2"><Textarea value={f.highlights} onChange={set("highlights")} rows={3} data-testid="pe-highlights" /></Field>
      <div className="sm:col-span-2 flex gap-2 pt-2 sticky bottom-0 bg-[#0a0f0c] py-3"><Btn disabled={busy} data-testid="pe-save">{initial.id ? "Save changes" : "Create prediction"}</Btn><Btn type="button" tone="ghost" onClick={onDone} data-testid="pe-cancel">Cancel</Btn></div>
    </form>
  );
};

const ResultBox = ({ p, onDone }) => {
  const [ft, setFt] = useState(p.ft || "");
  const { busy, run } = useAction();
  const go = async (result) => { if (await run("post", `/admin/predictions/${p.id}/result`, result ? { result } : { ft }, "Result saved")) onDone(); };
  return (
    <div className="flex flex-wrap gap-1.5 items-center" data-testid={`result-box-${p.id}`}>
      <Input value={ft} onChange={(e) => setFt(e.target.value)} placeholder="2-1" className="!w-20 !py-1.5" data-testid={`result-ft-${p.id}`} />
      <Btn size="sm" disabled={busy || !ft} onClick={() => go()} data-testid={`result-grade-${p.id}`}>Grade</Btn>
      {["won", "lost", "void"].map((r) => <Btn key={r} tone="ghost" size="sm" disabled={busy} onClick={() => go(r)} data-testid={`result-${r}-${p.id}`} className="capitalize">{r}</Btn>)}
    </div>
  );
};

const Filters = ({ flt, set }) => (
  <div className="grid grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr] gap-2 mb-4">
    <div className="relative col-span-2 lg:col-span-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" /><Input placeholder="Search team or league" value={flt.q} onChange={set("q")} className="!pl-9" data-testid="pf-search" /></div>
    <Input aria-label="Fixture date" type="date" value={flt.date} onChange={set("date")} />
    <Select value={flt.sport} onChange={set("sport")} options={[["", "All sports"], ["football", "Football"], ["basketball", "Basketball"]]} data-testid="pf-sport" />
    <Select value={flt.status} onChange={set("status")} options={[["", "Any status"], "draft", "published", "archived"]} data-testid="pf-status" />
    <Select value={flt.result} onChange={set("result")} options={[["", "Any result"], "pending", "review_required", "won", "lost", "void"]} data-testid="pf-result" />
    <Select value={flt.source} onChange={set("source")} options={[["", "Any source"], ["footystats", "FootyStats"], ["manual", "Manual"]]} data-testid="pf-source" />
  </div>
);

export default function PredictionsAdmin() {
  const [params, setParams] = useSearchParams();
  const [flt, setFlt] = useState({ date: "", sport: "", status: "", result: params.get("result") || "", source: "", q: "" });
  const [edit, setEdit] = useState(null);
  const [skip, setSkip] = useState(0);
  useEffect(() => { if (params.get("new")) { setEdit({}); setParams({}, { replace: true }); } }, [params, setParams]);
  const qs = new URLSearchParams(Object.entries({ ...flt, skip, limit: 25 }).filter(([, v]) => v !== "")).toString();
  const { data, loading, error, reload } = useApi(`/admin/predictions?${qs}`, { items: [], total: 0 });
  const { run } = useAction();
  const quick = async (p, patch, msg) => { if (await run("patch", `/admin/predictions/${p.id}`, patch, msg)) reload(); };
  const set = (k) => (e) => { setSkip(0); setFlt({ ...flt, [k]: e.target.value }); };
  const items = Array.isArray(data?.items) ? data.items : [];
  const columns = [
    { key: "match", label: "Match", hideMobile: true, render: (p) => <div><div className="font-semibold">{p.home} vs {p.away}</div><div className="text-xs text-zinc-400 capitalize">{p.league} · {p.sport} · {p.source}</div></div> },
    { key: "ko", label: "Kick-off", className: "whitespace-nowrap", render: (p) => fmtDateTime(p.kickoff) },
    { key: "pick", label: "Pick", render: (p) => <div><span className="text-[var(--a-green)] font-bold mono">{p.pick}</span><div className="text-xs text-zinc-400">{p.label}</div></div> },
    { key: "prob", label: "Prob.", render: (p) => <span className="mono">{p.probability != null ? `${p.probability}%` : "—"}</span> },
    { key: "tier", label: "Access", render: (p) => <button onClick={() => quick(p, { tier: p.tier === "free" ? "premium" : "free" }, "Access updated")} title="Click to switch" data-testid={`toggle-tier-${p.id}`}><Badge>{p.tier}</Badge></button> },
    { key: "status", label: "Status", render: (p) => <Badge>{p.status}</Badge> },
    { key: "result", label: "Result", render: (p) => (["pending", "review_required"].includes(p.result) ? <ResultBox p={p} onDone={reload} /> : <span className="flex items-center gap-2"><Badge>{p.result}</Badge><span className="text-xs text-zinc-400 mono">{p.ft}</span></span>) },
  ];
  const actions = (p) => (<>
    {["won", "lost", "void"].includes(p.result) && <Btn size="sm" tone="ghost" onClick={async () => { if (await run("post", "/admin/predictions/" + p.id + "/result", { result: "pending" }, "Result reopened")) reload(); }}>Correct result</Btn>}
    <Btn tone="ghost" size="sm" onClick={() => setEdit(p)} data-testid={`edit-pred-${p.id}`}>Edit</Btn>
    {p.status !== "published" ? <Btn size="sm" onClick={() => quick(p, { status: "published" }, "Published")} data-testid={`publish-pred-${p.id}`}>Publish</Btn>
      : <Btn tone="ghost" size="sm" onClick={() => quick(p, { status: "draft" }, "Unpublished")} data-testid={`unpublish-pred-${p.id}`}>Unpublish</Btn>}
    {p.status !== "archived" && <Btn tone="red" size="sm" onClick={() => quick(p, { status: "archived" }, "Archived")} data-testid={`archive-pred-${p.id}`}>Archive</Btn>}
  </>);
  return (
    <div data-testid="admin-predictions">
      <PageHead eyebrow="Tips" title="Predictions" sub="FootyStats picks arrive automatically. Add basketball and extra football picks by hand." actions={<Btn onClick={() => setEdit({})} data-testid="new-prediction-btn"><Plus size={16} />New prediction</Btn>} />
      <Card title={`${data?.total ?? 0} predictions`}>
        <Filters flt={flt} set={set} />
        {error ? <Btn onClick={reload}>Retry predictions</Btn> : loading ? <Skeleton /> : items.length ? (
          <DataList rows={items} columns={columns} rowKey={(p) => p.id} testidPrefix="admin-pred" actions={actions}
            mobileTitle={(p) => <div><div className="font-semibold">{p.home} vs {p.away}</div><div className="text-xs text-zinc-400 capitalize">{p.league} · {p.sport} · {p.source}</div></div>} />
        ) : <Empty title="No predictions match" text="Try another filter, or add a prediction by hand." testid="predictions-empty" />}
        <Pager skip={skip} total={data?.total ?? 0} size={25} onPage={setSkip} />
      </Card>
      <Sheet open={!!edit} title={edit?.id ? "Edit prediction" : "New prediction"} onClose={() => setEdit(null)} testid="prediction-sheet">
        {edit && <Editor key={edit.id || "new"} initial={edit} onDone={() => { setEdit(null); reload(); }} />}
      </Sheet>
    </div>
  );
}
