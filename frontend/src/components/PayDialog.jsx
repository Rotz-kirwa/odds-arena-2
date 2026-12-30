import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { Loader2, CheckCircle2, XCircle, Smartphone, Receipt } from "lucide-react";
import { api, errMsg, useApi } from "../lib/api";
import { useMe } from "../lib/me";

export const PayDialog = ({ plan, onClose }) => {
  const { me } = useMe();
  return plan && me ? <Checkout key={me.user_id + plan.id} plan={plan} onClose={onClose} /> : null;
};

function Checkout({ plan, onClose }) {
  const { me, reload } = useMe();
  const { data: methods, loading, error, reload: retry } = useApi("/payments/methods", null);
  const storageKey = "oa-payment:" + me.user_id + ":" + plan.id;
  const [mode, setMode] = useState("stk");
  const [phone, setPhone] = useState((me.phone || "").replace("+254", "0"));
  const [code, setCode] = useState("");
  const [id, setId] = useState(() => localStorage.getItem(storageKey));
  const [state, setState] = useState(id ? "pending" : "idle");
  const [msg, setMsg] = useState("");
  const submitting = useRef(false);
  const busy = ["starting", "pending"].includes(state);
  const man = methods?.manual;

  useEffect(() => {
    if (!id || state !== "pending") return;
    const controller = new AbortController();
    const start = Date.now();
    let timer;
    const check = async () => {
      try {
        const { data } = await api.get("/payments/" + id, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (data.status === "success" || data.status === "failed") {
          localStorage.removeItem(storageKey);
          localStorage.removeItem(storageKey + ":attempt");
          const paid = data.status === "success";
          setState(paid ? "paid" : "failed");
          setMsg(paid ? "Payment confirmed. Premium activated." : data.failure || "Payment failed");
          if (paid) reload();
          return;
        }
        if (data.status === "review") {
          setState("review");
          setMsg("Your payment needs confirmation. Check your payment history before paying again.");
          return;
        }
      } catch (e) {
        if (controller.signal.aborted) return;
      }
      if (Date.now() - start >= 600000) {
        setState("review");
        setMsg("Confirmation is taking longer than expected. Your payment is still being checked.");
      } else timer = setTimeout(check, 5000);
    };
    timer = setTimeout(check, 1500);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, state, reload, storageKey]);

  const submit = async (e) => {
    e.preventDefault();
    if (submitting.current || busy || state === "paid") return;
    if (state === "review" && mode === "stk") { setState("pending"); return; }
    submitting.current = true;
    setState("starting"); setMsg("");
    try {
      if (mode === "stk") {
        const attemptKey = storageKey + ":attempt";
        const checkout_id = localStorage.getItem(attemptKey) || crypto.randomUUID();
        localStorage.setItem(attemptKey, checkout_id);
        const { data } = await api.post("/payments/stk", { phone, package_id: plan.id, checkout_id });
        localStorage.setItem(storageKey, data.id);
        setId(data.id);
        setState("pending"); setMsg("Check your phone and enter your M-Pesa PIN.");
      } else {
        await api.post("/payments/verify-code", { code, package_id: plan.id });
        localStorage.removeItem(storageKey);
        localStorage.removeItem(storageKey + ":attempt");
        setState("paid"); setMsg("Payment verified. Premium activated."); reload();
      }
    } catch (err) {
      if ([400, 422].includes(err.response?.status)) localStorage.removeItem(storageKey + ":attempt");
      setState("failed"); setMsg(errMsg(err, "Unable to confirm. Retry this checkout to check its status."));
    } finally { submitting.current = false; }
  };

  return (
    <Dialog open={!!plan} onOpenChange={(o) => !o && state !== "starting" && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto bg-[#0a100d] border-white/10 text-white max-w-md" data-testid="pay-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Pay with M-Pesa</DialogTitle>
          <DialogDescription className="text-zinc-300">{plan?.name} — <span className="text-green font-semibold">KSh {plan?.price}</span> for {plan?.days} day(s)</DialogDescription>
        </DialogHeader>
        {!id && loading ? <p role="status">Checking payment methods…</p> : !id && error ? <button onClick={retry}>Retry loading payment options</button> : !id && !methods?.stk ? <p className="text-sm text-zinc-300" data-testid="pay-unavailable">Payments are being set up. Please try again shortly.</p> : (
          <form onSubmit={submit} className="space-y-4 mt-1">
            <div className="grid grid-cols-2 gap-2">
              {[["stk", "STK push", Smartphone], ["code", "I already paid", Receipt]].map(([k, l, I]) => (
                <button type="button" disabled={busy || state === "paid" || (k === "code" && !man)} key={k} onClick={() => setMode(k)} data-testid={`pay-mode-${k}`} className={`rounded-lg py-2.5 text-sm flex items-center justify-center gap-2 ${mode === k ? "bg-[var(--green)] text-black font-semibold" : "panel text-zinc-200"}`}><I size={16} />{l}</button>
              ))}
            </div>
            {mode === "stk" ? (
              <label className="block"><span className="text-sm text-zinc-200">M-Pesa phone number</span>
                <input disabled={busy || state === "paid" || state === "review"} required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" inputMode="tel" data-testid="pay-phone-input" className="mt-2 w-full panel !rounded-lg px-4 py-3.5 bg-transparent outline-none focus:border-[var(--green)]" /></label>
            ) : (
              <>
                {man && <div className="panel p-3 text-sm text-zinc-200" data-testid="pay-manual-details">Use your verified account phone. Pay KSh {plan?.price} to <b className="text-green">{man.type === "till" ? "Till" : man.type === "bank" ? "Bank paybill" : "Paybill"} {man.short_code}</b>{man.account_number ? <> · Account <b className="text-green">{man.account_number}</b></> : null}, then enter the code from your M-Pesa SMS.</div>}
                <label className="block"><span className="text-sm text-zinc-200">M-Pesa transaction code</span>
                  <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. UL3PB4DAYY" data-testid="pay-code-input" className="mt-2 w-full panel !rounded-lg px-4 py-3.5 bg-transparent outline-none uppercase" /></label>
              </>
            )}
            <button disabled={busy || state === "paid"} data-testid="pay-submit-btn" className="w-full btn-green rounded-lg py-3.5 flex items-center justify-center gap-2 disabled:opacity-60">
              {busy && <Loader2 size={18} className="animate-spin" />}{state === "paid" ? "Paid" : state === "review" && mode === "stk" ? "Check status" : state === "pending" ? "Waiting for confirmation…" : mode === "stk" ? `Pay KSh ${plan?.price ?? ""}` : "Verify payment"}
            </button>
            {msg && <p role="status" data-testid="pay-status-msg" className={`text-sm flex items-start gap-2 ${state === "paid" ? "text-green" : state === "failed" ? "text-red-400" : "text-zinc-200"}`}>{state === "paid" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : state === "failed" ? <XCircle size={16} className="mt-0.5 shrink-0" /> : null}{msg}</p>}
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
