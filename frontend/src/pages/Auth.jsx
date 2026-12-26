import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Eye, EyeOff, ArrowRight, Check } from "lucide-react";
import { IMG } from "../data/mock";
import { Logo } from "../components/Logo";

const Field = ({ label, type = "text", id, placeholder }) => {
  const [show, setShow] = useState(false);
  const pw = type === "password";
  return (
    <label className="block">
      <span className="text-sm text-zinc-200">{label}</span>
      <span className="mt-2 flex items-center panel !rounded-lg px-4 focus-within:border-[var(--green)] transition-colors">
        <input required id={id} type={pw && !show ? "password" : pw ? "text" : type} placeholder={placeholder} data-testid={`auth-${id}-input`} className="bg-transparent outline-none py-3.5 w-full text-[15px] placeholder:text-zinc-500" />
        {pw && <button type="button" onClick={() => setShow((s) => !s)} data-testid={`auth-${id}-toggle`} className="text-zinc-400 hover:text-white">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
      </span>
    </label>
  );
};

export default function AuthPage({ mode }) {
  const join = mode === "join";
  const nav = useNavigate();
  const submit = (e) => {
    e.preventDefault();
    toast.success(join ? "Account created (demo only)" : "Logged in (demo only)");
    nav("/predictions");
  };
  return (
    <div className="min-h-screen bg-[#050807] text-white grid lg:grid-cols-2" data-testid={`${mode}-page`}>
      <div className="relative hidden lg:block overflow-hidden grain">
        <motion.img initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={{ duration: 2 }} src={join ? IMG.basketballer : IMG.footballer} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050807] via-[#050807]/30 to-[#050807]/60" />
        <div className="absolute top-8 left-10"><Logo /></div>
        <div className="absolute bottom-14 left-10 right-10">
          <h2 className="font-display font-black uppercase text-5xl xl:text-6xl leading-[0.95] tracking-tight">
            {(join ? ["Join the", "winning side."] : ["Welcome back,", "champion."]).map((l, i) => (
              <span key={l} className="block overflow-hidden"><motion.span className={`block ${i ? "text-green" : ""}`} initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: 0.2 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}>{l}</motion.span></span>
            ))}
          </h2>
          <div className="flex gap-6 mt-6 text-sm text-zinc-200">{["90% accuracy", "10K+ members", "24/7 support"].map((t) => <span key={t} className="flex items-center gap-2"><Check size={16} className="text-green" />{t}</span>)}</div>
        </div>
      </div>

      <div className="flex flex-col px-5 sm:px-10 py-8">
        <div className="lg:hidden"><Logo compact /></div>
        <div className="flex-1 flex items-center justify-center">
          <motion.form onSubmit={submit} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="w-full max-w-[420px] space-y-5 py-10" data-testid={`${mode}-form`}>
            <div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold">{join ? "Create account" : "Login"}</h1>
              <p className="text-zinc-400 mt-2">{join ? "Start getting AI-powered tips in minutes." : "Access your predictions and coins."}</p>
            </div>
            {join && <Field label="Full name" id="name" placeholder="Jane Wanjiku" />}
            <Field label={join ? "Phone or email" : "Email or phone"} id="email" placeholder="07xx xxx xxx or you@email.com" />
            <Field label="Password" type="password" id="password" placeholder="••••••••" />
            {join ? (
              <label className="flex items-start gap-3 text-sm text-zinc-300"><input required type="checkbox" data-testid="auth-terms-checkbox" className="mt-1 accent-[#2edb4b]" />I am 18+ and agree to the Terms & Responsible Gaming policy.</label>
            ) : (
              <div className="flex justify-between text-sm"><label className="flex items-center gap-2 text-zinc-300"><input type="checkbox" className="accent-[#2edb4b]" data-testid="auth-remember-checkbox" />Remember me</label><button type="button" onClick={() => toast("Password reset coming soon")} data-testid="auth-forgot-btn" className="text-green">Forgot password?</button></div>
            )}
            <button data-testid="auth-submit-btn" className="w-full btn-green rounded-lg py-3.5 text-[16px] flex items-center justify-center gap-3">{join ? "Join Now" : "Login"} <ArrowRight size={18} /></button>
            <p className="text-center text-sm text-zinc-400">
              {join ? "Already a member? " : "New to Odds Arena? "}
              <Link to={join ? "/login" : "/join"} data-testid="auth-switch-link" className="text-green font-semibold">{join ? "Login" : "Join Now"}</Link>
            </p>
            <Link to="/" data-testid="auth-back-home" className="block text-center text-xs text-zinc-400 hover:text-white">← Back to home</Link>
          </motion.form>
        </div>
      </div>
    </div>
  );
}
