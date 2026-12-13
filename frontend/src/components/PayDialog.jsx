import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { Loader2, CheckCircle2, XCircle, Smartphone } from "lucide-react";
import { api } from "../lib/api";

export const PayDialog = ({ plan, onClose }) => {
  const [phone, setPhone] = useState("");
  const [state, setState] = useState("idle");
  const [msg, setMsg] = useState("");
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []);
  useEffect(() => { if (plan) { setState("idle"); setMsg(""); } }, [plan]);

  const poll = (cid) => {
    const started = Date.now();
    timer.current = setInterval(async () => {
      try {
        const { data } = await api.get(`/payments/${cid}`);
        if (data?.status === "completed") { clearInterval(timer.current); setState("paid"); setMsg(`Paid — receipt ${data.receipt}. Your plan is active on this number.`); }
        if (data?.status === "failed") { clearInterval(timer.current); setState("failed"); setMsg(data.result_description || "Payment was not completed"); }
      } catch { /* keep polling */ }
      if (Date.now() - started > 120000) { clearInterval(timer.current); setState("failed"); setMsg("No confirmation yet. If you paid, check your access again shortly."); }
    }, 3000);
  };

  const pay = async (e) => {
    e.preventDefault();
    setState("starting"); setMsg("");
    try {
      const { data } = await api.post("/payments/stk", { phone, plan_id: plan.id });
      setState("pending"); setMsg("Check your phone and enter your M-Pesa PIN to confirm.");
      poll(data.checkout_request_id);
    } catch (err) {
      const d = err?.response?.data?.detail;
      setState("failed"); setMsg(Array.isArray(d) ? "Enter a valid Kenyan number, e.g. 0712345678" : d || "Could not start payment");
    }
  };

  return (
    <Dialog open={!!plan} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-[#0a100d] border-white/10 text-white max-w-md" data-testid="pay-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Pay with M-Pesa</DialogTitle>
          <DialogDescription className="text-zinc-300">{plan?.title} {plan?.subTitle || "Predictions"} — <span className="text-green font-semibold">KSh {plan?.price}</span> {plan?.per}</DialogDescription>
        </DialogHeader>
        <form onSubmit={pay} className="space-y-4 mt-2">
          <label className="block">
            <span className="text-sm text-zinc-200">M-Pesa phone number</span>
            <span className="mt-2 flex items-center gap-2 panel !rounded-lg px-4 focus-within:border-[var(--green)]">
              <Smartphone size={18} className="text-zinc-400" />
              <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" inputMode="tel" data-testid="pay-phone-input" className="bg-transparent outline-none py-3.5 w-full" />
            </span>
          </label>
          <button disabled={state === "starting" || state === "pending"} data-testid="pay-submit-btn" className="w-full btn-green rounded-lg py-3.5 flex items-center justify-center gap-2 disabled:opacity-60">
            {(state === "starting" || state === "pending") && <Loader2 size={18} className="animate-spin" />}
            {state === "pending" ? "Waiting for confirmation…" : `Pay KSh ${plan?.price ?? ""}`}
          </button>
          {msg && (
            <p data-testid="pay-status-msg" className={`text-sm flex items-start gap-2 ${state === "paid" ? "text-green" : state === "failed" ? "text-red-400" : "text-zinc-200"}`}>
              {state === "paid" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : state === "failed" ? <XCircle size={16} className="mt-0.5 shrink-0" /> : null}{msg}
            </p>
          )}
          <p className="text-xs text-zinc-400">Your plan is linked to the phone number that pays. No account needed.</p>
        </form>
      </DialogContent>
    </Dialog>
  );
};
