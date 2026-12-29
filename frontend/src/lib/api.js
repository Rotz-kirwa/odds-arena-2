import { useCallback, useEffect, useState } from "react";
import axios from "axios";

const BASE = process.env.REACT_APP_BACKEND_URL;
export const api = axios.create({ baseURL: BASE ? `${BASE}/api` : undefined, timeout: 40000 });

let tokenGetter = null;
let readyResolve;
const authReady = new Promise((r) => { readyResolve = r; });
export const markAuthReady = () => readyResolve();
export const setTokenGetter = (fn) => { tokenGetter = fn; };
api.interceptors.request.use(async (cfg) => {
  await Promise.race([authReady, new Promise((r) => setTimeout(r, 4000))]);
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

export const useApi = (path, fallback, deps = []) => {
  const [state, setState] = useState({ data: fallback, loading: !!BASE && !!path, error: null });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!BASE || !path) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    api.get(path)
      .then((r) => { if (alive) setState({ data: r.data ?? fallback, loading: false, error: null }); })
      .catch((e) => { if (alive) setState({ data: fallback, loading: false, error: errMsg(e, "Could not load") }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);
  return { ...state, reload };
};

const pad = (n) => String(n).padStart(2, "0");
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayLabel = (iso) => { if (!iso) return ""; const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso); return `${pad(d.getDate())} ${MO[d.getMonth()]}`; };
export const timeOf = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fmtDateTime = (iso) => (iso ? `${dayLabel(iso)}, ${timeOf(iso)}` : "—");

export const dateTabs = () => {
  const t = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(t); d.setDate(t.getDate() + i - 1);
    const name = i === 0 ? "Yesterday" : i === 1 ? "Today" : i === 2 ? "Tomorrow" : WD[d.getDay()];
    return { name, iso: isoDay(d), label: `${pad(d.getDate())} ${MO[d.getMonth()]}` };
  });
};
