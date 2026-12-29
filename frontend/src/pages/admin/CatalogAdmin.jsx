import { useState } from "react";
import { useApi } from "../../lib/api";
import { Badge, Btn, Card, Field, Input, Select, inputCls, useAction } from "./kit";

const SPORTS = ["football", "basketball", "jackpots"];

const PackageRow = ({ p, onDone }) => {
  const [f, setF] = useState({ ...p, features: (p.features || []).join("\n") });
  const { busy, run } = useAction();
  const save = async () => {
    const body = { name: f.name, price: Number(f.price), days: Number(f.days), sports: f.sports, features: f.features.split("\n").map((s) => s.trim()).filter(Boolean), active: f.active, sort: Number(f.sort || 0), badge: f.badge || null };
    if (await run(p.id ? "put" : "post", p.id ? `/admin/packages/${p.id}` : "/admin/packages", body, "Package saved")) onDone();
  };
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-[1.2fr_100px_90px_1.4fr_1.4fr_90px_auto] gap-2 items-start py-3 border-b border-white/5" data-testid={`package-${p.id || "new"}`}>
      <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Price KSh"><Input type="number" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
      <Field label="Days"><Input type="number" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></Field>
      <Field label="Unlocks"><div className="flex flex-wrap gap-2 pt-2">{SPORTS.map((s) => <label key={s} className="text-xs flex items-center gap-1"><input type="checkbox" checked={f.sports.includes(s)} onChange={(e) => setF({ ...f, sports: e.target.checked ? [...f.sports, s] : f.sports.filter((x) => x !== s) })} className="accent-[#2edb4b]" />{s}</label>)}</div></Field>
      <Field label="Features (one per line)"><textarea rows={2} value={f.features} onChange={(e) => setF({ ...f, features: e.target.value })} className={inputCls} /></Field>
      <Field label="Status"><Select value={f.active ? "on" : "off"} onChange={(e) => setF({ ...f, active: e.target.value === "on" })} options={[["on", "Active"], ["off", "Hidden"]]} /></Field>
      <div className="pt-5"><Btn disabled={busy} onClick={save} data-testid={`save-package-${p.id || "new"}`}>Save</Btn></div>
    </div>
  );
};

export const PackagesAdmin = () => {
  const { data, reload } = useApi("/admin/packages", []);
  const [adding, setAdding] = useState(false);
  return (
    <Card title="Subscription packages" testid="admin-packages" actions={<Btn onClick={() => setAdding(true)} data-testid="new-package-btn">New package</Btn>}>
      <p className="text-xs text-zinc-400 mb-2">Price 0 is the free tier. Paying for a package unlocks premium picks for the ticked sports for the set number of days; buying again extends the time.</p>
      {adding && <PackageRow p={{ name: "", price: 0, days: 1, sports: [], features: [], active: true, sort: 9 }} onDone={() => { setAdding(false); reload(); }} />}
      {(Array.isArray(data) ? data : []).map((p) => <PackageRow key={p.id} p={p} onDone={reload} />)}
    </Card>
  );
};

const ContentEditor = ({ kind, item, onDone }) => {
  const isAnn = kind === "announcements";
  const [f, setF] = useState(item?.id ? item : isAnn ? { title: "", body: "", level: "info", active: true } : { title: "", category: "Football", excerpt: "", body: "", cover: "", published: false });
  const { busy, run } = useAction();
  const save = async (e) => {
    e.preventDefault();
    const { id, created_at, created_by, updated_at, archived, ...body } = f;
    if (await run(item?.id ? "put" : "post", item?.id ? `/admin/content/${kind}/${item.id}` : `/admin/content/${kind}`, body, "Saved")) onDone();
  };
  return (
    <form onSubmit={save} className="grid sm:grid-cols-2 gap-3 py-3" data-testid={`${kind}-editor`}>
      <Field label="Title"><Input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="ce-title" /></Field>
      {isAnn ? <Field label="Style"><Select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} options={["info", "promo", "warning"]} /></Field>
        : <Field label="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={["Football", "Basketball", "Jackpot", "Strategy"]} /></Field>}
      {!isAnn && <Field label="Excerpt" className="sm:col-span-2"><Input value={f.excerpt} onChange={(e) => setF({ ...f, excerpt: e.target.value })} /></Field>}
      <Field label={isAnn ? "Message" : "Article"} className="sm:col-span-2"><textarea rows={isAnn ? 2 : 8} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className={inputCls} data-testid="ce-body" /></Field>
      {!isAnn && <Field label="Cover image URL (optional)"><Input value={f.cover} onChange={(e) => setF({ ...f, cover: e.target.value })} /></Field>}
      <label className="flex items-center gap-2 text-sm pt-5"><input type="checkbox" className="accent-[#2edb4b]" checked={isAnn ? f.active : f.published} onChange={(e) => setF({ ...f, [isAnn ? "active" : "published"]: e.target.checked })} data-testid="ce-live" />{isAnn ? "Show on site" : "Published"}</label>
      <div className="sm:col-span-2 flex gap-2"><Btn disabled={busy} data-testid="ce-save">Save</Btn><Btn type="button" tone="ghost" onClick={onDone}>Cancel</Btn></div>
    </form>
  );
};

const ContentList = ({ kind, title }) => {
  const { data, reload } = useApi(`/admin/content/${kind}`, []);
  const [edit, setEdit] = useState(null);
  const { run } = useAction();
  return (
    <Card title={title} testid={`admin-${kind}`} actions={<Btn onClick={() => setEdit({})} data-testid={`new-${kind}-btn`}>New</Btn>}>
      {edit && <ContentEditor kind={kind} item={edit} onDone={() => { setEdit(null); reload(); }} />}
      {(Array.isArray(data) ? data : []).map((c) => (
        <div key={c.id} className="flex flex-wrap justify-between gap-2 py-3 border-b border-white/5">
          <div><div className="font-semibold">{c.title}</div><Badge tone={(c.active || c.published) ? "published" : "draft"}>{(c.active || c.published) ? "live" : "hidden"}</Badge></div>
          <div className="flex gap-1.5"><Btn tone="ghost" className="!px-2.5 !py-1.5" onClick={() => setEdit(c)}>Edit</Btn><Btn tone="red" className="!px-2.5 !py-1.5" onClick={async () => { if (await run("post", `/admin/content/${kind}/${c.id}/archive`, {}, "Archived")) reload(); }}>Archive</Btn></div>
        </div>
      ))}
    </Card>
  );
};

export const ContentAdmin = () => (
  <div className="space-y-5"><ContentList kind="announcements" title="Site announcements" /><ContentList kind="posts" title="Blog articles" /></div>
);
