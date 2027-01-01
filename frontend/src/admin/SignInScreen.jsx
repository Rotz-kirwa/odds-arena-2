import { useEffect, useState } from "react";
import { useSignIn } from "@clerk/react";
import { ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { AdminLogo } from "./Shell";
import { useStaff } from "./lib/session";
import { api } from "./lib/api";
import { Btn, Field, Input } from "./ui";

export const SignInScreen = () => {
  const { signIn } = useSignIn();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = async () => {
    if (busy || !signIn || (sentTo && wait)) return;
    const address = email.trim().toLowerCase();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/admin/auth/check", { email: address });
      if (!data?.allowed) throw new Error();
      const attempt = await signIn.emailCode.sendCode({ emailAddress: address });
      if (attempt.error) throw attempt.error;
      setSentTo(address);
      setCode("");
      setWait(60);
    } catch (e) {
      const status = e.response?.status || e.status;
      if (status === 403) setError("Use an authorized admin email address.");
      else if (status === 429) setError("Please wait before requesting another code.");
      else setError("We couldn’t send a code. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (busy || !signIn || code.length !== 6) return;
    setBusy(true);
    setError("");
    try {
      const result = await signIn.emailCode.verifyCode({ code });
      if (result.error) {
        setError("That code is invalid or expired. Check your inbox or request a new code.");
        return;
      }
      if (signIn.status !== "complete") {
        setError("Clerk requires additional verification. Contact your administrator.");
        return;
      }
      const session = await signIn.finalize({ navigate: () => {} });
      if (session.error) throw session.error;
    } catch {
      setError("Couldn’t finish signing in. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const Icon = sentTo ? Mail : ShieldCheck;
  return (
    <main className="oa-admin a-grid-bg min-h-screen grid place-items-center p-4" data-testid="admin-sign-in">
      <div className="w-full max-w-md min-w-0">
        <div className="flex justify-center mb-8"><AdminLogo /></div>
        <section className="a-panel p-6 sm:p-9" aria-labelledby="admin-title">
          <span className="grid place-items-center w-12 h-12 rounded-xl bg-green-400/10 text-[var(--a-green)]"><Icon size={25} /></span>
          <h1 id="admin-title" className="font-display font-bold text-2xl mt-5">{sentTo ? "Check your email" : "Admin sign-in"}</h1>
          <p className="text-sm text-zinc-400 mt-2 break-words" aria-live="polite">
            {sentTo ? <>Enter the six-digit code sent to <strong className="text-zinc-100">{sentTo}</strong>.</> :
              "Enter your admin email to receive a one-time sign-in code."}
          </p>
          <form className="mt-6 space-y-5" onSubmit={(e) => { e.preventDefault(); if (sentTo) verify(); else send(); }}>
            {sentTo ? (
              <Field label="Verification code">
                <Input key="code" name="code" autoFocus autoComplete="one-time-code" inputMode="numeric"
                  pattern="[0-9]{6}" maxLength={6} required value={code} disabled={busy}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000" className="text-center mono !text-xl tracking-[0.32em] !py-3" />
              </Field>
            ) : (
              <Field label="Admin email">
                <Input key="email" type="email" name="email" autoComplete="email" autoCapitalize="none" required
                  placeholder="you@example.com" value={email} maxLength={254} disabled={busy}
                  onChange={(e) => setEmail(e.target.value)} className="!text-base !py-3" />
              </Field>
            )}
            {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
            <Btn type="submit" className="w-full !py-3" disabled={!signIn || busy || (sentTo ? code.length !== 6 : !email.trim())}>
              {busy ? "Please wait…" : sentTo ? "Verify and sign in" : "Send code"} <ArrowRight size={17} />
            </Btn>
          </form>
          {sentTo && <div className="flex items-center justify-between mt-5 text-sm gap-3 flex-wrap">
            <button type="button" className="text-zinc-300" disabled={busy} onClick={async () => {
              await signIn.reset();
              setSentTo(""); setCode(""); setError("");
            }}>Change email</button>
            <button type="button" className="text-[var(--a-green)] disabled:text-zinc-400" disabled={busy || wait > 0}
              onClick={send}>{wait ? `Resend in ${wait}s` : "Resend code"}</button>
          </div>}
        </section>
      </div>
    </main>
  );
};

export const Denied = () => {
  const { signOut } = useStaff();
  return (
    <main className="oa-admin min-h-screen grid place-items-center p-6" data-testid="admin-denied">
      <div className="a-panel p-8 max-w-md text-center">
        <div className="flex justify-center"><AdminLogo /></div>
        <h1 className="font-display text-xl font-bold mt-6">Admin sign-in required</h1>
        <p className="text-sm text-zinc-300 mt-2">Sign out and request a code using an authorized admin email.</p>
        <Btn className="mt-6" onClick={signOut} data-testid="admin-denied-sign-out">Sign out</Btn>
      </div>
    </main>
  );
};
