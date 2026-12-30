import { useState } from "react";
import { Plus, Megaphone, FileText } from "lucide-react";
import { useApi, fmtDate } from "../lib/api";
import { Badge, Btn, Card, Empty, Field, Input, PageHead, Select, Sheet, Textarea, useAction } from "../ui";

const Editor = ({ kind, item, onDone }) => {
  const isAnn = kind === "announcements";
  const [f, setF] = useState(item.id ? item : isAnn ? { title: "", body: "", level: "info", active: true } : { title: "", category: "Football", excerpt: "", body: "", cover: "", published: false });
  const { busy, run } = useAction();
  const save = async (e) => {
    e.preventDefault();
    const { id, created_at, created_by, updated_at, archived, ...body } = f;
    if (await run(item.id ? "put" : "post", item.id ? `/admin/content/${kind}/${item.id}` : `/admin/content/${kind}`, body, "Saved")) onDone();
  };
  const live = isAnn ? "active" : "published";
  return (
    <form onSubmit={save} className="grid gap-4" data-testid={`${kind}-editor`}>
      <Field label="Title"><Input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="ce-title" /></Field>
      {isAnn ? <Field label="Style"><Select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} options={[["info", "Info"], ["promo", "Promo"], ["warning", "Warning"]]} data-testid="ce-level" /></Field>
        : <Field label="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={["Football", "Basketball", "Jackpot", "Strategy"]} data-testid="ce-category" /></Field>}
      {!isAnn && <Field label="Excerpt"><Input value={f.excerpt} onChange={(e) => setF({ ...f, excerpt: e.target.value })} data-testid="ce-excerpt" /></Field>}
      <Field label={isAnn ? "Message" : "Article"}><Textarea rows={isAnn ? 3 : 12} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid="ce-body" /></Field>
      {!isAnn && <Field label="Cover image URL (optional)"><Input value={f.cover} onChange={(e) => setF({ ...f, cover: e.target.value })} data-testid="ce-cover" /></Field>}
      <label className="flex items-center gap-3 text-sm a-panel p-3 cursor-pointer"><input type="checkbox" className="accent-[#2edb4b] w-4 h-4" checked={!!f[live]} onChange={(e) => setF({ ...f, [live]: e.target.checked })} data-testid="ce-live" />{isAnn ? "Show this banner on the site" : "Publish on the blog"}</label>
      <div className="flex gap-2"><Btn disabled={busy} data-testid="ce-save">Save</Btn><Btn type="button" tone="ghost" onClick={onDone}>Cancel</Btn></div>
    </form>
  );
};

const List = ({ kind, title, icon: Icon, onEdit, tick }) => {
  const { data, loading, error, reload } = useApi(`/admin/content/${kind}?t=${tick}`, []);
  const { run } = useAction();
  const list = Array.isArray(data) ? data : [];
  return (
    <Card title={title} testid={`admin-${kind}`} actions={<Btn size="sm" onClick={() => onEdit(kind, {})} data-testid={`new-${kind}-btn`}><Plus size={14} />New</Btn>}>
      {list.map((c) => (
        <div key={c.id} className="flex items-center gap-3 py-3 border-b border-white/5 last:border-0" data-testid={`${kind}-item-${c.id}`}>
          <span className="w-9 h-9 rounded-lg grid place-items-center bg-white/5 shrink-0"><Icon size={16} className="text-zinc-300" /></span>
          <div className="min-w-0 flex-1"><div className="font-semibold truncate">{c.title}</div><div className="flex items-center gap-2 mt-1"><Badge>{c.active || c.published ? "live" : "hidden"}</Badge><span className="text-xs text-zinc-400">{fmtDate(c.updated_at || c.created_at)}</span></div></div>
          <div className="flex gap-1.5 shrink-0"><Btn tone="ghost" size="sm" onClick={() => onEdit(kind, c)} data-testid={`edit-${kind}-${c.id}`}>Edit</Btn>
            <Btn tone="red" size="sm" onClick={async () => { if (await run("post", `/admin/content/${kind}/${c.id}/archive`, {}, "Archived")) reload(); }} data-testid={`archive-${kind}-${c.id}`}>Archive</Btn></div>
        </div>
      ))}
      {error ? <Btn onClick={reload}>Retry content</Btn> : loading ? <p role="status">Loading…</p> : !list.length && <Empty title="Nothing here yet" testid={`${kind}-empty`} />}
    </Card>
  );
};

export default function ContentAdmin() {
  const [edit, setEdit] = useState(null);
  const [tick, setTick] = useState(0);
  const open = (kind, item) => setEdit({ kind, item });
  return (
    <div data-testid="admin-content">
      <PageHead eyebrow="Website" title="Content" sub="Banners shown across the site, and the articles on the blog." />
      <div className="grid lg:grid-cols-2 gap-4 sm:gap-5">
        <List kind="announcements" title="Site announcements" icon={Megaphone} onEdit={open} tick={tick} />
        <List kind="posts" title="Blog articles" icon={FileText} onEdit={open} tick={tick} />
      </div>
      <Sheet open={!!edit} title={edit?.item?.id ? "Edit" : edit?.kind === "posts" ? "New article" : "New announcement"} onClose={() => setEdit(null)} testid="content-sheet">
        {edit && <Editor key={edit.item.id || edit.kind} kind={edit.kind} item={edit.item} onDone={() => { setEdit(null); setTick((t) => t + 1); }} />}
      </Sheet>
    </div>
  );
}
