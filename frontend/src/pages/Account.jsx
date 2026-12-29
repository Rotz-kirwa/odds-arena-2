import { Navigate, Link } from "react-router-dom";
import { Show } from "@clerk/react";
import { Crown, Bell, Receipt } from "lucide-react";
import { useApi, fmtDateTime } from "../lib/api";
import { useMe } from "../lib/me";

const Body = () => {
  const { me } = useMe();
  const { data: pays } = useApi("/me/payments", []);
  const { data: notes } = useApi("/me/notifications", []);
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-8 pb-6 md:pb-24" data-testid="account-page">
      <h1 className="font-display text-3xl sm:text-4xl font-bold">My account</h1>
      <p className="text-zinc-400 mt-1">{me?.phone || me?.email}</p>
      <div className="grid md:grid-cols-2 gap-5 mt-6">
        <section className="panel p-5" data-testid="account-subscriptions">
          <div className="font-display text-lg font-bold flex items-center gap-2"><Crown size={18} className="text-gold" />Premium</div>
          {me?.subscriptions?.length ? me.subscriptions.map((s) => (
            <div key={s.id} className="flex justify-between py-3 border-b border-white/5 last:border-0 text-sm"><span>{s.package}</span><span className="text-zinc-300">until {fmtDateTime(s.expires_at)}</span></div>
          )) : <p className="text-sm text-zinc-400 mt-3">No active plan. <Link to="/pricing" className="text-green" data-testid="account-get-premium">Get premium</Link></p>}
        </section>
        <section className="panel p-5" data-testid="account-notifications">
          <div className="font-display text-lg font-bold flex items-center gap-2"><Bell size={18} className="text-green" />Notifications</div>
          {(Array.isArray(notes) ? notes : []).slice(0, 8).map((n) => <div key={n.id} className="py-3 border-b border-white/5 last:border-0 text-sm"><div className="font-semibold">{n.title}</div><div className="text-zinc-400">{n.body}</div></div>)}
          {!notes?.length && <p className="text-sm text-zinc-400 mt-3">Nothing yet.</p>}
        </section>
      </div>
      <section className="panel p-5 mt-5" data-testid="account-payments">
        <div className="font-display text-lg font-bold flex items-center gap-2"><Receipt size={18} className="text-green" />Payment history</div>
        {(Array.isArray(pays) ? pays : []).map((p) => (
          <div key={p.id} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_120px_110px_100px] gap-2 py-3 border-b border-white/5 last:border-0 text-sm">
            <span>{p.package}<span className="block text-xs text-zinc-400">{fmtDateTime(p.created_at)}</span></span>
            <span className="text-right sm:text-left">KSh {p.amount}</span>
            <span className="text-zinc-400 hidden sm:block">{p.mpesa_code || "—"}</span>
            <span className={`text-right sm:text-left font-semibold ${p.status === "success" ? "text-green" : p.status === "failed" ? "text-red-400" : "text-gold"}`}>{p.status}</span>
          </div>
        ))}
        {!pays?.length && <p className="text-sm text-zinc-400 mt-3">No payments yet.</p>}
      </section>
    </div>
  );
};

export default function AccountPage() {
  return (<><Show when="signed-in"><Body /></Show><Show when="signed-out"><Navigate to="/sign-in" replace /></Show></>);
}
