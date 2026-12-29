import { useEffect, useState } from "react";
import { useApi, fmtDateTime } from "../../lib/api";
import { Badge, Btn, Card, Field, Input, Select, Table, Td, useAction } from "./kit";

const Settings = () => {
  const { data } = useApi("/admin/settings", null);
  const [f, setF] = useState(null);
  const { busy, run } = useAction();
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return null;
  return (
    <Card title="Prediction & payment settings" testid="admin-settings">
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Field label="Minimum probability % (70 or higher)"><Input type="number" min="70" max="99" value={f.min_probability} onChange={(e) => setF({ ...f, min_probability: e.target.value })} data-testid="set-minprob" /></Field>
        <Field label="Free football picks per day"><Input type="number" min="0" value={f.free_daily_count} onChange={(e) => setF({ ...f, free_daily_count: e.target.value })} data-testid="set-free" /></Field>
        <Field label="Days ahead to fetch"><Input type="number" min="0" max="3" value={f.fetch_days_ahead} onChange={(e) => setF({ ...f, fetch_days_ahead: e.target.value })} /></Field>
        <Field label="Auto-publish FootyStats picks"><Select value={f.auto_publish ? "yes" : "no"} onChange={(e) => setF({ ...f, auto_publish: e.target.value === "yes" })} options={[["yes", "Yes"], ["no", "No, keep as drafts"]]} /></Field>
        <Field label="PayHero channel ID (blank = default)"><Input type="number" value={f.payhero_channel_id || ""} onChange={(e) => setF({ ...f, payhero_channel_id: e.target.value })} data-testid="set-channel" /></Field>
      </div>
      <Btn className="mt-4" disabled={busy} data-testid="save-settings" onClick={() => run("patch", "/admin/settings", { min_probability: Number(f.min_probability), free_daily_count: Number(f.free_daily_count), fetch_days_ahead: Number(f.fetch_days_ahead), auto_publish: f.auto_publish, payhero_channel_id: f.payhero_channel_id ? Number(f.payhero_channel_id) : null }, "Settings saved")}>Save settings</Btn>
    </Card>
  );
};

export default function SystemAdmin() {
  const { data: s, reload } = useApi("/admin/system", null);
  const { data: backups, reload: rb } = useApi("/admin/backups", []);
  const [q, setQ] = useState("");
  const { data: logs } = useApi(`/admin/audit?q=${encodeURIComponent(q)}`, { items: [] });
  const { busy, run } = useAction();
  const job = async (j, msg) => { await run("post", `/admin/jobs/${j}`, {}, msg); reload(); };
  const m = s?.meta || {};
  return (
    <div className="space-y-5">
      <Settings />
      <Card title="Integrations & API health" testid="admin-system" actions={<>
        <Btn disabled={busy} onClick={() => job("footystats-fetch", "FootyStats fetch finished")} data-testid="run-fetch">Fetch FootyStats now</Btn>
        <Btn tone="ghost" disabled={busy} onClick={() => job("settle-results", "Results checked")} data-testid="run-settle">Settle results now</Btn></>}>
        {!s ? <p className="text-sm text-zinc-400">Loading…</p> : (
          <div className="grid md:grid-cols-3 gap-4 text-sm">
            <div><div className="text-xs text-zinc-400 mb-2">Keys</div>{Object.entries(s.keys).map(([k, v]) => <div key={k} className="flex justify-between py-1"><span>{k}</span><Badge tone={v ? "success" : "failed"}>{v ? "set" : "missing"}</Badge></div>)}</div>
            <div><div className="text-xs text-zinc-400 mb-2">Last 24h calls</div>{Object.entries(s.calls).map(([p, c]) => <div key={p} className="py-1"><b className="capitalize">{p}</b>: {c.ok_24h} ok · {c.errors_24h} errors{c.last?.remaining != null && <> · {c.last.remaining} requests left</>}</div>)}
              <div className="mt-3 text-xs text-zinc-400">Last fetch: {m.footystats_last_run ? `${fmtDateTime(m.footystats_last_run.at)} — ${m.footystats_last_run.created} new, ${m.footystats_last_run.scanned} scanned` : "never"}</div>
              {m.footystats_last_error && <div className="text-xs text-red-300 mt-1">Last error: {m.footystats_last_error.error} ({fmtDateTime(m.footystats_last_error.at)})</div>}</div>
            <div><div className="text-xs text-zinc-400 mb-2">PayHero channels</div>{s.channels_error && <p className="text-red-300 text-xs">{s.channels_error}</p>}{s.channels.map((c) => <div key={c.id} className="py-1">#{c.id} · {c.channel_type} {c.short_code} {c.account_number} <span className="text-zinc-400">{c.description}</span></div>)}{!s.channels.length && !s.channels_error && <p className="text-xs text-zinc-400">No active channels.</p>}</div>
          </div>
        )}
        {s?.recent_errors?.length > 0 && <div className="mt-4 text-xs text-zinc-400">Recent errors: {s.recent_errors.slice(0, 5).map((e, i) => <div key={i}>{fmtDateTime(e.at)} · {e.provider} {e.endpoint} · {e.status} {e.error || ""}</div>)}</div>}
      </Card>
      <Card title="Backups" actions={<Btn disabled={busy} onClick={async () => { await run("post", "/admin/backups", {}, "Backup created"); rb(); }} data-testid="run-backup">Back up now</Btn>}>
        {(Array.isArray(backups) ? backups : []).map((b) => <div key={b.file} className="text-sm py-1">{b.file} <span className="text-zinc-400">({Math.round(b.size / 1024)} KB)</span></div>)}
        {!backups?.length && <p className="text-sm text-zinc-400">No backups yet. A backup runs every night at 03:00.</p>}
      </Card>
      <Card title="Activity log" testid="admin-audit">
        <Input placeholder="Filter by action or admin" value={q} onChange={(e) => setQ(e.target.value)} className="mb-3 max-w-sm" data-testid="audit-search" />
        <Table head={["When", "Who", "Action", "Target", "Details"]}>
          {(logs.items || []).map((l) => <tr key={l.id}><Td className="whitespace-nowrap">{fmtDateTime(l.at)}</Td><Td>{l.actor}</Td><Td>{l.action}</Td><Td className="text-xs">{l.target}</Td><Td className="text-xs text-zinc-400">{JSON.stringify(l.details)}</Td></tr>)}
        </Table>
      </Card>
    </div>
  );
}
