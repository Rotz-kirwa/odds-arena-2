import { useEffect, useState } from "react";
import { RefreshCw, Download, DatabaseBackup, Activity, KeyRound } from "lucide-react";
import { useApi, fmtDateTime } from "../lib/api";
import { Badge, Btn, Card, DataList, Empty, Field, Input, PageHead, Pager, Select, useAction } from "../ui";

const Settings = () => {
  const { data, error, reload } = useApi("/admin/settings", null);
  const [f, setF] = useState(null);
  const { busy, run } = useAction();
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return error ? <Btn onClick={reload}>Retry settings</Btn> : <p role="status">Loading settings…</p>;
  const save = () => run("patch", "/admin/settings", { min_probability: Number(f.min_probability), fetch_days_ahead: Number(f.fetch_days_ahead), football_days_ahead: Number(f.football_days_ahead ?? 30), auto_publish: f.auto_publish, payhero_channel_id: f.payhero_channel_id ? Number(f.payhero_channel_id) : null }, "Settings saved");
  return (
    <Card title="Prediction & payment settings" testid="admin-settings" actions={<Btn size="sm" disabled={busy} onClick={save} data-testid="save-settings">Save settings</Btn>}>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Field label="Min. probability %" hint="70 or higher"><Input type="number" min="70" max="99" value={f.min_probability} onChange={(e) => setF({ ...f, min_probability: e.target.value })} data-testid="set-minprob" /></Field>
        <Field label="Football days ahead" hint="Up to 30 days"><Input type="number" min="0" max="30" value={f.football_days_ahead ?? 30} onChange={(e) => setF({ ...f, football_days_ahead: e.target.value })} data-testid="set-football-days" /></Field>
        <Field label="Basketball days ahead"><Input type="number" min="0" max="3" value={f.fetch_days_ahead} onChange={(e) => setF({ ...f, fetch_days_ahead: e.target.value })} data-testid="set-days" /></Field>
        <Field label="FootyStats picks"><Select value={f.auto_publish ? "yes" : "no"} onChange={(e) => setF({ ...f, auto_publish: e.target.value === "yes" })} options={[["yes", "Publish automatically"], ["no", "Keep as drafts"]]} data-testid="set-autopublish" /></Field>
        <Field label="PayHero channel ID" hint="Blank = default"><Input type="number" value={f.payhero_channel_id || ""} onChange={(e) => setF({ ...f, payhero_channel_id: e.target.value })} data-testid="set-channel" /></Field>
      </div>
    </Card>
  );
};

const Health = ({ s, busy, job }) => {
  const m = s?.meta || {};
  return (
    <Card title="Integrations & API health" testid="admin-system" actions={<>
      <Btn size="sm" disabled={busy} onClick={() => job("footystats-fetch", "FootyStats fetch queued")} data-testid="run-fetch"><Download size={14} />Fetch FootyStats now</Btn>
      <Btn size="sm" tone="ghost" disabled={busy} onClick={() => job("settle-results", "Settlement queued")} data-testid="run-settle"><RefreshCw size={14} />Settle results now</Btn></>}>
      {!s ? <p className="text-sm text-zinc-400">Loading…</p> : (
        <div className="grid md:grid-cols-3 gap-4 text-sm">
          <div className="a-panel p-4"><div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-3"><KeyRound size={14} />Keys</div>
            {Object.entries(s.keys || {}).map(([k, v]) => <div key={k} className="flex justify-between items-center py-1.5" data-testid={`key-${k}`}><span className="mono text-xs">{k}</span><Badge>{v ? "set" : "missing"}</Badge></div>)}</div>
          <div className="a-panel p-4"><div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-3"><Activity size={14} />Last 24h calls</div>
            {Object.entries(s.calls || {}).map(([p, c]) => <div key={p} className="py-1.5 flex justify-between gap-2" data-testid={`calls-${p}`}><b className="capitalize">{p}</b><span className="mono text-xs"><span className="text-[var(--a-green)]">{c.ok_24h} ok</span> · <span className={c.errors_24h ? "text-red-300" : ""}>{c.errors_24h} err</span>{c.last?.remaining != null && <> · {c.last.remaining} left</>}</span></div>)}
            <div className="mt-3 pt-3 border-t border-white/5 text-xs text-zinc-400" data-testid="last-fetch">Last fetch: {m.footystats_last_run ? `${fmtDateTime(m.footystats_last_run.at)}, ${m.footystats_last_run.created} new of ${m.footystats_last_run.scanned}` : "never"}</div>
            {m.footystats_last_run?.qualifying_leagues != null && (
              <p className="mt-2 text-xs text-zinc-300">
                {m.footystats_last_run.qualifying_leagues} competitions with qualifying matches over {m.footystats_last_run.days_ahead + 1} days.
                {" "}<a href="https://footystats.org/api/u/api-settings" target="_blank" rel="noreferrer" className="underline">Manage FootyStats leagues ({m.footystats_last_run.selected_leagues})</a>
              </p>
            )}
            {m.footystats_last_error && <div className="text-xs text-red-300 mt-1">Last error: {m.footystats_last_error.error} ({fmtDateTime(m.footystats_last_error.at)})</div>}</div>
          <div className="a-panel p-4"><div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-3">PayHero channels</div>
            {s.channels_error && <p className="text-red-300 text-xs">{s.channels_error}</p>}
            {(s.channels || []).map((c) => <div key={c.id} className="py-1.5" data-testid={`channel-${c.id}`}><span className="mono">#{c.id}</span> <span className="capitalize">{c.channel_type}</span> <span className="mono">{c.short_code}</span>{c.account_number && <span className="mono"> / {c.account_number}</span>}<div className="text-xs text-zinc-400">{c.description}</div></div>)}
            {!(s.channels || []).length && !s.channels_error && <p className="text-xs text-zinc-400">No active channels.</p>}</div>
        </div>
      )}
      {s?.recent_errors?.length > 0 && <div className="mt-4 a-panel p-4 text-xs text-zinc-300 space-y-1" data-testid="recent-errors"><div className="font-semibold text-red-300 mb-1">Recent errors</div>{s.recent_errors.slice(0, 5).map((e, i) => <div key={i} className="mono">{fmtDateTime(e.at)} · {e.provider} {e.endpoint} · {e.status} {e.error || ""}</div>)}</div>}
    </Card>
  );
};

const Audit = () => {
  const [skip, setSkip] = useState(0);
  const [q, setQ] = useState("");
  const { data: logs } = useApi(`/admin/audit?limit=25&skip=${skip}&q=${encodeURIComponent(q)}`, { items: [] });
  const items = Array.isArray(logs?.items) ? logs.items : [];
  const columns = [
    { key: "at", label: "When", className: "whitespace-nowrap", render: (l) => fmtDateTime(l.at) },
    { key: "who", label: "Who", render: (l) => l.actor },
    { key: "action", label: "Action", hideMobile: true, render: (l) => <span className="mono text-xs text-[var(--a-green)]">{l.action}</span> },
    { key: "target", label: "Target", render: (l) => <span className="mono text-xs break-all">{l.target}</span> },
    { key: "details", label: "Details", render: (l) => <span className="mono text-xs text-zinc-400 break-all">{l.details ? JSON.stringify(l.details) : "—"}</span> },
  ];
  return (
    <Card title="Activity log" sub="Every staff action and system change" testid="admin-audit">
      <Input placeholder="Filter by action or person" value={q} onChange={(e) => { setSkip(0); setQ(e.target.value); }} className="mb-4 max-w-sm" data-testid="audit-search" />
      {items.length ? <DataList rows={items} columns={columns} rowKey={(l) => l.id} testidPrefix="audit" mobileTitle={(l) => <span className="mono text-xs text-[var(--a-green)]">{l.action}</span>} /> : <Empty title="No activity yet" testid="audit-empty" />}
      <Pager skip={skip} total={logs.total} size={25} onPage={setSkip}/>
    </Card>
  );
};

export default function SystemAdmin() {
  const { data: s, reload, error } = useApi("/admin/system", null);
  const { data: backups, reload: rb } = useApi("/admin/backups", []);
  const { busy, run } = useAction();
  const job = async (j, msg) => { await run("post", `/admin/jobs/${j}`, {}, msg); reload(); };
  const list = Array.isArray(backups) ? backups : [];
  return (
    <div className="space-y-4 sm:space-y-5" data-testid="admin-system-page">
      <PageHead eyebrow="Engine room" title="System" sub="Settings, integrations, backups and the activity log." />
      <Settings />
      {error && <Btn onClick={reload}>Retry integrations</Btn>}
      <Health s={s} busy={busy} job={job} />
      <Card title="Job history" actions={<Btn tone="ghost" size="sm" onClick={reload}>Refresh</Btn>}>
        {(s?.jobs || []).map(j => <div className="flex flex-wrap justify-between gap-2 border-b border-white/10 py-3 text-sm" key={j.run_id}>
          <span>{j.job} · {fmtDateTime(j.at)}</span><span>{j.attempts ?? 0} attempts · {j.error} <Badge>{j.state || "legacy"}</Badge></span>
        </div>)}
      </Card>
      <Card title="Backups" sub="Latest encrypted snapshots reported by the backup worker" testid="admin-backups" actions={<Btn size="sm" disabled={busy} onClick={async () => { await run("post", "/admin/backups", {}, "Backup requested"); rb(); }} data-testid="run-backup"><DatabaseBackup size={14} />Back up now</Btn>}>
        {list.map((b) => <div key={b.file} className="flex justify-between text-sm py-2 border-b border-white/5 last:border-0" data-testid={`backup-${b.file}`}><span className="mono text-xs">{b.file}</span><span className="text-zinc-400 text-xs">{Math.round(b.size / 1024)} KB</span></div>)}
        {!list.length && <p className="text-sm text-zinc-400">No backups yet.</p>}
      </Card>
      <Audit />
    </div>
  );
}
