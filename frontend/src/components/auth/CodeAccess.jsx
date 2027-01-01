import { useEffect, useRef, useState } from "react";
import { useSignIn } from "@clerk/react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { KeyRound, Mail, Smartphone } from "lucide-react";
import { authPath } from "../../lib/checkout";
import { useMe } from "../../lib/me";
import { PASSWORD_MIN_LENGTH } from "./passwordPolicy";

const field = "block w-full mt-2 rounded-lg bg-black/30 border border-white/20 p-3 focus:border-green";
const regions = process.env.REACT_APP_SMS_REGIONS;

async function check(request) {
  const { error } = await request;
  if (error) throw error;
}

export default function CodeAccess({ checkout, reset }) {
  const { signedIn } = useMe();
  const { signIn } = useSignIn();
  const navigate = useNavigate();
  const [phone, setPhone] = useState(false);
  const [step, setStep] = useState("identify");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const pending = useRef(false);

  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  if (signedIn) return <Navigate to={checkout || "/account"} replace />;
  const method = reset
    ? (phone ? signIn?.resetPasswordPhoneCode : signIn?.resetPasswordEmailCode)
    : (phone ? signIn?.phoneCode : signIn?.emailCode);
  const identify = step === "identify";
  const verify = step === "verify";
  const title = identify ? (reset ? "Forgot password?" : "Sign in with a code")
    : verify ? "Enter your code" : "Create a new password";

  async function submit(event) {
    event.preventDefault();
    if (pending.current || !method) return;
    const values = new FormData(event.currentTarget);
    const resend = event.nativeEvent.submitter?.value === "resend";
    if (resend && seconds) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (identify || resend) {
        if (identify) {
          const input = values.get("identifier").trim();
          const identifier = phone ? input.replace(/[\s()-]/g, "") : input;
          if (phone && !/^\+[1-9]\d{7,14}$/.test(identifier)) {
            setError("Enter your number with + and the country code.");
            return;
          }
          await check(signIn.create({ identifier }));
        }
        await check(method.sendCode());
        setStep("verify");
        setSeconds(30);
        return;
      }
      if (verify) {
        await check(method.verifyCode({ code: values.get("code").trim() }));
        if (reset && signIn.status === "needs_new_password") {
          setStep("password");
          return;
        }
      } else {
        const password = values.get("password");
        if (password !== values.get("confirmation")) {
          setError("The passwords don’t match.");
          return;
        }
        await check(method.submitPassword({ password, signOutOfOtherSessions: true }));
      }
      if (signIn.status === "complete") {
        await check(signIn.finalize({ navigate: () => navigate(checkout || "/account", { replace: true }) }));
      } else {
        // Leave additional authentication factors to Clerk's full sign-in flow.
        navigate(authPath("/sign-in?email", checkout), { replace: true });
      }
    } catch (err) {
      const issue = err.errors?.[0] || err;
      if (issue.code === "too_many_requests" || err.status === 429) {
        setError("Too many attempts. Please wait before trying again.");
      } else if (identify || resend) {
        setError("Couldn’t send a code. Check your account details or try another sign-in method.");
      } else if (verify) {
        setError("Couldn’t verify the code. Try again or request a new one.");
      } else {
        setError(issue.longMessage || "Couldn’t update your password. Please try again.");
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="panel p-6 w-full max-w-[25rem] text-sm">
      <KeyRound className="text-green mb-3" size={24} />
      <h1 className="font-display font-bold text-2xl">{title}</h1>
      <p className="mt-2 text-zinc-300" role="status">
        {identify ? "Enter the email address or phone number linked to your account."
          : verify ? `Check your ${phone ? "text messages" : "email"} for a one-time ${reset ? "reset" : "sign-in"} code.`
          : `Use at least ${PASSWORD_MIN_LENGTH} characters. This will sign you out on other devices.`}
      </p>
      <form key={step} className="mt-5 space-y-4" onSubmit={submit}>
        {identify ? <>
          <div className="flex rounded-lg bg-white/5 p-1" role="group" aria-label="Send code by">
            {[[false, Mail, "Email"], [true, Smartphone, "Phone"]].map(([sms, Icon, label]) => (
              <button key={label} type="button" disabled={busy} aria-pressed={sms === phone}
                className={`flex flex-1 items-center justify-center gap-2 py-2 rounded-md ${sms === phone ? "bg-white/10 text-green" : "text-zinc-300"}`}
                onClick={() => { setPhone(sms); setError(""); }}>
                <Icon size={16} aria-hidden />{label}
              </button>
            ))}
          </div>
          {phone && regions && <p className="text-zinc-300">SMS is limited to {regions}.</p>}
          <label className="block">{phone ? "Phone number with country code" : "Email address"}
            <input className={field} key={String(phone)} type={phone ? "tel" : "email"} name="identifier"
              autoComplete={phone ? "tel" : "email"} placeholder={phone ? "+1 201 555 0100" : "you@example.com"} required disabled={busy} />
          </label>
          <div id="clerk-captcha" />
        </> : verify ? (
          <label className="block">Verification code
            <input name="code" className={field} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
          </label>
        ) : <>
          <label className="block">New password
            <input className={field} type="password" autoComplete="new-password" name="password" minLength={PASSWORD_MIN_LENGTH} required />
          </label>
          <label className="block">Confirm new password
            <input className={field} type="password" autoComplete="new-password" name="confirmation" minLength={PASSWORD_MIN_LENGTH} required />
          </label>
        </>}
        {error && <p className="text-red-300" role="alert">{error}</p>}
        <button className="btn-green rounded-lg p-3 w-full disabled:opacity-60" disabled={busy || !method}>
          {busy ? "Please wait…" : identify ? (reset ? "Send reset code" : "Send sign-in code") : verify ? "Verify code" : "Update password"}
        </button>
        {verify && <div className="flex justify-between gap-3 text-green">
          <button type="button" disabled={busy} onClick={() => { setError(""); setStep("identify"); }}>Change details</button>
          <button value="resend" disabled={busy || seconds > 0} formNoValidate className="disabled:text-zinc-400">
            {seconds > 0 ? `Resend in ${seconds}s` : "Resend code"}
          </button>
        </div>}
      </form>
      <Link to={authPath("/sign-in?email", checkout)} className="block text-center text-green mt-6">Back to sign in</Link>
    </section>
  );
}
