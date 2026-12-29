import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "@clerk/react";
import { api, markAuthReady, setTokenGetter } from "./api";

const MeCtx = createContext({ me: null, signedIn: false, reload: () => {} });

export const MeProvider = ({ children }) => {
  const { isSignedIn, getToken, isLoaded } = useAuth();
  const [me, setMe] = useState(null);
  setTokenGetter(isSignedIn ? getToken : null);
  if (isLoaded) markAuthReady();
  const reload = useCallback(() => {
    if (!isSignedIn) { setMe(null); return; }
    api.get("/me").then((r) => setMe(r.data)).catch(() => setMe(null));
  }, [isSignedIn]);
  useEffect(() => { if (isLoaded) reload(); }, [isLoaded, reload]);
  return <MeCtx.Provider value={{ me, signedIn: !!isSignedIn, loaded: isLoaded, reload }}>{children}</MeCtx.Provider>;
};

export const useMe = () => useContext(MeCtx);
