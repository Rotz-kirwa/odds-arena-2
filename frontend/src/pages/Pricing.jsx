import { useState } from "react";
import { checkoutPath } from "../lib/checkout";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Clock, ShieldCheck, Sparkles } from "lucide-react";
import { IMG } from "../data/mock";
import { useApi } from "../lib/api";
import { useMe } from "../lib/me";

const artwork = { football: IMG.ball, basketball: IMG.bball, jackpots: IMG.trophy };
const isAllAccess = plan => plan.sports?.length >= 3;
const duration = days => days === 1 ? "1 day" : `${days} days`;

function Features({ plan }) {
  const features = plan.features || [];
  const copy = [plan.name, ...features].join(" ").toLowerCase();
  const showSports = plan.sports?.some(s => !copy.includes(s === "jackpots" ? "jackpot" : s));
  const items = showSports ? [plan.sports.map(s => s[0].toUpperCase() + s.slice(1)).join(" + "), ...features] : features;
  return (
    <ul className="flex flex-col gap-y-2 text-sm text-zinc-200 lg:text-[15px]">
      {items.map((feature, i) => {
        const analysis = /^(advanced )?ai (insights & )?deep analysis$|^in-depth game analysis$/i.test(feature.trim());
        const confidence = feature === "90%+ AI Confidence-Filtered Picks";
        const emphasized = confidence || feature === "Daily Predictions & Performance Tracking";
        const Icon = analysis || confidence ? Sparkles : Check;
        return (
          <li key={i} className="flex items-start gap-2.5">
            <Icon size={16} strokeWidth={2.5} className="text-green shrink-0 mt-0.5" aria-hidden />
            <div>
              <span className={emphasized ? "font-bold text-white" : analysis ? "font-semibold" : ""}>{feature}</span>
              {confidence && <span className="block text-xs text-zinc-400 mt-0.5">AI scoring unavailable. Picks use FootyStats estimates.</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function PlanCard({ plan, onPick, split }) {
  const art = plan.sports?.length === 1 ? artwork[plan.sports[0]] : IMG.hero;
  return (
    <article data-testid={`plan-card-${plan.id}`}
      className={`relative grid grid-rows-[auto_1fr] rounded-2xl border bg-[#0e1411] transition-colors [overflow-wrap:anywhere] ${split ? "sm:max-[899px]:grid-cols-2 sm:max-[899px]:grid-rows-1" : ""} ${plan.badge ? "border-[var(--green)]" : "border-white/[0.12] hover:border-white/30"}`}>
      {plan.badge && <span className="absolute z-10 left-5 top-0 -translate-y-1/2 max-w-[85%] rounded-md bg-[var(--green)] px-2.5 py-1 font-bold text-[11px] tracking-wider uppercase text-black">{plan.badge}</span>}
      <div className={`relative isolate bg-[#080d0b] overflow-hidden rounded-t-2xl p-5 lg:p-6 ${split ? "sm:max-[899px]:rounded-r-none sm:max-[899px]:rounded-l-2xl" : ""}`}>
        <img src={art} alt="" className={`absolute -z-10 right-0 top-0 w-[54%] max-w-[230px] h-full [mask-image:linear-gradient(to_right,transparent,black_42%)] ${art === IMG.trophy ? "object-contain bg-black" : "object-cover"}`} />
        <h2 className="font-display text-xl lg:text-[22px] font-bold tracking-tight leading-tight max-w-[75%] text-balance min-[900px]:min-h-[2.5em]">{plan.name}</h2>
        <div className="mt-3 lg:mt-5 font-display font-bold text-[36px] lg:text-[42px] tracking-tight leading-none tabular-nums">
          <span className="text-base font-semibold text-zinc-300 tracking-normal">KSh </span>{plan.price.toLocaleString("en-KE")}
        </div>
        <div className="mt-2 flex gap-1.5 items-center text-sm text-zinc-300">
          <Clock size={14} aria-hidden />{duration(plan.days)} of access
        </div>
      </div>
      <div className={`flex flex-col border-t border-white/[0.08] p-5 lg:p-6 ${split ? "sm:max-[899px]:border-l sm:max-[899px]:border-t-0" : ""}`}>
        <Features plan={plan} />
        {plan.save && <p className="text-sm text-green mt-2">{plan.save}</p>}
        <div className="mt-auto pt-5 lg:pt-7">
          <button type="button" onClick={() => onPick(plan)} data-testid={`plan-cta-${plan.id}`}
            className="btn-green w-full rounded-lg py-3 flex items-center justify-center gap-2 text-[15px]">
            Choose plan<span className="sr-only"> {plan.name}</span><ArrowRight size={17} aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}

const questions = [
  ["What does AI Deep Analysis cover?", "Every paid plan includes match or ticket analysis. Open an unlocked selection and choose AI Deep Analysis to review the evidence and risks. When AI is unavailable, you’ll see a statistical breakdown."],
  ["What does all-access include?", "An all-access plan covers football, basketball and jackpots for the full period shown on the plan."],
  ["When does my access start?", "Your access starts when we confirm your payment. If you buy the same plan again while it’s active, the extra days start when your current access ends."],
  ["Where can I check a pending payment?", "Open Payment history in your account and select Check payment. Check the status before making another payment."],
];

function PlanQuestions() {
  return (
    <section className="mt-10 lg:mt-14 mx-auto max-w-3xl">
      <h2 className="font-display font-bold text-2xl tracking-tight mb-4">Frequently asked questions</h2>
      {questions.map(([question, answer]) => (
        <details key={question} className="group border-t border-white/10 last:border-b">
          <summary className="flex items-center justify-between cursor-pointer gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
            {question}<ChevronDown className="shrink-0 text-zinc-400 group-open:rotate-180" size={18} aria-hidden />
          </summary>
          <p className="pb-5 text-zinc-300 leading-relaxed">{answer}</p>
        </details>
      ))}
    </section>
  );
}

export default function PricingPage() {
  const [tab, setTab] = useState("daily");
  const { data: pk, loading, error, reload } = useApi("/packages", []);
  const { error: accountError, reload: reloadAccount } = useMe();
  const go = useNavigate();
  const location = useLocation();
  const packages = Array.isArray(pk) ? pk : [];
  const plans = packages.filter(p => p.price > 0 && isAllAccess(p) === (tab === "all"));
  const pickPlan = plan => go(checkoutPath(location, "plan:" + plan.id));
  const columns = plans.length === 1 ? "max-w-md" : plans.length === 2 ? "max-w-4xl sm:grid-cols-2" : "min-[900px]:grid-cols-3";

  return (
    <div data-testid="pricing-page" className="bg-[radial-gradient(ellipse_55%_320px_at_50%_0%,rgba(46,219,75,0.07),transparent)]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10">
        <header className="pt-7 md:pt-12 pb-6 md:pb-8 text-center">
          <h1 className="font-display font-extrabold text-[32px] sm:text-5xl lg:text-[56px] leading-tight tracking-tight">
            Choose your <span className="text-green">plan</span>
          </h1>
          <p className="mt-2 md:mt-3 text-zinc-300 text-sm sm:text-base">
            <ShieldCheck size={17} className="inline-block mr-1.5 text-green align-text-bottom" aria-hidden />
            Pay once with PayHero. <span className="whitespace-nowrap">No automatic renewal.</span>
          </p>
          <div className="grid grid-cols-2 p-1 rounded-xl border border-white/[0.13] bg-[#101713] max-w-[344px] mt-5 md:mt-7 mx-auto" data-testid="pricing-toggle" role="group" aria-label="Plan type">
            {[["daily", "Daily plans"], ["all", "All access"]].map(([key, label]) => (
              <button key={key} type="button" onClick={() => setTab(key)} data-testid={`pricing-tab-${key}`}
                aria-pressed={tab === key} aria-controls="plans"
                className={`py-3 rounded-lg text-sm font-bold transition-colors ${tab === key ? "bg-[var(--green)] text-black" : "text-zinc-300 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
        </header>

        {accountError && <button className="block mx-auto mb-4 text-green" onClick={() => reloadAccount()}>Retry account verification</button>}
        <section id="plans" aria-label={tab === "daily" ? "Daily plans" : "All-access plans"}
          className={`mx-auto grid gap-5 ${columns}`} data-testid="plans-grid">
          {error ? <button className="col-span-full text-green py-8" onClick={reload}>Could not load plans. Retry</button>
            : loading ? <p className="col-span-full text-center text-zinc-300 py-8" role="status">Loading plans…</p>
            : !plans.length && <p className="col-span-full text-center text-zinc-300 py-8" role="status">No plans available in this category.</p>}
          {plans.map(plan => <PlanCard key={plan.id} plan={plan} split={plans.length > 2} onPick={pickPlan} />)}
        </section>
        <PlanQuestions />
      </div>
    </div>
  );
}
