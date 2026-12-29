import { SignIn } from "@clerk/react";
import { motion } from "framer-motion";
import { ShieldCheck, LineChart, Wallet } from "lucide-react";
import { AdminLogo } from "./Shell";
import { useStaff } from "./lib/session";
import { Btn } from "./ui";

const POINTS = [[LineChart, "Publish and grade football, basketball and jackpot tips"], [Wallet, "Track PayHero payments and premium members"], [ShieldCheck, "Staff-only: every action is recorded in the activity log"]];

export const SignInScreen = () => (
  <div className="oa-admin grid lg:grid-cols-2 min-h-screen" data-testid="admin-sign-in">
    <div className="relative hidden lg:flex flex-col justify-between p-12 border-r border-white/10 a-grid-bg overflow-hidden">
      <div className="absolute -left-32 top-1/3 w-[520px] h-[520px] rounded-full bg-[rgba(46,219,75,0.12)] blur-[120px]" />
      <div className="relative"><AdminLogo /></div>
      <motion.div className="relative" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        <h1 className="font-display font-black uppercase text-5xl xl:text-6xl leading-[0.95] tracking-tight">Run the<br /><span className="text-[var(--a-green)]">Arena.</span></h1>
        <div className="mt-10 space-y-4">{POINTS.map(([I, t]) => <div key={t} className="flex items-center gap-3 text-zinc-200"><span className="w-9 h-9 rounded-xl grid place-items-center bg-[rgba(46,219,75,0.12)] text-[var(--a-green)]"><I size={18} /></span>{t}</div>)}</div>
      </motion.div>
      <p className="relative text-xs text-zinc-400">Odds Arena staff area</p>
    </div>
    <div className="flex flex-col items-center justify-center p-6 sm:p-10">
      <div className="lg:hidden mb-8"><AdminLogo /></div>
      <h2 className="font-display text-2xl font-bold mb-1">Staff sign-in</h2>
      <p className="text-sm text-zinc-400 mb-6 text-center">Use the email or phone linked to your admin account.</p>
      <SignIn routing="hash" withSignUp={false} forceRedirectUrl="/admin" appearance={{ elements: { footerAction: { display: "none" } } }} />
    </div>
  </div>
);

export const Denied = () => {
  const { me, signOut } = useStaff();
  return (
    <div className="oa-admin min-h-screen grid place-items-center p-6" data-testid="admin-denied">
      <div className="a-panel p-8 max-w-md text-center">
        <div className="flex justify-center"><AdminLogo /></div>
        <h2 className="font-display text-xl font-bold mt-6">No admin access</h2>
        <p className="text-sm text-zinc-300 mt-2">{me?.email || me?.phone || "This account"} is signed in but isn't staff. Ask an admin to give you the editor or admin role.</p>
        <Btn tone="ghost" className="mt-6" onClick={signOut} data-testid="admin-denied-sign-out">Sign out</Btn>
      </div>
    </div>
  );
};
