import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { authPath, checkoutPath, checkoutPlan } from "../lib/checkout";
import { useApi } from "../lib/api";
import { useMe } from "../lib/me";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
const PayDialog = lazy(() => import("./PayDialog").then(m => ({ default: m.PayDialog })));

export function CheckoutLink({ choice, ...props }) {
  const location = useLocation();
  return <Link {...props} to={checkoutPath(location, choice)} state={location.state} />;
}

export function Checkout({ choice, payment }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { loaded, signedIn, me, error: accountError, reload: retryAccount } = useMe();
  const { data, loading, error, reload } = useApi(me ? "/packages" : null, []);
  const history = useApi(payment && me ? "/me/payments" : null, []);
  const plans = Array.isArray(data) ? data.filter(p => p.active !== false && p.price > 0) : [];
  const order = payment && Array.isArray(history.data) && history.data.find(p => p.id === payment);
  const plan = payment ? plans.find(p => p.id === order?.package_id) : checkoutPlan(plans, choice);
  const close = () => navigate(checkoutPath(location), { replace: true, state: location.state });

  // Resume only a payment returned by this member's history, before mounting PayDialog.
  useEffect(() => {
    if (!order || !plan || !me) return;
    localStorage.setItem("oa-payment:" + me.user_id + ":" + plan.id, order.id);
    navigate(checkoutPath(location, "plan:" + plan.id), { replace: true, state: location.state });
  }, [order, plan, me, location, navigate]);

  if (!loaded) return null;
  if (!signedIn) return <Navigate to={authPath("/sign-in", payment ? null : checkoutPath(location, choice))} replace />;
  if (plan && !payment) return <SelectedPlan key={plan.id} plan={plan} covered={me.sports?.includes(choice)} onClose={close} />;

  const choosing = choice === "plans";
  const pending = !me || loading || history.loading || (payment && plan);
  const retry = accountError ? retryAccount : error ? reload : history.error ? history.reload : null;
  let message = choosing ? "Select a plan to continue to payment." : "This plan is unavailable. Choose another plan below.";
  if (accountError) message = "Couldn’t verify your account.";
  else if (error) message = "Couldn’t load plans.";
  else if (pending) message = "Loading checkout…";
  else if (payment) message = "Could not resume this checkout. Check your payment history before paying again.";
  else if (!plans.length) message = "No plans are available right now.";
  return (
    <Dialog open onOpenChange={open => !open && close()}>
      <DialogContent data-lenis-prevent className="max-h-[90dvh] overflow-y-auto bg-[#0a100d] border-white/10 text-white !w-[calc(100%-24px)] max-w-md !p-5">
        <DialogTitle className="font-display text-2xl">{choosing ? "Choose your plan" : "Checkout"}</DialogTitle>
        <DialogDescription className="text-zinc-300" role="status">{message}</DialogDescription>
        {retry ? (
          <button type="button" className="btn-green rounded-lg py-3" onClick={() => retry()}>Retry</button>
        ) : !payment && !pending && plans.map(p => (
          <CheckoutLink key={p.id} choice={"plan:" + p.id} replace
            className="flex items-center gap-2 rounded-xl border border-white/10 p-3 hover:border-green">
            <span className="flex-1 font-semibold">{p.name}<span className="block text-sm font-normal text-zinc-400">{p.days} {p.days === 1 ? "day" : "days"}</span></span>
            <strong className="text-green whitespace-nowrap">KSh {p.price.toLocaleString("en-KE")}</strong>
            <ChevronRight size={17} aria-hidden />
          </CheckoutLink>
        ))}
      </DialogContent>
    </Dialog>
  );
}

function SelectedPlan({ plan, covered, onClose }) {
  // Check access only on entry. A successful payment must keep its confirmation visible.
  const [alreadyCovered] = useState(covered);
  const location = useLocation();
  if (alreadyCovered) return <Navigate to={checkoutPath(location)} replace state={location.state} />;
  return <Suspense fallback={null}><PayDialog plan={plan} onClose={onClose} /></Suspense>;
}
