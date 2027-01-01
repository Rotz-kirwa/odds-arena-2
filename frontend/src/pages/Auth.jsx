import { useContext } from "react";
import { SignIn } from "@clerk/react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { useMe } from "../lib/me";
import CodeAccess from "../components/auth/CodeAccess";
import PhoneAccess from "../components/auth/PhoneAccess";
import { AuthAvailable, PhoneAuth } from "../components/auth/ClerkAuthProvider";
import { authPath, checkoutReturn } from "../lib/checkout";
import { LOGIN } from "../constants/testIds/auth";
import { IMG } from "../data/mock";
import { Logo } from "../components/Logo";

export default function AuthPage({ mode }) {
  const { signedIn, loaded } = useMe();
  const { onfon } = useContext(PhoneAuth);
  const clerk = useContext(AuthAvailable);
  const { pathname, search } = useLocation();
  const checkout = checkoutReturn(search);
  const join = mode === "join";
  const login = mode === "login";
  const legacy = clerk && !join && (!login || !/^\/sign-in\/?$/.test(pathname) || new URLSearchParams(search).has("email"));

  if (!loaded) return <div role="status" className="p-6 text-green">Loading account…</div>;
  if (signedIn) return <Navigate to={checkout || "/account"} replace />;
  return (
    <main className="relative min-h-[100svh] bg-[#050807] text-white lg:grid lg:grid-cols-2" data-testid={`${mode}-page`}>
      <header className="absolute z-10 inset-x-0 top-0 flex items-center justify-between px-5 pt-5 sm:px-10 sm:pt-8">
        <Logo compact />
        <Link to="/" aria-label="Back to home" data-testid="auth-back-home"
          className="flex items-center justify-center w-10 h-10 bg-black/40 border border-white/20 hover:border-white/60 rounded-full">
          <X size={19} aria-hidden />
        </Link>
      </header>

      <div className={`relative overflow-hidden lg:h-full ${legacy ? "h-20" : "h-[clamp(200px,39svh,365px)]"}`} aria-hidden>
        <img src={IMG.hero} alt="" className={`absolute bottom-0 w-full h-[91%] lg:h-full object-cover object-[78%_28%] lg:object-[68%_center] ${legacy ? "hidden lg:block" : ""}`} />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050807] via-transparent to-[#050807]/60" />
        <div className="hidden lg:block absolute inset-0 bg-gradient-to-l from-[#050807] via-transparent to-transparent" />
      </div>

      <div className="relative flex flex-col justify-center items-center px-6 sm:px-10 pb-10 lg:py-28">
        {legacy ? <>
          {login ? <SignIn routing="path" path="/sign-in" signUpUrl={authPath("/sign-up", checkout)} forceRedirectUrl={checkout} withSignUp={false} />
            : <CodeAccess checkout={checkout} key={mode} reset={mode === "reset"} />}
          {login && <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold text-green mt-5">
            <Link to={authPath("/forgot-password", checkout)} data-testid={LOGIN.forgotPasswordLink}>Forgot password?</Link>
            <Link to={authPath("/sign-in-code", checkout)}>Sign in with a code</Link>
          </div>}
          <Link to={authPath("/sign-in", checkout)} className="text-green text-sm mt-5">Use a mobile number</Link>
        </> : (
          <PhoneAccess checkout={checkout} key={mode} join={join} enabled={Boolean(onfon)} existingLogin={clerk} />
        )}
      </div>
    </main>
  );
}
