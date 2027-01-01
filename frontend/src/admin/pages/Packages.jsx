import { useState } from "react";
import { Plus, Check } from "lucide-react";
import { useApi, ksh } from "../lib/api";
import { Badge, Btn, Card, Empty, Field, Input, PageHead, Select, Sheet, Skeleton, Textarea, useAction } from "../ui";

const SPORTS = ["football", "basketball", "jackpots"];

const Editor = ({ p, onDone }) => {
  const [f, setF] = useState({ ...p, features: (p.features || []).join("\n") });
  const { busy, run } = useAction();
  const save = async (e) => {
    e.preventDefault();
    const body = { name: f.name, price: Number(f.price), days: Number(f.days), sports: f.sports, features: f.features.split("\n").map((s) => s.trim()).filter(Boolean), active: f.active, sort: Number(f.sort || 0), badge: f.badge || null };
    if (await run(p.id ? "put" : "post", p.id ? `/admin/packages/${p.id}` : "/admin/packages", body, "Package saved")) onDone();
  };
  return (
    <form onSubmit={save} className="grid sm:grid-cols-2 gap-4" data-testid="package-editor">
      <Field label="Name" className="sm:col-span-2"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="pk-name" /></Field>
      <Field label="Price (KSh)" hint="0 = free tier"><Input required type="number" min="0" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} data-testid="pk-price" /></Field>
      <Field label="Days of access"><Input required type="number" min={Number(f.price) > 0 ? "1" : "0"} value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} data-testid="pk-days" /></Field>
      <Field label="Unlocks premium for" className="sm:col-span-2">
        <div className="flex flex-wrap gap-2">{SPORTS.map((s) => { const on = f.sports.includes(s); return (
          <button type="button" key={s} onClick={() => setF({ ...f, sports: on ? f.sports.filter((x) => x !== s) : [...f.sports, s] })} data-testid={`pk-sport-${s}`}
            className={`capitalize text-sm rounded-full border px-3.5 py-1.5 flex items-center gap-1.5 transition-colors ${on ? "border-[var(--a-green)] bg-[rgba(46,219,75,0.12)] text-[var(--a-green)]" : "border-white/15 text-zinc-300"}`}>{on && <Check size={14} />}{s}</button>); })}</div>
      </Field>
      <Field label="Features" hint="One per line, shown on the pricing page" className="sm:col-span-2"><Textarea rows={4} value={f.features} onChange={(e) => setF({ ...f, features: e.target.value })} data-testid="pk-features" /></Field>
      <Field label="Badge (optional)"><Input value={f.badge || ""} onChange={(e) => setF({ ...f, badge: e.target.value })} placeholder="Most popular" data-testid="pk-badge" /></Field>
      <Field label="Order"><Input type="number" value={f.sort ?? 0} onChange={(e) => setF({ ...f, sort: e.target.value })} data-testid="pk-sort" /></Field>
      <Field label="Visibility" className="sm:col-span-2"><Select value={f.active ? "on" : "off"} onChange={(e) => setF({ ...f, active: e.target.value === "on" })} options={[["on", "Shown on pricing page"], ["off", "Hidden"]]} data-testid="pk-active" /></Field>
      <div className="sm:col-span-2 flex gap-2 pt-2"><Btn disabled={busy || (Number(f.price) > 0 && !f.sports.length)} data-testid="pk-save">Save package</Btn><Btn type="button" tone="ghost" onClick={onDone}>Cancel</Btn></div>
    </form>
  );
};

export default function PackagesAdmin() {
  const { data, loading, error, reload } = useApi("/admin/packages", []);
  const [edit, setEdit] = useState(null);
  const list = Array.isArray(data) ? data : [];
  return (
    <div data-testid="admin-packages">
      <PageHead eyebrow="Pricing" title="Packages" sub="Buying a package unlocks premium picks for its sports. Buying again adds the days on top." actions={<Btn onClick={() => setEdit({ name: "", price: 0, days: 1, sports: [], features: [], active: true, sort: 9 })} data-testid="new-package-btn"><Plus size={16} />New package</Btn>} />
      {error ? <Btn onClick={reload}>Retry packages</Btn> : loading && !list.length ? <Skeleton rows={3} /> : list.length ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {list.map((p) => (
            <div key={p.id} className={`a-panel a-panel-hover p-5 flex flex-col ${p.badge ? "a-glow" : ""}`} data-testid={`package-${p.id}`}>
              <div className="flex items-center justify-between gap-2"><span className="font-display font-bold text-lg">{p.name}</span><Badge>{p.active ? "live" : "hidden"}</Badge></div>
              {p.badge && <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--a-gold)] mt-1">{p.badge}</span>}
              <div className="font-display text-3xl font-black mono mt-3">{p.price ? ksh(p.price) : "Free"}</div>
              <div className="text-xs text-zinc-400 mt-1">{p.days ? `${p.days} day${p.days > 1 ? "s" : ""}` : "No expiry"} · {p.sports.length ? p.sports.join(", ") : "No sports included"}</div>
              <ul className="mt-4 space-y-1.5 text-sm text-zinc-300 flex-1">{(p.features || []).slice(0, 4).map((x) => <li key={x} className="flex gap-2"><Check size={15} className="text-[var(--a-green)] shrink-0 mt-0.5" />{x}</li>)}</ul>
              <Btn tone="ghost" className="mt-5" onClick={() => setEdit(p)} data-testid={`edit-package-${p.id}`}>Edit</Btn>
            </div>
          ))}
        </div>
      ) : <Card><Empty title="No packages" testid="packages-empty" /></Card>}
      <Sheet open={!!edit} title={edit?.id ? "Edit package" : "New package"} onClose={() => setEdit(null)} testid="package-sheet">
        {edit && <Editor key={edit.id || "new"} p={edit} onDone={() => { setEdit(null); reload(); }} />}
      </Sheet>
    </div>
  );
}
