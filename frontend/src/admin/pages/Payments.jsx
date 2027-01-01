import { useState } from "react";
import { Search } from "lucide-react";
import { useApi, fmtDateTime, ksh } from "../lib/api";
import { Badge, Btn, Card, DataList, Empty, Input, PageHead, Pager, Select, Skeleton, useAction } from "../ui";

export default function PaymentsAdmin() {
  const [skip, setSkip] = useState(0);
  const [f, update] = useState({ status: new URLSearchParams(window.location.search).get("status") || "", method: "", q: "", start: "", end: "" });
  const setF = next => { setSkip(0); update(next); };
  const qs = new URLSearchParams(Object.entries({ ...f, skip, limit: 25 }).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useApi(`/admin/payments?${qs}`, { items: [], total: 0, sum_success: 0 });
  const { busy, run } = useAction();
  const items = Array.isArray(data?.items) ? data.items : [];
  const columns = [
    { key: "date", label: "Date", className: "whitespace-nowrap", render: (p) => fmtDateTime(p.created_at) },
    { key: "phone", label: "Phone", render: (p) => <span className="mono">{p.phone || "—"}</span> },
    { key: "package", label: "Package", render: (p) => p.package },
    { key: "amount", label: "Amount", render: (p) => <span className="mono font-semibold">{ksh(p.amount)}</span> },
    { key: "method", label: "Method", render: (p) => p.method === "hosted" ? p.provider || "PayHero checkout" : p.method === "stk" ? "M-Pesa prompt" : "M-Pesa receipt" },
    { key: "code", label: "Receipt", render: (p) => <span className="mono break-all">{p.mpesa_code || p.reference || "—"}</span> },
    { key: "access", label: "Access", render: p => p.status === "success" ? <Badge>{p.fulfillment || (p.activated ? "granted" : "pending")}</Badge> : "—" },
    { key: "status", label: "Status", hideMobile: true, render: (p) => <div><Badge>{p.status}</Badge>{p.failure && <div className="text-xs text-zinc-400 mt-1">{p.failure}</div>}</div> },
  ];
  const actions = (p) => ((p.status !== "success" || !p.activated || p.fulfillment === "review") && (p.reference || p.mpesa_code) ? (
    <Btn tone="ghost" size="sm" disabled={busy} onClick={async () => { if (await run("post", `/admin/payments/${p.id}/verify`, {}, "Checked with PayHero")) reload(); }} data-testid={`verify-pay-${p.id}`}>Re-check</Btn>
  ) : null);
  return (
    <div data-testid="admin-payments">
      <PageHead eyebrow="Money" title="Payments" sub="Every PayHero payment. Premium switches on only after PayHero confirms it." />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-4 sm:mb-5">
        <div className="a-panel p-4 sm:p-5 a-glow" data-testid="payments-collected"><div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">Collected · filtered</div><div className="font-display text-2xl sm:text-3xl font-black mono mt-2 text-[var(--a-green)]">{ksh(data?.sum_success)}</div></div>
        <div className="a-panel p-4 sm:p-5" data-testid="payments-count"><div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">Payments</div><div className="font-display text-2xl sm:text-3xl font-black mono mt-2">{data?.total ?? 0}</div></div>
      </div>
      <Card>
        <div className="grid grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr] gap-2 mb-4">
          <div className="relative col-span-2 lg:col-span-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" /><Input placeholder="Phone, M-Pesa code or reference" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} className="!pl-9" data-testid="pay-search" /></div>
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={[["", "Any status"], "success", "queued", "review", "failed"]} data-testid="pay-status-filter" />
          <Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={[["", "Any method"], ["stk", "M-Pesa prompt"], ["manual_code", "M-Pesa receipt"], ["hosted", "PayHero checkout"]]} data-testid="pay-method-filter" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 mb-4">
          {["start","end"].map(k => <label key={k} className="text-xs text-zinc-300">{k === "start" ? "From" : "Through"} (Nairobi)
            <Input type="date" value={f[k]} min={k === "end" ? f.start : undefined} max={k === "start" ? f.end : undefined} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}
        </div>
        {error ? <Btn onClick={reload}>Retry payments</Btn> : loading ? <Skeleton /> : items.length ? (
          <DataList rows={items} columns={columns} rowKey={(p) => p.id} testidPrefix="pay-row" actions={actions}
            mobileTitle={(p) => <div className="flex items-center justify-between gap-2"><span className="font-semibold">{p.package}</span><Badge>{p.status}</Badge></div>} />
        ) : <Empty title="No payments yet" text="Payments show up here the moment a member starts checkout." testid="payments-empty" />}
        <Pager skip={skip} total={data.total} size={25} onPage={setSkip}/>
      </Card>
    </div>
  );
}
