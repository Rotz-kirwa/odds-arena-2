import { useCallback, useEffect, useState } from "react";
import axios from "axios";

// The admin talks to the Odds Arena server. When this admin is moved to its own project,
// set REACT_APP_ADMIN_API_URL there to the Odds Arena site address.
export const API_ROOT = process.env.REACT_APP_ADMIN_API_URL || process.env.REACT_APP_BACKEND_URL;
export const api = axios.create({ baseURL: `${API_ROOT}/api`, timeout: 40000 });

let tokenGetter = null;
export const setAdminToken = (fn) => { tokenGetter = fn; };
api.interceptors.request.use(async (cfg) => {
  if (tokenGetter) {
    try { const t = await tokenGetter(); if (t) cfg.headers.Authorization = `Bearer ${t}`; } catch { /* signed out */ }
  }
  return cfg;
});

export const errMsg = (e, fallback = "Something went wrong") => {
  const d = e?.response?.data?.detail;
  if (Array.isArray(d)) return d[0]?.msg?.replace(/^Value error, /, "") || fallback;
  return typeof d === "string" ? d : fallback;
};

export const useApi = (path, fallback) => {
  const [state, setState] = useState({ data: fallback, loading: !!path, error: null });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!path) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    api.get(path)
      .then((r) => { if (alive) setState({ data: r.data ?? fallback, loading: false, error: null }); })
      .catch((e) => { if (alive) setState((s) => ({ ...s, loading: false, error: errMsg(e, "Could not load") })); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick]);
  return { ...state, reload };
};

const pad = (n) => String(n).padStart(2, "0");
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (iso) => { if (!iso) return "—"; const d = new Date(iso); return `${pad(d.getDate())} ${MO[d.getMonth()]}`; };
export const fmtDateTime = (iso) => { if (!iso) return "—"; const d = new Date(iso); return `${fmtDate(iso)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const ksh = (n) => `KSh ${Number(n || 0).toLocaleString()}`;
export const toLocalInput = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
