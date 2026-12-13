import { useEffect, useState } from "react";
import axios from "axios";

const BASE = process.env.REACT_APP_BACKEND_URL;
export const api = axios.create({ baseURL: BASE ? `${BASE}/api` : undefined, timeout: 40000 });

export const useApi = (path, fallback) => {
  const [state, setState] = useState({ data: fallback, loading: !!BASE && !!path, error: null });
  useEffect(() => {
    if (!BASE || !path) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    api.get(path)
      .then((r) => { if (alive) setState({ data: r.data ?? fallback, loading: false, error: null }); })
      .catch((e) => { if (alive) setState({ data: fallback, loading: false, error: e?.response?.data?.detail || "Could not load" }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return state;
};

const pad = (n) => String(n).padStart(2, "0");
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayLabel = (iso) => { const d = new Date(`${iso}T00:00:00`); return `${pad(d.getDate())} ${MO[d.getMonth()]}`; };

export const dateTabs = () => {
  const t = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(t); d.setDate(t.getDate() + i - 1);
    const name = i === 0 ? "Yesterday" : i === 1 ? "Today" : i === 2 ? "Tomorrow" : WD[d.getDay()];
    return { name, iso: isoDay(d), label: `${pad(d.getDate())} ${MO[d.getMonth()]}` };
  });
};
