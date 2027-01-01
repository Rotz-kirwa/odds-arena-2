import { useState } from "react";
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Card } from "../ui";

const tip = { contentStyle: { background: "#0d1310", border: "1px solid #1f2b24", borderRadius: 10, fontSize: 12 }, labelStyle: { color: "#a1a1aa" } };

export default function Trends({ o, admin }) {
  const [chart, setChart] = useState(admin ? "revenue" : "signups");
  const tabs = [admin && ["revenue", "Revenue"], ["signups", "Sign-ups"]].filter(Boolean);
  return (
    <Card title="Last 30 days" sub={chart === "revenue" ? "Verified payments in KSh" : "New member accounts"} className="lg:col-span-2"
      actions={<div className="flex p-1 rounded-full bg-white/5">{tabs.map(([k, l]) => <button key={k} onClick={() => setChart(k)} data-testid={`chart-${k}`} className={`text-xs font-semibold rounded-full px-3.5 py-1.5 transition-colors ${chart === k ? "bg-[var(--a-green)] text-black" : "text-zinc-300"}`}>{l}</button>)}</div>}>
      <div className="h-64" data-testid="overview-chart">
        <ResponsiveContainer width="100%" height="100%">
          {chart === "revenue" ? (
            <AreaChart data={o.revenue || []}><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2edb4b" stopOpacity={0.4} /><stop offset="100%" stopColor="#2edb4b" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="#ffffff0d" vertical={false} /><XAxis dataKey="day" stroke="#8a948f" fontSize={11} tickLine={false} axisLine={false} /><YAxis stroke="#8a948f" fontSize={11} width={44} tickLine={false} axisLine={false} /><Tooltip {...tip} /><Area dataKey="ksh" name="KSh" stroke="#2edb4b" strokeWidth={2.5} fill="url(#ag)" /></AreaChart>
          ) : (
            <BarChart data={o.signups || []}><CartesianGrid stroke="#ffffff0d" vertical={false} /><XAxis dataKey="day" stroke="#8a948f" fontSize={11} tickLine={false} axisLine={false} /><YAxis stroke="#8a948f" fontSize={11} width={30} allowDecimals={false} tickLine={false} axisLine={false} /><Tooltip {...tip} cursor={{ fill: "#ffffff08" }} /><Bar dataKey="n" name="Sign-ups" fill="#2edb4b" radius={[6, 6, 0, 0]} /></BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
