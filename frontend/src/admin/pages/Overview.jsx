import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Wallet, Users, Crown, CalendarCheck, Hourglass, ArrowRight } from "lucide-react";
import { useApi, ksh } from "../lib/api";
import { Card, PageHead, Skeleton } from "../ui";

const Trends = lazy(() => import("./Trends"));

const Kpi = ({ label, value, icon: Icon, hint, to, testid, i, accent }) => {
  const body = (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className={`a-panel a-panel-hover p-4 sm:p-5 h-full ${accent ? "a-glow" : ""}`} data-testid={testid}>
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">{label}<Icon size={16} className={accent ? "text-[var(--a-green)]" : "text-zinc-400"} /></div>
      <div className="font-display text-2xl sm:text-3xl font-black tracking-tight mt-2.5 mono">{value ?? "—"}</div>
      {hint && <div className="text-xs text-zinc-400 mt-1.5 flex items-center gap-1">{hint}{to && <ArrowRight size={12} />}</div>}
    </motion.div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
};

const Accuracy = ({ acc }) => (
  <Card title="Accuracy" sub="Settled picks, last 30 days" testid="overview-accuracy">
    <div className="space-y-4">
      {Object.entries(acc || {}).map(([s, a]) => (
        <div key={s} data-testid={`stat-acc-${s}`}>
          <div className="flex justify-between text-sm"><span className="capitalize">{s}</span><span className="mono font-semibold">{a.accuracy == null ? "—" : `${a.accuracy}%`} <span className="text-zinc-400 font-normal">({a.won}/{a.won + a.lost})</span></span></div>
          <div className="h-2 rounded-full bg-white/5 mt-2 overflow-hidden"><motion.div initial={{ width: 0 }} animate={{ width: `${a.accuracy || 0}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full bg-[var(--a-green)]" /></div>
        </div>
      ))}
    </div>
  </Card>
);

export default function Overview({ admin }) {
  const { data: o, error } = useApi("/admin/overview", null);
  const pay = o?.payments_by_status || {};
  return (
    <div data-testid="admin-overview">
      <PageHead eyebrow="Dashboard" title="Overview" sub="How Odds Arena is doing right now." />
      {admin && o?.awaiting_access > 0 && <Link className="a-panel mb-4 block p-4 text-amber-300" to="/admin/payments?status=success">{o.awaiting_access} verified payments need an access check →</Link>}
      {error && <p className="text-red-300 text-sm" data-testid="overview-error">{error}</p>}
      {!o ? <Skeleton rows={5} /> : (
        <div className="space-y-4 sm:space-y-5">
          <div className={`grid grid-cols-2 ${admin ? "lg:grid-cols-5" : "lg:grid-cols-4"} gap-3 sm:gap-4`}>
            {admin && <div className="col-span-2 lg:col-span-1"><Kpi i={0} accent label="Revenue 30d" value={ksh(o.revenue_30d)} icon={Wallet} hint="View payments" to="/admin/payments" testid="stat-revenue" /></div>}
            <Kpi i={1} label="Users" value={o.users} icon={Users} testid="stat-users" />
            <Kpi i={2} label="Premium members" value={o.active_subscribers} icon={Crown} testid="stat-subs" />
            <Kpi i={3} label="Published today" value={o.predictions_today} icon={CalendarCheck} testid="stat-today" />
            <Kpi i={4} label="Awaiting result" value={o.pending_results} icon={Hourglass} hint="Grade results" to="/admin/predictions?result=pending" testid="stat-pending" />
          </div>
          <div className="grid lg:grid-cols-3 gap-4 sm:gap-5"><Suspense fallback={<div className="lg:col-span-2 min-h-80" />}><Trends o={o} admin={admin} /></Suspense><Accuracy acc={o.accuracy} /></div>
          <div className="grid md:grid-cols-2 gap-4 sm:gap-5">
            <Card title="Payments, 30 days" testid="stat-payments">
              <div className="grid grid-cols-3 gap-3">{[["Paid", pay.success, "text-[var(--a-green)]"], ["Waiting", pay.queued, "text-[var(--a-gold)]"], ["Failed", pay.failed, "text-red-300"]].map(([l, v, c]) => <div key={l} className="rounded-xl bg-white/[0.03] border border-white/5 p-3"><div className="text-xs text-zinc-400">{l}</div><div className={`font-display text-2xl font-black mono mt-1 ${c}`}>{v ?? 0}</div></div>)}</div>
            </Card>
            {admin && o.revenue_by_package && (
              <Card title="Revenue by package" testid="overview-revenue-packages">
                {Object.entries(o.revenue_by_package).map(([k, v]) => <div key={k} className="flex justify-between text-sm py-2 border-b border-white/5 last:border-0"><span>{k}</span><span className="mono font-semibold">{ksh(v)}</span></div>)}
                {!Object.keys(o.revenue_by_package).length && <p className="text-sm text-zinc-400">No payments yet.</p>}
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
