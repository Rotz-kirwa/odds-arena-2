import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { authPath } from "../../lib/checkout";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, LoaderCircle, Pencil, RefreshCw } from "lucide-react";
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString } from "libphonenumber-js/min";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "../ui/input-otp";
import { api, errMsg } from "../../lib/api";
import { PhoneAuth } from "./ClerkAuthProvider";

function crossOriginPreview() {
  try {
    return window.top.location.origin !== window.location.origin;
  } catch {
    return true;
  }
}

function countryOptions() {
  // Some embedded browsers lack region names. Keep every calling code usable.
  const codes = getCountries();
  try {
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    return codes.map(code => ({ code, label: names.of(code) || code }))
      .sort((a, b) => a.label.localeCompare(b.label));
  } catch {
    return codes.sort().map(code => ({ code, label: code }));
  }
}
const flag = country => String.fromCodePoint(...[...country].map(c => 127397 + c.charCodeAt(0)));

function mobileNumber(value, country) {
  const cleaned = value.replace(/[\s()-]/g, "");
  if (!/^\+?\d+$/.test(cleaned)) return null;
  const number = parsePhoneNumberFromString(cleaned, country);
  if (!number?.isPossible() || !/^\+[1-9]\d{7,14}$/.test(number.number)) return null;
  if (number.countryCallingCode === "254" && !/^[17]\d{8}$/.test(number.nationalNumber)) return null;
  return number;
}

export default function PhoneAccess({ checkout, join, enabled, existingLogin }) {
  const { activatePhone } = useContext(PhoneAuth);
  const navigate = useNavigate();
  const countries = useMemo(countryOptions, []);
  const [smsReady, setSmsReady] = useState(enabled);
  const [availability, setAvailability] = useState("SMS verification is temporarily unavailable.");
  const [country, setCountry] = useState("KE");
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState("");
  const [verified, setVerified] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const number = mobileNumber(phone, country);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  function editPhone(value) {
    setError("");
    const international = value.trim().startsWith("+") && mobileNumber(value, country);
    const region = international && (international.country || international.getPossibleCountries()[0]);
    if (region) {
      setCountry(region);
      setPhone(international.nationalNumber);
    } else {
      setPhone(value);
    }
  }

  async function checkAvailability() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const { data } = await api.get("/clerk/config", { withCredentials: true, timeout: 6000 });
      if (data?.onfon === true) setSmsReady(true);
      else setAvailability("SMS is still unavailable. Please try again later.");
    } catch {
      setAvailability("Couldn’t reach the server. Check your connection and retry.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function confirmSession(result) {
    // Verification consumes the code. Retry only the authenticated read.
    try {
      const { data } = await api.get("/me", { withCredentials: true, timeout: 10000 });
      if (!result.user_id || data?.user_id !== result.user_id) {
        setError("This browser opened a different account. Please sign out and try again.");
        return;
      }
      activatePhone();
      navigate(checkout || (result.created ? "/welcome" : "/account"), { replace: true });
    } catch (err) {
      setError(err.response?.status === 401
        ? "Your code was accepted, but this browser didn’t save the session. Allow cookies or open the site in a new tab."
        : "Your code was accepted. Retry the connection to finish signing in.");
    }
  }

  async function submit(event) {
    event.preventDefault();
    const resend = event.nativeEvent.submitter?.value === "resend";
    if (!smsReady || pending.current || (resend && wait)) return;
    if (!number) return setError("Enter a valid mobile number for your country.");
    if (!verified && challenge && !resend && code.length !== 6) return setError("Enter all six digits.");
    setBusy(true);
    pending.current = true;
    setError("");
    try {
      if (verified) return await confirmSession(verified);
      const phone = number.number;
      if (!challenge || resend) {
        const { data } = await api.post("/phone/send", { phone }, { withCredentials: true });
        setCode("");
        setChallenge(data.challenge);
        setWait(60);
      } else {
        const { data } = await api.post("/phone/verify", { challenge, phone, code,
          embedded: crossOriginPreview() }, { withCredentials: true });
        setVerified(data);
        setCode("");
        await confirmSession(data);
      }
    } catch (err) {
      setError(errMsg(err, "Phone verification is unavailable. Please try again later."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="w-full max-w-[405px] max-lg:pt-[3svh]" data-testid="phone-access">
      <h1 className="font-display font-extrabold text-[36px] leading-tight sm:text-[44px] tracking-tight">
        {verified ? <>Code <span className="text-green">accepted</span></>
          : challenge ? <>Enter <span className="text-green">code</span></>
          : join ? <>Sign <span className="text-green">up</span></> : <>Sign <span className="text-green">in</span></>}
      </h1>
      <p className="mt-2 text-zinc-300 text-[15px] sm:text-base leading-relaxed" role="status">
        {verified ? (busy ? "Opening your account…" : "Check your session to continue.")
          : challenge ? <>We sent six digits to <strong className="text-white">•••• {number.number.slice(-4)}</strong>. The code expires in five minutes.</>
          : join ? "We’ll text you a code, then a welcome message once your account is ready." : "We’ll text you a one-time code."}
      </p>
      <form className="mt-6 sm:mt-8" onSubmit={submit}>
        {verified ? null : !challenge ? <>
          <label htmlFor="mobile-number" className="text-sm font-semibold">Mobile number</label>
          <div className={`mt-2 flex h-14 items-center bg-[#101713] border rounded-xl transition-colors focus-within:border-[var(--green)] focus-within:ring-2 focus-within:ring-green-400/15 ${error ? "border-red-400" : "border-white/20"}`}>
            <div className={`relative items-center gap-1.5 px-3 sm:px-4 shrink-0 ${phone.trim().startsWith("+") ? "hidden" : "flex"}`}>
              <span aria-hidden className="text-xl">{flag(country)}</span>
              <span aria-hidden className="font-semibold">+{getCountryCallingCode(country)}</span>
              <ChevronDown aria-hidden size={15} className="text-zinc-400" />
              <select aria-label="Country calling code" className="absolute inset-x-0 w-full h-14 opacity-0 cursor-pointer" value={country} disabled={busy}
                onChange={event => { setCountry(event.target.value); setError(""); }}>
                {countries.map(({ code, label }) => <option key={code} value={code}>{label} (+{getCountryCallingCode(code)})</option>)}
              </select>
            </div>
            <div className="bg-white/15 w-px h-6 shrink-0" />
            <input className="w-full min-w-0 h-full px-3 outline-none bg-transparent text-[17px] tracking-wide placeholder:text-zinc-500"
              type="tel" id="mobile-number" name="phone" autoComplete="tel-national" required maxLength={32}
              placeholder={country === "KE" ? "712 345 678" : "Phone number"} value={phone} readOnly={busy}
              aria-invalid={!!error} aria-describedby={error ? "phone-error" : undefined} onChange={event => editPhone(event.target.value)} />
          </div>
        </> : <>
          <div className="flex items-center justify-between gap-3 mb-3 text-sm font-semibold">
            <label htmlFor="phone-code">Verification code</label>
            <button type="button" disabled={busy} className="flex gap-1.5 items-center text-green py-1"
              onClick={() => { setError(""); setCode(""); setChallenge(""); }}><Pencil size={14} aria-hidden />Change number</button>
          </div>
          <InputOTP key={challenge} id="phone-code" name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus
            maxLength={6} pattern="^[0-9]*$" value={code} onChange={value => { setCode(value); setError(""); }} disabled={busy}
            aria-invalid={!!error} aria-describedby={error ? "phone-error" : undefined}>
            <InputOTPGroup className="w-full grid grid-cols-6 gap-1.5 sm:gap-2">
              {Array.from({ length: 6 }, (_, index) => <InputOTPSlot key={index} index={index}
                className="h-14 w-full text-xl font-bold border border-white/20 bg-[#101713] rounded-lg" />)}
            </InputOTPGroup>
          </InputOTP>
        </>}
        {error && <p id="phone-error" className="mt-3 text-sm text-red-300" role="alert">{error}</p>}
        <button type="submit" className="btn-green rounded-xl h-[54px] w-full mt-5 flex gap-2 items-center justify-center !font-bold disabled:opacity-60 disabled:cursor-not-allowed"
          disabled={busy || !smsReady}>
          {busy ? <><LoaderCircle className="animate-spin" size={18} aria-hidden />Please wait…</>
            : <>{verified ? "Retry connection" : challenge ? "Verify and continue" : "Send code"}<ArrowRight size={18} aria-hidden /></>}
        </button>
        {!smsReady && <div role="status" className="flex items-center justify-between gap-2 mt-3 text-[13px] text-zinc-400">
          {availability}
          <button type="button" disabled={busy} className="flex gap-1 items-center shrink-0 text-white underline underline-offset-4 py-2" onClick={checkAvailability}>
            <RefreshCw size={12} aria-hidden />{busy ? "Checking…" : "Retry"}
          </button>
        </div>}
        {verified && !busy && <a className="block mt-4 text-center text-green" href={authPath("/sign-in", checkout)} target="_blank" rel="noopener noreferrer">Open sign-in in a new tab</a>}
        {!verified && challenge && <button value="resend" type="submit" disabled={busy || wait > 0} formNoValidate
          className="text-green text-sm font-semibold block mx-auto mt-3 py-2 disabled:text-zinc-400">
          {wait > 0 ? `Resend in ${wait}s` : "Resend code"}
        </button>}
      </form>
      {!challenge && <div className="text-center text-[15px] text-zinc-400 mt-8">
        {join ? <>Already a member? <Link to={authPath(!smsReady && existingLogin ? "/sign-in?email" : "/sign-in", checkout)} className="text-green font-bold">Sign in</Link></>
          : <>New to Odds Arena? <Link to={authPath("/sign-up", checkout)} className="text-green font-bold">Sign up</Link>
            {existingLogin && <Link to={authPath("/sign-in?email", checkout)} className="block mt-5 text-sm text-zinc-300 underline underline-offset-4">Other sign-in options</Link>}</>}
      </div>}
    </section>
  );
}
