import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useClerk, useUser } from "@clerk/react";
import { ArrowRight, CheckCircle2, MessageCircle } from "lucide-react";
import WelcomeMessage, { WELCOME_TITLE } from "../components/WelcomeMessage";
import { useMe } from "../lib/me";
import { api, errMsg, useApi } from "../lib/api";

const outcomes = {
  sending: "Your welcome message is being submitted.",
  accepted: "WhatsApp accepted your message. Check your WhatsApp inbox.",
  unknown: "We couldn’t confirm delivery. Your welcome is saved in My account.",
  rejected: "WhatsApp declined the message. You can still read your welcome here.",
};

function ClerkWhatsApp(props) {
  const { user } = useUser();
  const { openUserProfile } = useClerk();
  const phone = user?.phoneNumbers.find(p => p.verification?.status === "verified")?.phoneNumber;
  return <WhatsApp {...props} phone={phone} openUserProfile={openUserProfile} />;
}

function WhatsApp({ available, status, title, message, phone, openUserProfile }) {
  const [approved, setApproved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const optedIn = Boolean(phone && approved === phone);

  async function send() {
    if (!optedIn || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post("/me/welcome/whatsapp", { consent: true, phone });
      setResult(response.data.status);
    } catch (err) {
      setError(errMsg(err, "Couldn’t confirm your request. Refresh this page to check."));
    } finally {
      setBusy(false);
    }
  }

  if (result || status) return <p role="status">{outcomes[result || status]}</p>;
  if (!available) return <>
    <p>Automatic messages are off. To save your welcome guide, open WhatsApp, choose your own chat and tap Send.</p>
    <a className="inline-block mt-3 text-green font-semibold" href={"https://wa.me/?text=" + encodeURIComponent([title, message].filter(Boolean).join("\n\n"))}
      target="_blank" rel="noopener noreferrer">Save to WhatsApp</a>
  </>;
  if (!phone) return <>
    <p>To get a copy, add and verify your WhatsApp number in your profile.</p>
    <button className="mt-3 text-green" onClick={() => openUserProfile()}>Add a phone number</button>
  </>;
  return <>
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" className="mt-1 accent-green-500" checked={optedIn} disabled={busy}
        onChange={e => setApproved(e.target.checked ? phone : null)} />
      <span>I’m 18 or older and want one WhatsApp message from Odds Arena at •••• {phone.slice(-4)} with my welcome guide and plan prices. No daily messages.</span>
    </label>
    <button className="btn-ghost mt-4 px-4 py-2 rounded-lg disabled:opacity-50" onClick={send} disabled={!optedIn || busy}>
      {busy ? "Sending…" : "Send my WhatsApp welcome"}
    </button>
    {error && <p className="mt-2 text-red-300" role="alert">{error}</p>}
  </>;
}

function Guide() {
  const { phoneSession, me } = useMe();
  const { data, error, reload } = useApi("/me/welcome", null);
  return (
    <div className="max-w-2xl mx-auto px-5 pt-10 pb-24" data-testid="welcome-page">
      <div className="flex items-center gap-2 text-green font-bold"><CheckCircle2 size={18} />Account created</div>
      {error ? <button className="oa-chip mt-4" onClick={reload}>Reload guide</button> : !data ?
        <p role="status">Loading your guide…</p> : <>
          <h1 className="font-display font-bold text-3xl sm:text-4xl mt-3">{data.title || WELCOME_TITLE}</h1>
          <p className="mt-5 text-zinc-300 leading-relaxed"><WelcomeMessage message={data.message} /></p>
          <div className="mt-5 flex gap-6 text-green"><Link to="/pricing">Compare plans</Link><Link to="/results">See past results</Link></div>
          <section className="panel p-5 mt-6 text-zinc-300 text-sm leading-relaxed">
            <h2 className="font-display font-bold text-lg mb-3 flex items-center gap-2 text-white"><MessageCircle size={20} className="text-green" />WhatsApp welcome</h2>
            {phoneSession ? <WhatsApp {...data} phone={me.phone} /> : <ClerkWhatsApp {...data} />}
          </section>
        </>}
      <Link to="/predictions" className="btn-green inline-flex gap-3 items-center rounded-lg px-5 py-3 mt-6">Today’s predictions <ArrowRight size={17} /></Link>
    </div>
  );
}

export default function WelcomePage() {
  const { loaded, signedIn, me, reload } = useMe();
  if (!loaded) return <div role="status">Loading account…</div>;
  if (!signedIn) return <Navigate to="/sign-in" replace />;
  if (!me) return <button className="oa-chip m-6" onClick={reload}>Retry account details</button>;
  return <Guide key={me.user_id} />;
}
