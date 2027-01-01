import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { Loader2, Check, CheckCircle2, XCircle, Receipt, CreditCard, LockKeyhole } from "lucide-react";
import { api, errMsg, useApi } from "../lib/api";
import { useMe } from "../lib/me";

export const PayDialog = ({ plan, onClose }) => {
  const { me } = useMe();
  return plan && me ? <Checkout key={me.user_id + plan.id} plan={plan} onClose={onClose} /> : null;
};

const inputClass = "mt-2 w-full panel !rounded-lg px-4 py-3 bg-transparent outline-none focus:border-[var(--green)]";
const submitClass = "w-full btn-green rounded-lg py-3.5 flex items-center justify-center gap-2 disabled:opacity-60";
const forget = key => {
  localStorage.removeItem(key);
  localStorage.removeItem(key + ":attempt");
};

function PaymentBrand({ mpesa }) {
  if (mpesa) return (
    <span aria-hidden className="inline-flex items-center text-[#399638] font-display font-black tracking-tight text-[clamp(18px,5.6vw,26px)]">
      M
      <svg viewBox="0 0 24 42" className="w-[0.85em] mx-px">
        <path d="M18 6V1h2v6" stroke="#a7afa4" fill="#dce5d6" />
        <rect x="3" y="5" width="18" height="36" rx="3" fill="#dce5d6" stroke="#b7c6b2" />
        <rect x="5" y="10" width="14" height="20" rx="1" fill="white" />
        <path d="M0 25c8-1 10-6 11-12l13 6c-5 6-14 8-24 6" fill="#e32635" />
      </svg>
      PESA
    </span>
  );
  return (
    <span className="inline-flex items-center gap-2">
      <span className="sr-only">Visa · Mastercard</span>
      <span aria-hidden className="font-display font-black italic tracking-tighter text-[#1434cb] text-[clamp(20px,6.2vw,29px)]">VISA</span>
      <svg aria-hidden viewBox="0 0 38 24" className="w-8 min-[380px]:w-10">
        <circle cx="12" cy="12" r="12" fill="#eb001b" />
        <circle cx="26" cy="12" r="12" fill="#f79e1b" />
        <path d="M19 2.253a12 12 0 0 1 0 19.494 12 12 0 0 1 0-19.494" fill="#ff5f00" />
      </svg>
    </span>
  );
}

function PaymentMethods({ mode, choose, manual, busy }) {
  return (
    <fieldset disabled={busy} className="min-w-0">
      <legend className="mb-2.5 text-sm font-semibold">Payment method</legend>
      <div className="grid grid-cols-2 gap-3">
        {["stk", "card"].map(key => {
          const mpesa = key === "stk";
          const selected = key === mode;
          return (
            <button key={key} type="button" aria-pressed={selected} data-testid={"pay-mode-" + key}
              onClick={() => choose(key)}
              className={`relative grid grid-rows-[1fr_auto] aspect-[4/3] min-h-[116px] w-full min-w-0 bg-white transition-shadow focus-visible:outline-offset-4
                ${selected ? "ring-2 ring-[#2edb4b] ring-offset-2 ring-offset-[#0a100d]" : "hover:ring-2 hover:ring-white/60"}`}>
              <span aria-hidden className={`absolute top-1.5 left-1.5 grid size-5 place-items-center rounded-full border-2
                ${selected ? "bg-[#237a38] border-[#237a38] text-white" : "border-zinc-400"}`}>
                {selected && <Check size={14} strokeWidth={3.5} />}
              </span>
              {!mpesa && (
                <span className="absolute top-0 right-0 bg-red-700 text-white pl-3.5 pr-2 py-1 text-[11px] min-[380px]:text-xs font-bold [clip-path:polygon(9px_0,100%_0,100%_100%,9px_100%,0_50%)]">Unavailable</span>
              )}
              <span className="grid place-items-center pt-5">
                <PaymentBrand mpesa={mpesa} />
              </span>
              <span className="grid place-items-center bg-[#437b38] text-white font-semibold text-[13px] min-[380px]:text-sm min-h-10 sm:min-h-12">
                {mpesa ? "M-Pesa" : "Credit / Debit Card"}
              </span>
            </button>
          );
        })}
      </div>
      {manual && <button type="button" data-testid="pay-mode-code" aria-pressed={mode === "code"} onClick={() => choose("code")}
        className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-lg border border-white/10 px-3 text-left text-sm hover:bg-white/5 aria-pressed:border-[#2edb4b]">
        <Receipt size={17} className="shrink-0 text-green" aria-hidden />
        <span className="flex-1"><span className="hidden min-[360px]:inline">Already paid? </span><span className="text-green font-semibold">Verify M-Pesa code</span></span>
        {mode === "code" && <CheckCircle2 size={17} className="text-green" aria-hidden />}
      </button>}
    </fieldset>
  );
}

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

  const finish = useCallback((paid, message) => {
    forget(storageKey);
    setId(null);
    setCode("");
    setMode("stk");
    setState(paid ? "paid" : "failed");
    setMsg(paid ? "Payment confirmed. Premium activated." : message || "Payment failed");
    if (paid) reload();
  }, [storageKey, reload]);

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
          finish(data.status === "success", data.failure);
          return;
        }
        if (data.method === "hosted") {
          // Older hosted orders can still be verified or closed.
          setMode("hosted"); setState("receipt");
          setMsg(""); return;
        }
        if (data.status === "review") {
          setState("review");
          setMsg("Your payment needs confirmation. Check your payment history before paying again.");
          return;
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e.response?.status === 404) {
          finish(false, "Checkout not found. Check your payment history.");
          return;
        }
      }
      if (Date.now() - start >= 600000) {
        setState("review");
        setMsg("Confirmation is taking longer than expected. Your payment is still being checked.");
      } else timer = setTimeout(check, 5000);
    };
    timer = setTimeout(check, 1500);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, state, finish]);

  const submit = async (e) => {
    e.preventDefault();
    if (submitting.current || busy || state === "paid" || mode === "card") return;
    if (state === "review" && mode === "stk") { setState("pending"); return; }
    submitting.current = true;
    setState("starting"); setMsg("");
    try {
      if (mode === "code") {
        await api.post("/payments/verify-code", { code, package_id: plan.id });
        finish(true);
      } else if (mode === "hosted" && id) {
        const { data } = await api.post("/payments/" + id + "/confirm", { reference: code.trim() });
        if (data.status === "success") finish(true);
        else { setState("receipt"); setMsg("Payment needs review. Check your history before paying again."); }
      } else if (mode === "stk") {
        const attemptKey = storageKey + ":attempt";
        const checkout_id = localStorage.getItem(attemptKey) || crypto.randomUUID();
        localStorage.setItem(attemptKey, checkout_id);
        const { data } = await api.post("/payments/stk", { phone, package_id: plan.id, checkout_id });
        localStorage.setItem(storageKey, data.id);
        setId(data.id);
        setState("pending");
        if (data.status === "queued") setMsg("Approve the M-Pesa prompt on your phone.");
      }
    } catch (err) {
      if ([400, 404, 422, 503].includes(err.response?.status)) localStorage.removeItem(storageKey + ":attempt");
      setState(id && mode === "hosted" ? "receipt" : id ? "review" : "failed");
      setMsg(errMsg(err, "Unable to confirm. Retry this checkout to check its status."));
    } finally { submitting.current = false; }
  };

  const leave = async () => {
    if (busy) return;
    setState("starting");
    try {
      const { data } = await api.post("/payments/" + id + "/leave");
      if (data.status === "success") finish(true);
      else if (data.status === "failed") { finish(false); setState("idle"); setMsg(""); }
      else setState("pending");
    } catch (e) { setState("receipt"); setMsg(errMsg(e)); }
  };

  const choose = key => {
    if (busy || key === mode) return;
    setMode(key); setCode(""); setMsg(""); setState("idle");
  };
  const paid = state === "paid";
  const ready = methods?.stk || id || paid;

  return (
    <Dialog open onOpenChange={(o) => !o && state !== "starting" && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto bg-[#0a100d] border-white/10 text-white !w-[calc(100%-24px)] max-w-md !p-5 sm:!p-6" data-testid="pay-dialog">
        <DialogHeader className="!text-left">
          <DialogTitle className="font-display text-2xl">{paid ? "Payment received" : "Checkout"}</DialogTitle>
          <DialogDescription className="flex items-center justify-between gap-3 text-zinc-300">
            <span>{plan.name} · {plan.days} {plan.days === 1 ? "day" : "days"}</span>
            <strong className="text-green text-lg whitespace-nowrap">KSh {plan.price}</strong>
          </DialogDescription>
        </DialogHeader>
        {!ready && loading ? <p role="status">Checking payment methods…</p> : !ready ? (
          <div data-testid="pay-unavailable" className="text-sm text-zinc-300">
            {error || "Payment options are temporarily unavailable."}
            <button onClick={retry} className="block text-green py-2 font-semibold">Try again</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {!id && !paid && <PaymentMethods mode={mode} choose={choose} manual={man} busy={busy} />}
            {mode === "card" && (
              <p role="status" className="flex items-start gap-2 text-sm leading-5 text-zinc-200">
                <CreditCard size={18} aria-hidden className="shrink-0 mt-0.5 text-blue-300" />
                Card payments are unavailable. Select M-Pesa to pay by phone.
              </p>
            )}
            {!paid && mode === "stk" && !id && (
              <label className="block text-sm text-zinc-200">M-Pesa phone number
                <input disabled={busy} required type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)}
                  placeholder="0712 345 678" data-testid="pay-phone-input" className={inputClass} />
              </label>
            )}
            {!paid && mode === "code" && (
              <>
                {man?.short_code && <div className="panel p-3 text-sm text-zinc-200" data-testid="pay-manual-details">
                  Use your verified phone to pay KSh {plan.price} to <b className="text-green">{man.type === "till" ? "Till" : "Paybill"} {man.short_code}</b>
                  {man.account_number ? <> · Account <b className="text-green">{man.account_number}</b></> : null}.
                </div>}
                <label className="block text-sm text-zinc-200">M-Pesa code from your SMS
                  <input required disabled={busy} value={code} onChange={e => setCode(e.target.value.trim().toUpperCase())} placeholder="e.g. UL3PB4DAYY"
                    maxLength={12} data-testid="pay-code-input" className={inputClass + " uppercase"} />
                </label>
              </>
            )}
            {mode === "hosted" && !paid && <>
              <p className="text-sm text-zinc-300">If you already paid for this order, enter the M-Pesa code from your SMS.</p>
              {id && <label className="block text-sm text-zinc-200">M-Pesa transaction code
                <input required value={code} disabled={busy} onChange={e => setCode(e.target.value.trim().toUpperCase())} maxLength={12}
                  data-testid="pay-reference-input" className={inputClass} autoComplete="off" />
              </label>}
            </>}
            {mode !== "card" && <button disabled={busy || paid} data-testid="pay-submit-btn" className={submitClass}>
              {busy && <Loader2 size={18} className="animate-spin" />}{paid ? "Paid" : state === "review" && mode === "stk" ? "Check status" : state === "pending" ? "Waiting for confirmation…" : mode === "stk" ? "Pay KSh " + plan.price : "Verify payment"}
            </button>}
            {msg && <p role="status" data-testid="pay-status-msg" className={"text-sm flex items-start gap-2 " + (paid ? "text-green" : state === "failed" ? "text-red-400" : "text-zinc-200")}>{paid ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : state === "failed" ? <XCircle size={16} className="mt-0.5 shrink-0" /> : null}{msg}</p>}
            {state === "receipt" && <button type="button" className="text-sm text-zinc-300 underline" onClick={leave}>I haven’t paid — change method</button>}
            {state === "review" && mode === "stk" && <button type="button" className="text-sm text-green" onClick={() => setMode("code")}>Verify with M-Pesa code</button>}
          </form>
        )}
        {me.sms_picks && me.phone && <p className="text-xs leading-5 text-zinc-400">
          {plan.days === 1 ? "Your plan and top picks will be sent by SMS when available." :
            "Get top picks by SMS on activation and at midnight Nairobi time, or when picks are published."}
          {" "}We’ll use your verified number ending in {me.phone.slice(-4)}.
        </p>}
        <p className="flex items-center justify-center gap-1.5 text-xs text-zinc-400"><LockKeyhole size={13} /> PayHero · One-time payment</p>
      </DialogContent>
    </Dialog>
  );
};
