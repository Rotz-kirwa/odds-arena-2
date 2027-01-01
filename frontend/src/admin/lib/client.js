import { createContext, useContext, useEffect, useState } from "react";
import axios from "axios";
import { useQuery } from "@tanstack/react-query";

export const QueryIdentity = createContext("anonymous");

export const errMsg = (e, fallback = "Something went wrong") => {
  const d = e?.response?.data?.detail;
  if (Array.isArray(d)) return d[0]?.msg?.replace(/^Value error, /, "") || fallback;
  return typeof d === "string" ? d : fallback;
};

export function createClient(base, scope) {
  const api = axios.create({ baseURL: base.replace(/\/$/, "") + "/api", timeout: 40000 });
  let tokenGetter;
  const setToken = fn => { tokenGetter = fn; };
  api.interceptors.request.use(async cfg => {
    if (tokenGetter) {
      const token = await tokenGetter();
      if (token) cfg.headers.Authorization = "Bearer " + token;
    }
    return cfg;
  });

  function useApi(path, fallback, deps = []) {
    const identity = useContext(QueryIdentity);
    const [delayed, setDelayed] = useState(path);
    const debounce = scope === "admin" && /[?&]q=./.test(path || "");
    useEffect(() => {
      if (!debounce) { setDelayed(path); return; }
      const timer = setTimeout(() => setDelayed(path), 250);
      return () => clearTimeout(timer);
    }, [path, debounce]);
    const waiting = debounce && delayed !== path;
    const shared = scope === "public" && ["/stats", "/packages", "/posts", "/announcements"].includes(path);
    const refreshScores = scope === "public" && (path?.startsWith("/predictions?sport=") ||
      path?.startsWith("/results?filter=basketball"));
    const query = useQuery({
      queryKey: [scope, shared ? "shared" : identity, path, ...deps],
      enabled: !!path && !waiting,
      queryFn: async ({ signal }) => (await api.get(path, { signal })).data,
      staleTime: shared ? 30000 : 0,
      gcTime: shared ? 120000 : 0,
      retry: false,
      refetchOnWindowFocus: !shared,
      refetchInterval: refreshScores ? 300000 : path === "/admin/system" || path?.startsWith("/jackpots") ? 60000 : false,
    });
    return {
      data: waiting || query.isError ? fallback : query.data ?? fallback,
      loading: waiting || query.isLoading,
      error: query.isError ? errMsg(query.error, "Could not load") : null,
      reload: () => query.refetch(),
    };
  }
  return { api, useApi, setToken };
}
