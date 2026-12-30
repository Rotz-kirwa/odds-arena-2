import { useMe } from "../lib/me";
import { SignIn, SignUp } from "@clerk/react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { IMG } from "../data/mock";
import { Logo } from "../components/Logo";

export default function AuthPage({ mode }) {
  const { unavailable } = useMe();
  if (unavailable) return <main className="max-w-md mx-auto p-8"><h1 className="text-xl font-bold">Sign-in is unavailable</h1><button className="oa-chip mt-5" onClick={() => window.location.reload()}>Retry</button> <Link to="/predictions" className="text-green">Browse predictions</Link></main>;
  const join = mode === "join";
  return (
    <div className="min-h-screen bg-[#050807] text-white grid lg:grid-cols-2" data-testid={`${mode}-page`}>
      <div className="relative hidden lg:block overflow-hidden">
        <motion.img initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={{ duration: 2 }} src={join ? IMG.basketballer : IMG.footballer} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050807] via-[#050807]/30 to-[#050807]/60" />
        <div className="absolute top-8 left-10"><Logo /></div>
        <div className="absolute bottom-14 left-10 right-10">
          <h2 className="font-display font-black uppercase text-5xl xl:text-6xl leading-[0.95] tracking-tight">{join ? "Join the" : "Welcome back,"}<span className="block text-green">{join ? "winning side." : "champion."}</span></h2>
          <div className="flex gap-6 mt-6 text-sm text-zinc-200">{["Published results", "M-Pesa payments", "Fixed-duration plans"].map((t) => <span key={t} className="flex items-center gap-2"><Check size={16} className="text-green" />{t}</span>)}</div>
        </div>
      </div>
      <div className="flex flex-col px-4 sm:px-10 py-6">
        <div className="lg:hidden"><Logo compact /></div>
        <div className="flex-1 flex items-center justify-center py-8">
          {join ? <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /> : <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp />}
        </div>
        <p className="text-center text-xs text-zinc-400">Members sign in with their phone number. <Link to="/" className="text-green" data-testid="auth-back-home">Back to home</Link></p>
      </div>
    </div>
  );
}
