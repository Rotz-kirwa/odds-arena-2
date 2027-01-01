import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Search, Crown, Trash2 } from "lucide-react";
import { useApi, fmtDateTime, fmtDate } from "../lib/api";
import { Badge, Btn, Card, DataList, Empty, Field, Input, PageHead, Pager, Select, Sheet, Skeleton, useAction } from "../ui";

const GrantForm = ({ u, packages, onDone }) => {
  const [selection, setPid] = useState("");
  const pid = selection || packages[0]?.id || "";
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const { busy, run } = useAction();
  const go = async (e) => { e.preventDefault(); if (await run("post", `/admin/users/${u.user_id}/grant`, { package_id: pid, days: days ? Number(days) : null, reason }, "Premium granted")) onDone(); };
  return (
    <form onSubmit={go} className="space-y-4" data-testid="grant-form">
      <Field label="Package"><Select value={pid} onChange={(e) => setPid(e.target.value)} options={packages.map((p) => [p.id, `${p.name} (${p.days} days)`])} data-testid="grant-package" /></Field>
      <Field label="Days" hint="Leave blank to use the package length"><Input type="number" min="1" value={days} onChange={(e) => setDays(e.target.value)} data-testid="grant-days" /></Field>
      <Field label="Reason" hint="Saved in the activity log"><Input required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Paid cash at the office" data-testid="grant-reason" /></Field>
      <Btn disabled={busy || reason.length < 3 || !pid} data-testid="grant-submit"><Crown size={15} />Grant premium</Btn>
    </form>
  );
};

const Detail = ({ u, packages, reload, close }) => {
  const [skip, setSkip] = useState(0);
  const history = useApi("/admin/users/" + u.user_id + "/subscriptions?skip=" + skip, { items: [] });
  const { busy, run } = useAction();
  return (
    <div className="space-y-6" data-testid="user-detail">
      <div className="a-panel p-4"><div className="font-semibold text-lg">{u.phone || u.email || u.user_id}</div><div className="text-sm text-zinc-400">{[u.name, u.email && u.phone ? u.email : null].filter(Boolean).join(" · ") || "No name"}</div><div className="text-xs text-zinc-400 mt-2">Joined {fmtDateTime(u.created_at)}</div></div>
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300 mb-2">Active premium</div>
        {u.subscriptions.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-2 py-2 border-b border-white/5 text-sm">
            <span>{s.package} <span className="text-zinc-400">until {fmtDateTime(s.expires_at)}</span></span>
            <Btn tone="red" size="sm" disabled={busy} onClick={async () => { if (await run("post", `/admin/subscriptions/${s.id}/revoke`, {}, "Premium revoked")) { reload(); close(); } }} data-testid={`revoke-${s.id}`}>Revoke</Btn>
          </div>
        ))}
        {!u.subscriptions.length && <p className="text-sm text-zinc-400">None</p>}
      </div>
      <section><h3 className="font-bold">Subscription history</h3>
        {history.data.items.map(s => <div className="py-3 text-sm border-b border-white/10" key={s.id}>
          {s.package} · {s.revoked ? "Revoked" : Date.parse(s.starts_at) > Date.now() ? "Scheduled" : Date.parse(s.expires_at) < Date.now() ? "Expired" : "Active"}
          <p className="text-zinc-400">{fmtDateTime(s.starts_at)} – {fmtDateTime(s.expires_at)} · {s.source}</p>
          {!s.revoked && Date.parse(s.starts_at) > Date.now() && <Btn tone="red" onClick={async () => { if (await run("post", "/admin/subscriptions/" + s.id + "/revoke", {}, "Revoked")) history.reload(); }}>Revoke</Btn>}
        </div>)}
        <Pager skip={skip} total={history.data.total} size={10} onPage={setSkip}/>
      </section>
      <div><div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300 mb-3">Give premium</div><GrantForm u={u} packages={packages} onDone={() => { reload(); close(); }} /></div>
    </div>
  );
};

export default function UsersAdmin() {
  const [skip, setSkip] = useState(0);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [open, setOpen] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { data, loading, error, reload } = useApi(`/admin/users?q=${encodeURIComponent(q)}&role=${role}&skip=${skip}&limit=25`, { items: [], roles: [], total: 0 });
  const { data: pk } = useApi(open ? "/admin/packages" : null, []);
  const { busy, run } = useAction();
  const paid = (Array.isArray(pk) ? pk : []).filter((p) => p.price > 0);
  const items = Array.isArray(data?.items) ? data.items : [];
  const deleteMember = async () => {
    if (!deleting || busy) return;
    const url = "/admin/users/" + encodeURIComponent(deleting.user_id);
    if (!await run("delete", url, undefined, "Member deleted")) return;
    setDeleting(null);
    if (items.length === 1 && skip > 0) setSkip(Math.max(0, skip - 25));
    else reload();
  };
  const columns = [
    { key: "user", label: "User", hideMobile: true, render: (u) => <div><div className="font-semibold">{u.phone || u.email || u.user_id}</div><div className="text-xs text-zinc-400">{u.name || "—"}</div></div> },
    { key: "role", label: "Role", render: (u) => <Badge>{u.role}</Badge> },
    { key: "premium", label: "Premium", render: (u) => (u.subscriptions.length ? <span className="text-sm">{u.subscriptions[0].package}<span className="block text-xs text-zinc-400">until {fmtDate(u.subscriptions[0].expires_at)}</span></span> : <span className="text-zinc-400">—</span>) },
    { key: "state", label: "State", render: (u) => <Badge>{u.disabled ? "disabled" : "active"}</Badge> },
    { key: "joined", label: "Joined", className: "whitespace-nowrap", render: (u) => fmtDate(u.created_at) },
  ];
  const actions = (u) => (<>
    <Btn tone="ghost" size="sm" onClick={() => setOpen(u)} data-testid={`manage-user-${u.user_id}`}>Manage</Btn>
    <Btn tone="ghost" size="sm" disabled={busy} onClick={async () => { if (await run("patch", `/admin/users/${u.user_id}/status`, { disabled: !u.disabled }, u.disabled ? "Account enabled" : "Account disabled")) reload(); }} data-testid={`disable-btn-${u.user_id}`}>{u.disabled ? "Enable" : "Disable"}</Btn>
    {u.role === "member" && u.can_delete !== false && (
      <Btn tone="red" size="sm" disabled={busy} data-testid={`delete-user-${u.user_id}`}
        onClick={() => setDeleting(u)}><Trash2 size={14} aria-hidden />Delete</Btn>
    )}
  </>);
  return (
    <div data-testid="admin-users">
      <PageHead eyebrow="Members" title="Users" sub="Search members and manage premium access." />
      <Card title={`${data?.total ?? 0} users`}>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_200px] gap-2 mb-4">
          <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" /><Input placeholder="Search phone, email or name" value={q} onChange={(e) => { setSkip(0); setQ(e.target.value); }} className="!pl-9" data-testid="users-search" /></div>
          <Select value={role} onChange={(e) => { setSkip(0); setRole(e.target.value); }} options={[["", "All roles"], "admin", "member"]} data-testid="users-role-filter" />
        </div>
        {error ? <Btn onClick={reload}>Retry users</Btn> : loading ? <Skeleton /> : items.length ? (
          <DataList rows={items} columns={columns} rowKey={(u) => u.user_id} testidPrefix="user-row" actions={actions}
            mobileTitle={(u) => <div><div className="font-semibold">{u.phone || u.email || u.user_id}</div><div className="text-xs text-zinc-400">{u.name || "—"}</div></div>} />
        ) : <Empty title="No users found" text="Members appear here after their first sign-in." testid="users-empty" />}
        <Pager skip={skip} size={25} total={data.total} onPage={setSkip}/>
      </Card>
      <Sheet open={!!open} title="Manage member" onClose={() => setOpen(null)} testid="user-sheet">
        {open && <Detail u={open} packages={paid} reload={reload} close={() => setOpen(null)} />}
      </Sheet>
      <Dialog.Root open={!!deleting} onOpenChange={value => { if (!value && !busy) setDeleting(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm" />
          <Dialog.Content className="oa-admin !min-h-0 fixed z-[61] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl border border-white/15 p-5 shadow-2xl" data-testid="delete-user-dialog">
            <Dialog.Title className="font-display font-bold text-xl">Delete member?</Dialog.Title>
            <div className="my-3 font-semibold break-all">{deleting?.phone || deleting?.email || deleting?.user_id}</div>
            <Dialog.Description className="text-sm leading-relaxed text-zinc-300">
              This permanently removes the Odds Arena profile and notifications, signs the member out and ends premium access. Payment and audit records stay on file. This cannot be undone.
            </Dialog.Description>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Btn tone="ghost" disabled={busy} onClick={() => setDeleting(null)}>Cancel</Btn>
              <Btn tone="red" disabled={busy} onClick={deleteMember} data-testid="confirm-delete-user">
                <Trash2 size={15} aria-hidden />{busy ? "Deleting…" : "Delete member"}
              </Btn>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
