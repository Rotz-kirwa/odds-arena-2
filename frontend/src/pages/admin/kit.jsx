import { useState } from "react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";

export const inputCls = "w-full bg-[#0b110e] border border-white/10 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-[var(--green)]";

export const Field = ({ label, children, className = "" }) => (
  <label className={`block ${className}`}><span className="text-xs text-zinc-400">{label}</span><div className="mt-1">{children}</div></label>
);
export const Input = (p) => <input {...p} className={`${inputCls} ${p.className || ""}`} />;
export const Select = ({ options, ...p }) => (
  <select {...p} className={inputCls}>{options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}</select>
);
export const Btn = ({ tone = "green", className = "", ...p }) => (
  <button {...p} className={`rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 transition-colors ${tone === "green" ? "bg-[var(--green)] text-black hover:bg-[#45ec61]" : tone === "red" ? "bg-red-500/15 text-red-300 hover:bg-red-500/25" : "border border-white/15 text-zinc-100 hover:border-[var(--green)]"} ${className}`} />
);
export const Card = ({ title, actions, children, testid }) => (
  <section className="panel p-4 sm:p-5" data-testid={testid}>
    {(title || actions) && <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><h2 className="font-display text-lg font-bold">{title}</h2><div className="flex flex-wrap gap-2">{actions}</div></div>}
    {children}
  </section>
);
export const Table = ({ head, children }) => (
  <div className="overflow-x-auto -mx-4 sm:mx-0"><table className="w-full text-sm min-w-[720px]"><thead><tr className="text-left text-xs text-zinc-400 border-b border-white/10">{head.map((h) => <th key={h} className="py-2.5 px-3 font-medium">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
);
export const Td = ({ children, className = "" }) => <td className={`py-2.5 px-3 border-b border-white/5 align-top ${className}`}>{children}</td>;
export const Badge = ({ children, tone }) => {
  const c = { won: "text-green bg-[var(--green)]/15", success: "text-green bg-[var(--green)]/15", published: "text-green bg-[var(--green)]/15", lost: "text-red-300 bg-red-500/15", failed: "text-red-300 bg-red-500/15", draft: "text-zinc-300 bg-white/10", premium: "text-gold bg-[var(--gold)]/15", queued: "text-gold bg-[var(--gold)]/15" }[tone || children] || "text-zinc-300 bg-white/10";
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{children}</span>;
};

export const useAction = () => {
  const [busy, setBusy] = useState(false);
  const run = async (method, url, body, ok) => {
    setBusy(true);
    try { const r = await api[method](url, body); if (ok) toast.success(ok); return r.data; }
    catch (e) { toast.error(errMsg(e)); return null; }
    finally { setBusy(false); }
  };
  return { busy, run };
};
