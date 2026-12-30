import { createContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiOrigin } from "../../admin/lib/origin";
import { ClerkProvider } from "@clerk/react";
import { dark } from "@clerk/ui/themes";

const appearance = {
  theme: dark,
  captcha: { theme: "dark" },
  variables: { colorPrimary: "#2edb4b", colorPrimaryForeground: "#04130a", colorBackground: "#0b110e", colorInput: "#111915", fontFamily: "Figtree, sans-serif", borderRadius: "0.6rem" },
};

export const AuthAvailable = createContext(false);

export default function ClerkAuthProvider({ children }) {
  const navigate = useNavigate();
  const [config, setConfig] = useState(null);


  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    fetch(apiOrigin + "/api/clerk/config", { signal: controller.signal })
      .then(r => r.json()).then(cfg => { if (!cancelled) setConfig(cfg); })
      .catch(() => { if (!cancelled) setConfig({ enabled: false }); });
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); };
  }, []);

  if (!config) return <div className="p-6 text-green" role="status">Loading Odds Arena…</div>;
  if (!config.enabled) return children;
  return (
    <AuthAvailable.Provider value={true}><ClerkProvider
      publishableKey={config.publishable_key}
      proxyUrl={config.proxy_url ? new URL(config.proxy_url, apiOrigin).href : undefined}
      appearance={appearance}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      afterSignOutUrl="/"
    >
      {children}
    </ClerkProvider></AuthAvailable.Provider>
  );
}
