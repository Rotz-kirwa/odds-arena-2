import { useState } from "react";
import { useApi, fmtDateTime } from "../../lib/api";
import { Badge, Btn, Card, Input, Select, Table, Td, useAction } from "./kit";

const Grant = ({ u, packages, onDone }) => {
  const [pid, setPid] = useState(packages[0]?.id || "");
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const { busy, run } = useAction();
  return (
    <div className="flex flex-wrap gap-1.5 mt-2" data-testid={`grant-${u.user_id}`}>
      <Select value={pid} onChange={(e) => setPid(e.target.value)} options={packages.map((p) => [p.id, p.name])} />
      <Input className="!w-20" placeholder="days" type="number" value={days} onChange={(e) => setDays(e.target.value)} />
      <Input className="!w-40" placeholder="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Btn disabled={busy || reason.length < 3} onClick={async () => { if (await run("post", `/admin/users/${u.user_id}/grant`, { package_id: pid, days: days ? Number(days) : null, reason }, "Premium granted")) onDone(); }}>Grant</Btn>
    </div>
  );
};

export const UsersAdmin = () => {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [open, setOpen] = useState(null);
  const { data, reload } = useApi(`/admin/users?q=${encodeURIComponent(q)}&role=${role}`, { items: [], roles: [], total: 0 });
  const { data: pk } = useApi("/admin/packages", []);
  const { run } = useAction();
  const paid = (Array.isArray(pk) ? pk : []).filter((p) => p.price > 0);
  return (
    <Card title={`Users (${data.total})`} testid="admin-users">
      <div className="grid sm:grid-cols-3 gap-2 mb-4"><Input placeholder="Search phone, email or name" value={q} onChange={(e) => setQ(e.target.value)} data-testid="users-search" /><Select value={role} onChange={(e) => setRole(e.target.value)} options={[["", "All roles"], "admin", "editor", "member"]} data-testid="users-role-filter" /></div>
      <Table head={["User", "Role", "Premium", "Joined", "Actions"]}>
        {data.items.map((u) => (
          <tr key={u.user_id} data-testid={`user-row-${u.user_id}`}>
            <Td><div className="font-semibold">{u.phone || u.email || u.user_id}</div><div className="text-xs text-zinc-400">{u.name}{u.disabled && <span className="text-red-300"> · disabled</span>}</div></Td>
            <Td><Select value={u.role} onChange={async (e) => { if (await run("patch", `/admin/users/${u.user_id}/role`, { role: e.target.value }, "Role updated")) reload(); }} options={data.roles} data-testid={`role-${u.user_id}`} /></Td>
            <Td>{u.subscriptions.map((s) => <div key={s.id} className="text-xs flex items-center gap-2">{s.package} → {fmtDateTime(s.expires_at)}<button className="text-red-300" onClick={async () => { if (await run("post", `/admin/subscriptions/${s.id}/revoke`, {}, "Revoked")) reload(); }}>revoke</button></div>)}{!u.subscriptions.length && <span className="text-xs text-zinc-400">—</span>}
              {open === u.user_id && <Grant u={u} packages={paid} onDone={() => { setOpen(null); reload(); }} />}</Td>
            <Td className="whitespace-nowrap">{fmtDateTime(u.created_at)}</Td>
            <Td><div className="flex gap-1.5"><Btn tone="ghost" className="!px-2.5 !py-1.5" onClick={() => setOpen(open === u.user_id ? null : u.user_id)} data-testid={`grant-btn-${u.user_id}`}>Grant</Btn>
              <Btn tone={u.disabled ? "ghost" : "red"} className="!px-2.5 !py-1.5" onClick={async () => { if (await run("patch", `/admin/users/${u.user_id}/status`, { disabled: !u.disabled }, "Updated")) reload(); }} data-testid={`disable-btn-${u.user_id}`}>{u.disabled ? "Enable" : "Disable"}</Btn></div></Td>
          </tr>
        ))}
      </Table>
      {!data.items.length && <p className="text-sm text-zinc-400 py-6 text-center">No users found.</p>}
    </Card>
  );
};

export const PaymentsAdmin = () => {
  const [f, setF] = useState({ status: "", method: "", q: "" });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, reload } = useApi(`/admin/payments?${qs}`, { items: [], total: 0, sum_success: 0 });
  const { busy, run } = useAction();
  return (
    <Card title={`Payments (${data.total}) · KSh ${data.sum_success?.toLocaleString()} collected`} testid="admin-payments">
      <div className="grid sm:grid-cols-3 gap-2 mb-4">
        <Input placeholder="Phone, M-Pesa code or reference" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="pay-search" />
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={[["", "Any status"], "success", "queued", "failed"]} data-testid="pay-status-filter" />
        <Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={[["", "Any method"], ["stk", "STK push"], ["manual_code", "Paid then verified"]]} data-testid="pay-method-filter" />
      </div>
      <Table head={["Date", "Phone", "Package", "Amount", "Method", "M-Pesa code", "Status", ""]}>
        {data.items.map((p) => (
          <tr key={p.id} data-testid={`pay-row-${p.id}`}>
            <Td className="whitespace-nowrap">{fmtDateTime(p.created_at)}</Td><Td>{p.phone || "—"}</Td><Td>{p.package}</Td><Td>KSh {p.amount}</Td>
            <Td>{p.method}</Td><Td>{p.mpesa_code || "—"}</Td><Td><Badge>{p.status}</Badge>{p.failure && <div className="text-xs text-zinc-400">{p.failure}</div>}</Td>
            <Td>{p.status !== "success" && (p.reference || p.mpesa_code) && <Btn tone="ghost" disabled={busy} className="!px-2.5 !py-1.5" onClick={async () => { if (await run("post", `/admin/payments/${p.id}/verify`, {}, "Checked with PayHero")) reload(); }} data-testid={`verify-pay-${p.id}`}>Re-check</Btn>}</Td>
          </tr>
        ))}
      </Table>
      {!data.items.length && <p className="text-sm text-zinc-400 py-6 text-center">No payments yet.</p>}
    </Card>
  );
};
