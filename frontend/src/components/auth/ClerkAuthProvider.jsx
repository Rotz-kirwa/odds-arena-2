import { createContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiOrigin } from "../../admin/lib/origin";
import { ClerkProvider } from "@clerk/react";
import { dark } from "@clerk/ui/themes";

const localization = {
  signIn: { start: { title: "Sign in to Odds Arena", subtitle: "Use the method linked to your existing account." } },
};

const appearance = {
  theme: dark,
  captcha: { theme: "dark" },
  elements: {
    formFieldAction: { color: "#62eb80", fontSize: "0.875rem", fontWeight: 600, paddingBlock: "0.5rem" },
  },
  variables: { colorPrimary: "#2edb4b", colorPrimaryForeground: "#04130a", colorBackground: "#0b110e", colorInput: "#111915", fontFamily: "Figtree, sans-serif", borderRadius: "0.6rem" },
};

export const AuthAvailable = createContext(false);
export const PhoneAuth = createContext({ onfon: false, phone_session: false });

export default function ClerkAuthProvider({ children }) {
  const navigate = useNavigate();
  const [config, setConfig] = useState(() => window.oaInitialConfig ?? null);

  useEffect(() => {
    if (config) {
      delete window.oaInitialConfig;
      delete window.oaConfigRequest;
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const request = window.oaConfigRequest ?? fetch(apiOrigin + "/api/clerk/config", {
      signal: controller.signal, credentials: "include",
    }).then(r => r.json());
    request.then(cfg => { if (!cancelled) setConfig(cfg); })
      .catch(() => { if (!cancelled) setConfig({ enabled: false }); });
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); };
  }, [config]);

  if (!config) return <PhoneAuth.Provider value={{ pending: true }}>{children}</PhoneAuth.Provider>;
  const phoneAuth = {
    ...config,
    activatePhone: () => setConfig(current => ({
      ...current, onfon: true, phone_session: true, phoneRevision: (current.phoneRevision ?? 0) + 1,
    })),
  };
  if (!config.enabled) return <PhoneAuth.Provider value={phoneAuth}>{children}</PhoneAuth.Provider>;
  return (
    <PhoneAuth.Provider value={phoneAuth}><AuthAvailable.Provider value={true}><ClerkProvider
      publishableKey={config.publishable_key}
      proxyUrl={config.proxy_url ? new URL(config.proxy_url, apiOrigin).href : undefined}
      appearance={appearance}
      localization={localization}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      afterSignOutUrl="/"
    >
      {children}
    </ClerkProvider></AuthAvailable.Provider></PhoneAuth.Provider>
  );
}
