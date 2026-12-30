import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { Inbox, X } from "lucide-react";
import { api, errMsg } from "./lib/api";

export const Field = ({ label, hint, children, className = "" }) => (
  <label className={`block ${className}`}>
    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">{label}</span>
    <div className="mt-1.5">{children}</div>
    {hint && <span className="block text-xs text-zinc-400 mt-1">{hint}</span>}
  </label>
);
export const Input = ({ className = "", ...p }) => <input {...p} className={`a-input ${className}`} />;
export const Textarea = ({ className = "", ...p }) => <textarea {...p} className={`a-input ${className}`} />;
export const Select = ({ options, className = "", ...p }) => (
  <select {...p} className={`a-input cursor-pointer ${className}`}>
    {options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
  </select>
);
export const Btn = ({ tone = "green", size, className = "", ...p }) => (
  <button {...p} className={`a-btn a-btn-${tone} ${size === "sm" ? "a-btn-sm" : ""} ${className}`} />
);

export const Card = ({ title, sub, actions, children, testid, className = "" }) => (
  <section className={`a-panel p-4 sm:p-5 ${className}`} data-testid={testid}>
    {(title || actions) && (
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div><h2 className="font-display text-lg font-bold">{title}</h2>{sub && <p className="text-xs text-zinc-400 mt-0.5">{sub}</p>}</div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    )}
    {children}
  </section>
);

export const PageHead = ({ eyebrow, title, sub, actions }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--a-green)] flex items-center gap-2"><span className="w-6 h-px bg-[var(--a-green)]" />{eyebrow}</div>
      <h1 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-tight mt-2">{title}</h1>
      {sub && <p className="text-sm text-zinc-300 mt-1">{sub}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

const TONES = {
  green: "text-[var(--a-green)] bg-[rgba(46,219,75,0.12)] border-[rgba(46,219,75,0.3)]",
  gold: "text-[var(--a-gold)] bg-[rgba(246,196,25,0.12)] border-[rgba(246,196,25,0.3)]",
  red: "text-red-300 bg-red-500/10 border-red-500/30",
  grey: "text-zinc-300 bg-white/5 border-white/15",
};
const AUTO = { won: "green", success: "green", published: "green", live: "green", active: "green", set: "green", admin: "gold",
  lost: "red", failed: "red", missing: "red", disabled: "red", premium: "gold", queued: "gold", pending: "gold", editor: "green" };
export const Badge = ({ children, tone }) => (
  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${TONES[tone || AUTO[children] || "grey"]}`}>{children}</span>
);

export const Empty = ({ title, text, action, testid }) => (
  <div className="py-12 px-6 text-center" data-testid={testid}>
    <div className="mx-auto w-12 h-12 rounded-2xl grid place-items-center bg-white/5 border border-white/10"><Inbox size={20} className="text-zinc-300" /></div>
    <p className="font-semibold mt-4">{title}</p>
    {text && <p className="text-sm text-zinc-400 mt-1 max-w-sm mx-auto">{text}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Skeleton = ({ rows = 4 }) => (
  <div className="space-y-2.5" data-testid="admin-skeleton">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-12 rounded-lg bg-white/[0.04] a-pulse" />)}</div>
);

/** Table on md+, stacked cards on phones. columns: [{ key, label, render, className }]; mobileTitle / mobileMeta render the card head. */
export const DataList = ({ rows, columns, rowKey, testidPrefix, mobileTitle, actions }) => (
  <>
    <div className="hidden md:block overflow-x-auto a-scroll rounded-xl border border-white/10">
      <table className="w-full text-sm">
        <thead><tr className="bg-[#0d1410] text-left">{columns.map((c) => <th key={c.key} className="py-3 px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">{c.label}</th>)}{actions && <th className="py-3 px-4" />}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className="border-t border-white/5 hover:bg-white/[0.02]" data-testid={`${testidPrefix}-${rowKey(r)}`}>
              {columns.map((c) => <td key={c.key} className={`py-3 px-4 align-middle ${c.className || ""}`}>{c.render(r)}</td>)}
              {actions && <td className="py-3 px-4 text-right"><div className="flex justify-end flex-wrap gap-1.5">{actions(r)}</div></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="md:hidden space-y-3">
      {rows.map((r) => (
        <div key={rowKey(r)} className="a-panel p-4" data-testid={`${testidPrefix}-card-${rowKey(r)}`}>
          <div className="pb-2.5 border-b border-white/5">{mobileTitle(r)}</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-3 text-sm">
            {columns.filter((c) => !c.hideMobile).map((c) => <div key={c.key} className="min-w-0"><div className="text-[11px] uppercase tracking-wider text-zinc-400">{c.label}</div><div className="mt-0.5 break-words">{c.render(r)}</div></div>)}
          </div>
          {actions && <div className="flex flex-wrap justify-end gap-1.5 pt-3 mt-3 border-t border-white/5">{actions(r)}</div>}
        </div>
      ))}
    </div>
  </>
);

export const Sheet = ({ open, title, onClose, children, testid }) => (
  <Dialog.Root open={open} onOpenChange={v => !v && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm" data-testid={testid + "-overlay"} />
      <Dialog.Content className="oa-admin fixed inset-y-0 right-0 z-[61] w-full sm:max-w-xl flex flex-col border-l border-white/15 shadow-2xl" data-testid={testid} aria-describedby={undefined}>
        <header className="flex items-center justify-between p-5 border-b border-white/10">
          <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
          <Dialog.Close className="p-2" aria-label="Close" data-testid={testid + "-close"}><X size={18} /></Dialog.Close>
        </header>
        <div className="flex-1 overflow-y-auto a-scroll px-5 py-5 pb-12">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);

export const Pager = ({ skip, total, size, onPage }) => (total > size ? (
  <div className="flex items-center justify-between gap-2 mt-4 text-sm text-zinc-400">
    <span>{skip + 1}–{Math.min(skip + size, total)} of {total}</span>
    <div className="flex gap-2"><Btn tone="ghost" size="sm" disabled={skip === 0} onClick={() => onPage(Math.max(0, skip - size))} data-testid="pager-prev">Previous</Btn><Btn tone="ghost" size="sm" disabled={skip + size >= total} onClick={() => onPage(skip + size)} data-testid="pager-next">Next</Btn></div>
  </div>
) : null);

export const useAction = () => {
  const [busy, setBusy] = useState(false);
  const run = async (method, url, body, ok) => {
    if (busy) return null;
    if ((/\/(role|status|revoke|archive|grant)$/.test(url) || body?.status === "archived" || body?.result === "pending") &&
        !window.confirm("Confirm " + (body?.role ? "role change to " + body.role : body?.result === "pending" ? "reopening this result" : body?.status === "archived" ? "archiving this record" : url.split("/").pop()) + "?")) return null;
    setBusy(true);
    try { const r = await api[method](url, body); if (ok) toast.success(ok); return r.data ?? true; }
    catch (e) { toast.error(errMsg(e)); return null; }
    finally { setBusy(false); }
  };
  return { busy, run };
};
