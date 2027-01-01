import { createContext, useContext, useEffect, useState } from "react";
import { ClerkProvider, useAuth, useClerk } from "@clerk/react";
import { dark } from "@clerk/ui/themes";
import { QueryIdentity } from "./client";
import { API_ROOT, api, setAdminToken } from "./api";

const appearance = {
  theme: dark,
  captcha: { theme: "dark" },
  variables: { colorPrimary: "#2edb4b", colorPrimaryForeground: "#04130a", colorBackground: "#0b110e", colorInput: "#111915", fontFamily: "Figtree, sans-serif", borderRadius: "0.6rem" },
};

const Ctx = createContext({ me: null, loaded: false, signedIn: false });
export const useStaff = () => useContext(Ctx);

const Session = ({ children }) => {
  const { isLoaded, isSignedIn, getToken, userId, sessionId } = useAuth();
  const { signOut } = useClerk();
  const [state, setState] = useState({ me: null, loaded: false });
  useEffect(() => {
    if (!isLoaded) return undefined;
    setAdminToken(isSignedIn ? getToken : null);
    if (!isSignedIn) { setState({ me: null, loaded: true }); return undefined; }
    let alive = true;
    api.get("/me").then((r) => alive && setState({ me: r.data, loaded: true, userId, sessionId })).catch((e) => alive && setState({ me: null, loaded: true, userId, sessionId, error: ![401, 403, 409].includes(e.response?.status) }));
    return () => { alive = false; };
  }, [isLoaded, isSignedIn, getToken, userId, sessionId]);
  if (state.error && (state.userId === userId && state.sessionId === sessionId) && isSignedIn) return <button className="oa-chip m-6" onClick={() => window.location.reload()}>Retry staff verification</button>;
  return <QueryIdentity.Provider value={sessionId}><Ctx.Provider value={{ ...state, loaded: isLoaded && state.loaded && (!isSignedIn || (state.userId === userId && state.sessionId === sessionId)), signedIn: !!isSignedIn, signOut: () => signOut({ redirectUrl: "/admin" }) }}>{children}</Ctx.Provider></QueryIdentity.Provider>;
};

export const AdminAuthProvider = ({ children }) => {
  const [config, setConfig] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = async (attempt = 0) => {
      try {
        const cfg = await (await fetch(`${API_ROOT}/api/clerk/config`)).json();
        if (cancelled) return;
        if (cfg.enabled) {
          const live = cfg.publishable_key?.startsWith("pk_live_");
          if (live && cfg.admin_origin && window.location.origin !== cfg.admin_origin) {
            window.location.replace(cfg.admin_origin);
            return;
          }
          if (!live && window.location.origin === cfg.admin_origin) {
            setFailed(true);
            return;
          }
          setConfig(cfg);
          return;
        }
      } catch { /* retry below */ }
      if (cancelled) return;
      if (attempt >= 20) { setFailed(true); return; }
      setTimeout(() => load(attempt + 1), 1500);
    };
    load();
    return () => { cancelled = true; };
  }, []);
  if (failed) return <p className="p-8 text-zinc-300" data-testid="admin-auth-unavailable">Sign-in is unavailable right now. Refresh the page to try again.</p>;
  if (!config) return <div className="oa-admin min-h-screen" data-testid="admin-booting" />;
  return (
    <ClerkProvider publishableKey={config.publishable_key} proxyUrl={!config.admin_origin && config.proxy_url ? new URL(config.proxy_url, API_ROOT).href : undefined} appearance={appearance} afterSignOutUrl="/admin">
      <Session>{children}</Session>
    </ClerkProvider>
  );
};
