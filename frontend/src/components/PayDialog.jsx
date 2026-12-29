import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { Loader2, CheckCircle2, XCircle, Smartphone, Receipt } from "lucide-react";
import { api, errMsg, useApi } from "../lib/api";
import { useMe } from "../lib/me";

export const PayDialog = ({ plan, onClose }) => {
  const { me, reload } = useMe();
  const { data: methods } = useApi(plan ? "/payments/methods" : null, { stk: false, manual: null });
  const [mode, setMode] = useState("stk");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [state, setState] = useState("idle");
  const [msg, setMsg] = useState("");
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []);
  useEffect(() => { if (plan) { setState("idle"); setMsg(""); setPhone((me?.phone || "").replace("+254", "0")); } }, [plan, me]);

  const done = (text) => { clearInterval(timer.current); setState("paid"); setMsg(text); reload(); };
  const poll = (id) => {
    const started = Date.now();
    timer.current = setInterval(async () => {
      try {
        const { data } = await api.get(`/payments/${id}`);
        if (data?.status === "success") done(`Paid — M-Pesa code ${data.mpesa_code || ""}. Premium is active.`);
        if (data?.status === "failed") { clearInterval(timer.current); setState("failed"); setMsg(data.failure || "Payment was not completed"); }
      } catch { /* keep polling */ }
      if (Date.now() - started > 180000) { clearInterval(timer.current); setState("failed"); setMsg("No confirmation yet. If you paid, use \"I already paid\" with your M-Pesa code."); }
    }, 4000);
  };

  const submit = async (e) => {
    e.preventDefault();
    setState("starting"); setMsg("");
    try {
      if (mode === "stk") {
        const { data } = await api.post("/payments/stk", { phone, package_id: plan.id });
        setState("pending"); setMsg("Check your phone and enter your M-Pesa PIN.");
        poll(data.id);
      } else {
        const { data } = await api.post("/payments/verify-code", { code, package_id: plan.id });
        done(`Payment verified. ${data?.subscription?.package || "Premium"} is active.`);
      }
    } catch (err) { setState("failed"); setMsg(errMsg(err, "Could not complete payment")); }
  };
  const busy = state === "starting" || state === "pending";
  const man = methods?.manual;

  return (
    <Dialog open={!!plan} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-[#0a100d] border-white/10 text-white max-w-md" data-testid="pay-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Pay with M-Pesa</DialogTitle>
          <DialogDescription className="text-zinc-300">{plan?.name} — <span className="text-green font-semibold">KSh {plan?.price}</span> for {plan?.days} day(s)</DialogDescription>
        </DialogHeader>
        {!methods?.stk ? <p className="text-sm text-zinc-300" data-testid="pay-unavailable">Payments are being set up. Please try again shortly.</p> : (
          <form onSubmit={submit} className="space-y-4 mt-1">
            <div className="grid grid-cols-2 gap-2">
              {[["stk", "STK push", Smartphone], ["code", "I already paid", Receipt]].map(([k, l, I]) => (
                <button type="button" key={k} onClick={() => setMode(k)} data-testid={`pay-mode-${k}`} className={`rounded-lg py-2.5 text-sm flex items-center justify-center gap-2 ${mode === k ? "bg-[var(--green)] text-black font-semibold" : "panel text-zinc-200"}`}><I size={16} />{l}</button>
              ))}
            </div>
            {mode === "stk" ? (
              <label className="block"><span className="text-sm text-zinc-200">M-Pesa phone number</span>
                <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" inputMode="tel" data-testid="pay-phone-input" className="mt-2 w-full panel !rounded-lg px-4 py-3.5 bg-transparent outline-none focus:border-[var(--green)]" /></label>
            ) : (
              <>
                {man && <div className="panel p-3 text-sm text-zinc-200" data-testid="pay-manual-details">Pay KSh {plan?.price} to <b className="text-green">{man.type === "till" ? "Till" : man.type === "bank" ? "Bank paybill" : "Paybill"} {man.short_code}</b>{man.account_number ? <> · Account <b className="text-green">{man.account_number}</b></> : null}, then enter the code from your M-Pesa SMS.</div>}
                <label className="block"><span className="text-sm text-zinc-200">M-Pesa transaction code</span>
                  <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. UL3PB4DAYY" data-testid="pay-code-input" className="mt-2 w-full panel !rounded-lg px-4 py-3.5 bg-transparent outline-none uppercase" /></label>
              </>
            )}
            <button disabled={busy || state === "paid"} data-testid="pay-submit-btn" className="w-full btn-green rounded-lg py-3.5 flex items-center justify-center gap-2 disabled:opacity-60">
              {busy && <Loader2 size={18} className="animate-spin" />}{state === "pending" ? "Waiting for confirmation…" : mode === "stk" ? `Pay KSh ${plan?.price ?? ""}` : "Verify payment"}
            </button>
            {msg && <p data-testid="pay-status-msg" className={`text-sm flex items-start gap-2 ${state === "paid" ? "text-green" : state === "failed" ? "text-red-400" : "text-zinc-200"}`}>{state === "paid" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : state === "failed" ? <XCircle size={16} className="mt-0.5 shrink-0" /> : null}{msg}</p>}
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
