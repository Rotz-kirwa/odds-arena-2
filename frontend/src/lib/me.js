import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { QueryIdentity } from "../admin/lib/client";
import { AuthAvailable, PhoneAuth } from "../components/auth/ClerkAuthProvider";
import { api, setTokenGetter } from "./api";

const guest = { signedIn: false, loaded: true, unavailable: true };
const MeCtx = createContext(guest);
export const useMe = () => useContext(MeCtx);

export function MeProvider({ children }) {
  const available = useContext(AuthAvailable);
  const { onfon, pending } = useContext(PhoneAuth);
  if (available) return <ClerkSession>{children}</ClerkSession>;
  if (onfon) return <Session isLoaded>{children}</Session>;
  return <QueryIdentity.Provider value={pending ? null : "anonymous"}>
    <MeCtx.Provider value={pending ? { loaded: false, signedIn: false } : guest}>{children}</MeCtx.Provider>
  </QueryIdentity.Provider>;
}

function ClerkSession({ children }) {
  const auth = useAuth();
  return <Session {...auth}>{children}</Session>;
}

function Session({ children, isSignedIn, getToken, isLoaded, userId, sessionId, signOut: clerkSignOut }) {
  const { onfon, phone_session: cookie, phoneRevision = 0 } = useContext(PhoneAuth);
  const [phoneCleared, setPhoneCleared] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const phone = Boolean(isLoaded && !isSignedIn && onfon && cookie && !phoneCleared);
  async function signOut(redirectUrl = "/") {
    if (signingOut) return;
    setSigningOut(true);
    try {
      // Clear any phone session first so it cannot take over when Clerk signs out.
      if (cookie && !phoneCleared) {
        const { data } = await api.post("/phone/logout", {}, { withCredentials: true });
        if (data?.ok !== true) throw new Error("Phone sign-out was not confirmed");
        setPhoneCleared(true);
      }
      if (isSignedIn) await clerkSignOut({ redirectUrl });
      else window.location.replace(redirectUrl);
    } catch {
      toast.error("Couldn’t sign out. Check your connection and try again.");
    } finally {
      setSigningOut(false);
    }
  }
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    setTokenGetter(isSignedIn ? getToken : null);
    api.defaults.withCredentials = phone;
    setReady(true);
    return () => { setTokenGetter(null); api.defaults.withCredentials = false; };
  }, [getToken, isSignedIn, userId, phone]);
  const { data, refetch, isError, isLoading, error } = useQuery({
    // Never reuse a cached rejection from an expired cookie after verification.
    queryKey: ["account", userId, sessionId, phone, phoneRevision],
    enabled: (isSignedIn || phone) && ready,
    queryFn: async ({ signal }) => (await api.get("/me", { signal, withCredentials: phone })).data,
    retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, refetchInterval: 60000,
  });
  const sessionRejected = [401, 403].includes(error?.response?.status);
  const phoneSignedIn = phone && !sessionRejected && (!!data || isError);
  const me = (isSignedIn || phoneSignedIn) && !isError ? data : null;
  const expiry = me?.subscriptions?.map(s => Date.parse(s.expires_at)).sort((a,b) => a-b)[0];
  useEffect(() => {
    if (!expiry) return;
    const timer = setTimeout(() => refetch(), Math.min(2147483647, Math.max(1000, expiry - Date.now() + 100)));
    return () => clearTimeout(timer);
  }, [expiry, refetch]);
  const identity = [userId || me?.user_id, sessionId, me?.role, me?.sports?.join()].join("/");
  return <QueryIdentity.Provider value={isLoading ? null : identity}>
    <MeCtx.Provider value={{ me, signedIn: !!isSignedIn || phoneSignedIn, phoneSession: phoneSignedIn, signOut, signingOut, loaded: isLoaded && !isLoading, reload: refetch, error: isError,
      needsMobile: !!isSignedIn && error?.response?.status === 409 }}>
      {ready && children}
    </MeCtx.Provider>
  </QueryIdentity.Provider>;
}
