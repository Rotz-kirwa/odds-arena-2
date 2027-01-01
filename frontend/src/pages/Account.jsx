import { CheckoutLink } from "../components/Checkout";
import { Navigate, Link } from "react-router-dom";
import { UserButton } from "@clerk/react";
import SignOut from "../components/auth/SignOut";
import AccountNotifications from "../components/AccountNotifications";
import { toast } from "sonner";
import { Crown, Receipt } from "lucide-react";
import { api, useApi, fmtDateTime } from "../lib/api";
import { useMe } from "../lib/me";

const Body = () => {
  const { me, reload, needsMobile, phoneSession } = useMe();
  const payments = useApi("/me/payments", []);
  const notices = useApi("/me/notifications", []);
  const subscriptions = useApi("/me/subscriptions", []);
  const pays = payments.data;
  const mark = async id => {
    try { await api.post("/me/notifications/" + id + "/read"); notices.reload(); reload(); }
    catch { toast.error("Could not mark notification as read"); }
  };
  if (needsMobile) return (
    <section className="max-w-md mx-auto px-6 py-12">
      <h1 className="font-display font-bold text-2xl">Verify your mobile number</h1>
      <p className="text-zinc-300 my-4">This sign-in isn’t linked to an existing Odds Arena account. Sign out to register with your mobile number.</p>
      <SignOut redirectUrl="/sign-up" className="btn-green px-5 py-3">Sign out and register</SignOut>
    </section>
  );
  if (!me) return <div className="flex flex-wrap gap-3 m-6">
    <button className="oa-chip" onClick={reload}>Retry account details</button>
    <SignOut className="btn-ghost px-3 py-2.5" />
  </div>;
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-8 pb-6 md:pb-24" data-testid="account-page">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          {!phoneSession && <UserButton />}
          <h1 className="font-display text-3xl sm:text-4xl font-bold">My account</h1>
        </div>
        <SignOut className="btn-ghost px-3 py-2.5 text-sm" />
      </div>
      <p className="text-zinc-400 mt-1">{me?.phone || me?.email}</p>
      <Link to="/welcome" className="text-green text-sm">Welcome guide &amp; WhatsApp</Link>
      <div className="grid md:grid-cols-2 md:grid-rows-[auto_1fr] items-start gap-5 mt-6">
        <section className="panel p-5" data-testid="account-subscriptions">
          <div className="font-display text-lg font-bold flex items-center gap-2"><Crown size={18} className="text-gold" />Premium</div>
          {me?.subscriptions?.length ? me.subscriptions.map((s) => (
            <div key={s.id} className="flex justify-between py-3 border-b border-white/5 last:border-0 text-sm"><span>{s.package}</span><span className="text-zinc-300">until {fmtDateTime(s.expires_at)}</span></div>
          )) : <p className="text-sm text-zinc-400 mt-3">No active plan. <CheckoutLink choice="plans" className="text-green" data-testid="account-get-premium">Get premium</CheckoutLink></p>}
          <details className="mt-5 text-sm"><summary className="text-green cursor-pointer">Subscription history</summary>
            {subscriptions.error ? <button onClick={subscriptions.reload}>Retry history</button> : subscriptions.data.map(s =>
              <div className="py-3" key={s.id}>{s.package} · {s.revoked ? "Revoked" : Date.parse(s.starts_at) > Date.now() ? "Scheduled" : Date.parse(s.expires_at) <= Date.now() ? "Expired" : "Active"}<p className="text-zinc-400">{fmtDateTime(s.starts_at)} – {fmtDateTime(s.expires_at)}</p></div>)}
          </details>
        </section>
        <AccountNotifications notes={notices.data} loading={notices.loading} error={notices.error} retry={notices.reload} mark={mark} />
        <section className="panel p-5" data-testid="account-payments">
          <div className="font-display text-lg font-bold flex items-center gap-2"><Receipt size={18} className="text-green" />Payment history</div>
          {(Array.isArray(pays) ? pays : []).map((p) => (
            <div key={p.id} className="grid grid-cols-[1fr_auto] gap-2 py-3 border-b border-white/5 last:border-0 text-sm">
              <span>{p.package}<span className="block text-xs text-zinc-400">{fmtDateTime(p.created_at)}</span></span>
              <span className="text-right">KSh {p.amount}</span>
              <span className="text-zinc-400 hidden sm:block">{p.mpesa_code || "—"}</span>
              <span className={`text-right font-semibold ${p.status === "success" ? "text-green" : p.status === "failed" ? "text-red-400" : "text-gold"}`}>{p.fulfillment === "review" ? "Review needed" : p.status === "success" && !p.activated ? "Access pending" : p.status}</span>
              {["queued", "review"].includes(p.status) && <Link className="text-green" to={"?check=" + encodeURIComponent(p.id)}>Check payment</Link>}
            </div>
          ))}
          {payments.error ? <button onClick={payments.reload}>Retry payments</button> : payments.loading ? "Loading…" : !pays?.length && <p className="text-sm text-zinc-400 mt-3">No payments yet.</p>}
        </section>
      </div>
    </div>
  );
};

export default function AccountPage() {
  const { signedIn, loaded } = useMe();
  if (!loaded) return <div role="status">Loading account…</div>;
  return signedIn ? <Body /> : <Navigate to="/sign-in" replace />;
}
