import { useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { Show } from "@clerk/react";
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { LayoutDashboard, ListChecks, Trophy, Users, Wallet, Package, Megaphone, Settings } from "lucide-react";
import { useApi } from "../../lib/api";
import { useMe } from "../../lib/me";
import { Card } from "./kit";
import PredictionsAdmin from "./PredictionsAdmin";
import JackpotsAdmin from "./JackpotsAdmin";
import { UsersAdmin, PaymentsAdmin } from "./PeopleAdmin";
import { PackagesAdmin, ContentAdmin } from "./CatalogAdmin";
import SystemAdmin from "./SystemAdmin";

const TABS = [["", "Overview", LayoutDashboard, "editor"], ["predictions", "Predictions", ListChecks, "editor"], ["jackpots", "Jackpots", Trophy, "editor"],
  ["users", "Users", Users, "admin"], ["payments", "Payments", Wallet, "admin"], ["packages", "Packages", Package, "admin"],
  ["content", "Content", Megaphone, "editor"], ["system", "System", Settings, "admin"]];

const Stat = ({ label, value, testid }) => <div className="panel p-4" data-testid={testid}><div className="text-xs text-zinc-400">{label}</div><div className="font-display text-2xl sm:text-3xl font-bold mt-1">{value ?? "—"}</div></div>;
const tip = { contentStyle: { background: "#0d1310", border: "1px solid #1f2b24", borderRadius: 8 } };

const Overview = ({ admin }) => {
  const { data: o } = useApi("/admin/overview", null);
  const [chart, setChart] = useState(admin ? "revenue" : "signups");
  if (!o) return <p className="text-zinc-400">Loading…</p>;
  return (
    <div className="space-y-5" data-testid="admin-overview">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {admin && <Stat label="Revenue (30d)" value={`KSh ${o.revenue_30d?.toLocaleString()}`} testid="stat-revenue" />}
        <Stat label="Users" value={o.users} testid="stat-users" /><Stat label="Active subscribers" value={o.active_subscribers} testid="stat-subs" />
        <Stat label="Published today" value={o.predictions_today} testid="stat-today" /><Stat label="Awaiting result" value={o.pending_results} testid="stat-pending" />
      </div>
      <Card title="Trends (30 days)" actions={[admin && ["revenue", "Revenue"], ["signups", "Sign-ups"]].filter(Boolean).map(([k, l]) => <button key={k} onClick={() => setChart(k)} data-testid={`chart-${k}`} className={`text-sm rounded-full px-3 py-1 ${chart === k ? "bg-[var(--green)] text-black" : "panel"}`}>{l}</button>)}>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            {chart === "revenue" ? <AreaChart data={o.revenue}><XAxis dataKey="day" stroke="#8a948f" fontSize={11} /><YAxis stroke="#8a948f" fontSize={11} width={40} /><Tooltip {...tip} /><Area dataKey="ksh" stroke="#2edb4b" fill="#2edb4b33" /></AreaChart>
              : <BarChart data={o.signups}><XAxis dataKey="day" stroke="#8a948f" fontSize={11} /><YAxis stroke="#8a948f" fontSize={11} width={30} allowDecimals={false} /><Tooltip {...tip} /><Bar dataKey="n" fill="#2edb4b" /></BarChart>}
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="grid md:grid-cols-3 gap-3">
        {Object.entries(o.accuracy).map(([s, a]) => <Stat key={s} label={`${s} accuracy`} value={a.accuracy == null ? "—" : `${a.accuracy}% (${a.won}/${a.won + a.lost})`} testid={`stat-acc-${s}`} />)}
        <Stat label="Payments 30d (ok / queued / failed)" value={`${o.payments_by_status.success} / ${o.payments_by_status.queued} / ${o.payments_by_status.failed}`} testid="stat-payments" />
      </div>
      {admin && o.revenue_by_package && <Card title="Revenue by package">{Object.entries(o.revenue_by_package).map(([k, v]) => <div key={k} className="flex justify-between text-sm py-1.5"><span>{k}</span><span>KSh {v.toLocaleString()}</span></div>)}{!Object.keys(o.revenue_by_package).length && <p className="text-sm text-zinc-400">No payments yet.</p>}</Card>}
    </div>
  );
};

const Shell = () => {
  const { me, loaded } = useMe();
  if (!loaded || !me) return <p className="p-10 text-zinc-400" data-testid="admin-loading">Loading…</p>;
  if (!me.staff) return <div className="p-10" data-testid="admin-denied"><p className="text-zinc-300">You don't have access to the admin area.</p></div>;
  const admin = me.role === "admin";
  const tabs = TABS.filter((t) => admin || t[3] === "editor");
  return (
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 py-6 pb-24" data-testid="admin-page">
      <div className="flex items-center justify-between"><h1 className="font-display text-2xl sm:text-3xl font-bold">Admin</h1><span className="text-xs text-zinc-400 capitalize">{me.role}</span></div>
      <nav className="flex gap-2 overflow-x-auto no-scrollbar mt-4 pb-2" data-testid="admin-tabs">
        {tabs.map(([to, l, I]) => <NavLink key={to} end to={`/admin/${to}`} data-testid={`admin-tab-${to || "overview"}`} className={({ isActive }) => `shrink-0 flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm ${isActive ? "bg-[var(--green)] text-black font-semibold" : "panel text-zinc-200"}`}><I size={16} />{l}</NavLink>)}
      </nav>
      <div className="mt-5">
        <Routes>
          <Route index element={<Overview admin={admin} />} />
          <Route path="predictions" element={<PredictionsAdmin />} />
          <Route path="jackpots" element={<JackpotsAdmin />} />
          <Route path="content" element={<ContentAdmin />} />
          {admin && <><Route path="users" element={<UsersAdmin />} /><Route path="payments" element={<PaymentsAdmin />} /><Route path="packages" element={<PackagesAdmin />} /><Route path="system" element={<SystemAdmin />} /></>}
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </div>
    </div>
  );
};

export default function AdminPage() {
  return (<><Show when="signed-in"><Shell /></Show><Show when="signed-out"><Navigate to="/sign-in" replace /></Show></>);
}
