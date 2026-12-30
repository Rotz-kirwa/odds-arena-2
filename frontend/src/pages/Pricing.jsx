import { useState, useEffect } from "react";
import { PayDialog } from "../components/PayDialog";
import { motion } from "framer-motion";
import { ArrowRight, ShieldCheck, Check } from "lucide-react";
import { IMG } from "../data/mock";
import { useApi } from "../lib/api";
import { useMe } from "../lib/me";
import { useNavigate } from "react-router-dom";

const toCard = (k) => {
  const s = k.sports || [];
  const all = s.length >= 3;
  const tone = all ? "solid" : s[0] === "basketball" ? "orange" : s[0] === "jackpots" ? "gold" : "green";
  const icon = all ? (k.days >= 30 ? "crown" : "gem") : s[0] === "basketball" ? "basketball" : s[0] === "jackpots" ? "trophy" : "football";
  return { ...k, title: k.name, subTitle: k.price === 0 ? "Plan" : all ? "" : "Premium", sub: s.length ? s.join(" + ") : "Free predictions",
    per: k.price === 0 ? "" : `/${k.days} day${k.days === 1 ? "" : "s"}`, tone, icon, group: all ? "all" : "daily" };
};
import { Reveal } from "../components/Bits";
import { SportBadge, toneOf } from "../components/SportIcons";
import { TrustBar, CtaBanner } from "../components/Layout";

const PlanCard = ({ p, i, onPick }) => {
  const solid = p.tone === "solid";
  const t = toneOf(solid ? "green" : p.tone);
  return (
    <Reveal delay={i * 0.08} className="h-full">
      <motion.div whileHover={{ y: -8 }} transition={{ duration: 0.35 }} data-testid={`plan-card-${p.id}`}
        className={`relative h-full flex flex-col rounded-[14px] px-6 pt-7 pb-6 ${solid ? "bg-gradient-to-b from-[#0b1a10] to-[#07100b] border-2 border-[var(--green)] shadow-[0_0_50px_-15px_rgba(46,219,75,.55)]" : "panel"}`}>
        {p.badge && <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[var(--green-deep)] text-black text-[11px] font-bold px-4 py-1 [clip-path:polygon(8%_0,92%_0,100%_100%,0_100%)]">{p.badge}</span>}
        <div className="flex justify-center"><SportBadge kind={p.icon} tone={solid ? "green" : p.tone} size={64} /></div>
        <h3 className="font-display text-2xl font-bold text-center mt-4 leading-tight">{p.title}<span className="block" style={{ color: t.c }}>{p.subTitle || "Predictions"}</span></h3>
        <p className="text-center text-sm text-zinc-300 mt-1">{p.sub}</p>
        <div className="border-t border-white/10 my-5" />
        <div className="text-center whitespace-nowrap"><span className="text-lg font-semibold">KSh </span><span className="font-display text-[44px] font-bold" style={{ color: t.c }}>{p.price}</span><span className="ml-1 text-sm" style={{ color: t.c }}>{p.per}</span></div>
        {p.save && <div className="flex justify-center mt-2"><span className="text-sm text-green bg-[var(--green)]/15 rounded px-3 py-1">{p.save}</span></div>}
        <ul className="mt-6 space-y-2.5 flex-1">
          {p.features.map((f) => <li key={f} className="flex items-center gap-3 text-sm text-zinc-200"><span className="w-[18px] h-[18px] rounded-full flex items-center justify-center shrink-0" style={{ border: `1.5px solid ${t.c}` }}><Check size={11} color={t.c} strokeWidth={3} /></span>{f}</li>)}
        </ul>
        <button type="button" onClick={() => onPick(p)} data-testid={`plan-cta-${p.id}`} className={`mt-7 rounded-md py-3 flex items-center justify-center gap-3 text-[15px] transition-[gap,background-color,transform] duration-300 hover:gap-5 ${solid ? "btn-green" : "hover:bg-white/5"}`} style={solid ? {} : { color: t.c, border: `1px solid ${t.c}` }}>
          Get Started <ArrowRight size={18} />
        </button>
      </motion.div>
    </Reveal>
  );
};

export default function PricingPage() {
  const [tab, setTab] = useState("daily");
  const [picked, setPicked] = useState(null);
  const { data: pk, loading, error, reload } = useApi("/packages", []);
  const { signedIn, me, error: accountError, reload: reloadAccount } = useMe();
  const go = useNavigate();
  const [recovery, setRecovery] = useState(() => new URLSearchParams(window.location.search).get("check"));
  const { data: history, loading: checking } = useApi(recovery && me ? "/me/payments" : null, []);
  useEffect(() => {
    const payment = history.find(p => p.id === recovery);
    const plan = pk?.find?.(p => p.id === payment?.package_id);
    if (recovery && me && plan && payment) {
      localStorage.setItem("oa-payment:" + me.user_id + ":" + plan.id, payment.id);
      setPicked(plan);
      setRecovery(null);
    }
  }, [me, pk, recovery, history]);
  const PLANS = (Array.isArray(pk) ? pk : []).map(toCard);
  const pickPlan = (p) => (p.price === 0 ? go(signedIn ? "/predictions" : "/sign-up") : signedIn && me ? setPicked(p) : go("/sign-in"));
  const plans = PLANS.filter((p) => p.group === tab);
  return (
    <div data-testid="pricing-page" className="pb-6 md:pb-24">
      <section className="relative overflow-hidden grain">
        <motion.img initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 0.85 }} transition={{ duration: 1.4 }} src={IMG.footballer} alt="" className="hidden md:block absolute left-0 top-0 w-[30%] max-w-[440px] img-vignette" />
        <motion.img initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 0.85 }} transition={{ duration: 1.4 }} src={IMG.basketballer} alt="" className="hidden md:block absolute right-0 top-0 w-[30%] max-w-[440px] img-vignette" />
        <img src={IMG.footballer} alt="" className="md:hidden absolute inset-0 w-full h-full object-cover opacity-25" />
        <div className="relative max-w-[1480px] mx-auto px-4 pt-10 sm:pt-14 pb-6 sm:pb-10 text-center">
          <h1 className="font-display font-black text-[36px] sm:text-6xl lg:text-7xl tracking-tight leading-none overflow-hidden">
            <motion.span className="inline-block" initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>PRICING <span className="text-green">PLANS</span></motion.span>
          </h1>
          <p className="text-zinc-200 mt-4 sm:mt-5 text-[15px] sm:text-lg max-w-xl mx-auto">Compare included sports, prices and access periods. Purchases are one-time payments.</p>
          <div className="inline-flex panel !rounded-full p-1 mt-8 relative" data-testid="pricing-toggle">
            {[["daily", "Daily Plans"], ["all", "All-Access Plans"]].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} data-testid={`pricing-tab-${k}`} className={`relative px-5 sm:px-10 py-3 rounded-full text-sm sm:text-[15px] transition-colors ${tab === k ? "text-black font-semibold" : "text-zinc-200"}`}>
                {tab === k && <motion.span layoutId="pricing-pill" className="absolute inset-0 bg-[var(--green)] rounded-full" transition={{ type: "spring", stiffness: 300, damping: 28 }} />}
                <span className="relative">{l}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 text-zinc-300 text-sm flex items-center justify-center gap-2"><ShieldCheck size={16} className="text-green" />M-Pesa • No automatic renewal</div>
        </div>
      </section>
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className={`flex sm:grid gap-4 sm:gap-5 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0 pt-4 pb-2 ${tab === "daily" ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 max-w-3xl mx-auto"}`} data-testid="plans-grid">
          {recovery && !loading && !checking && <p className="text-amber-300">Could not resume this checkout. Check your history before paying again.</p>}
          {accountError && <button className="text-green" onClick={() => reloadAccount()}>Retry account verification</button>}
          {error ? <button onClick={reload}>Could not load plans. Retry</button> : loading ? <p>Loading plans…</p> : !plans.length && <p>No plans available in this category.</p>}
          {plans.map((p, i) => <div key={p.id} className="shrink-0 w-[84%] sm:w-auto snap-center"><PlanCard p={p} i={i} onPick={pickPlan} /></div>)}
        </div>
        <p className="sm:hidden text-center text-xs text-zinc-400 mt-2" data-testid="plans-swipe-hint">{plans.length > 1 && "Swipe to explore plans →"}</p>
        <div className="mt-8"><TrustBar /></div>
        <div className="mt-6"><CtaBanner /></div>
      </div>
      <PayDialog plan={picked} onClose={() => setPicked(null)} />
    </div>
  );
}
