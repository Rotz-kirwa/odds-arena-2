import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { QueryIdentity } from "../admin/lib/client";
import { AuthAvailable } from "../components/auth/ClerkAuthProvider";
import { api, setTokenGetter } from "./api";

const MeCtx = createContext({ signedIn: false, loaded: true, unavailable: true });
export const useMe = () => useContext(MeCtx);

export function MeProvider({ children }) {
  const available = useContext(AuthAvailable);
  return available ? <Session>{children}</Session> : children;
}

function Session({ children }) {
  const { isSignedIn, getToken, isLoaded, userId, sessionId } = useAuth();
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    setTokenGetter(isSignedIn ? getToken : null);
    setReady(true);
    return () => setTokenGetter(null);
  }, [getToken, isSignedIn, userId]);
  const { data, refetch, isError, isLoading } = useQuery({
    queryKey: ["account", userId, sessionId],
    enabled: !!isSignedIn && ready,
    queryFn: async ({ signal }) => (await api.get("/me", { signal })).data,
    retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, refetchInterval: 60000,
  });
  const me = isSignedIn && !isError ? data : null;
  const expiry = me?.subscriptions?.map(s => Date.parse(s.expires_at)).sort((a,b) => a-b)[0];
  useEffect(() => {
    if (!expiry) return;
    const timer = setTimeout(() => refetch(), Math.min(2147483647, Math.max(1000, expiry - Date.now() + 100)));
    return () => clearTimeout(timer);
  }, [expiry, refetch]);
  const identity = [userId, sessionId, me?.role, me?.sports?.join()].join("/");
  return <QueryIdentity.Provider value={identity}>
    <MeCtx.Provider value={{ me, signedIn: !!isSignedIn, loaded: isLoaded && !isLoading, reload: refetch, error: isError }}>
      {ready && children}
    </MeCtx.Provider>
  </QueryIdentity.Provider>;
}
