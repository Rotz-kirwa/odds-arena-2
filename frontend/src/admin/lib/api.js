import { createClient } from "./client";
export { errMsg } from "./client";
export const API_ROOT = process.env.REACT_APP_ADMIN_API_URL || process.env.REACT_APP_BACKEND_URL || window.location.origin;
export const { api, useApi, setToken: setAdminToken } = createClient(API_ROOT, "admin");

const pad = (n) => String(n).padStart(2, "0");
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (iso) => { if (!iso) return "—"; const d = new Date(iso); return `${pad(d.getDate())} ${MO[d.getMonth()]}`; };
export const fmtDateTime = (iso) => { if (!iso) return "—"; const d = new Date(iso); return `${fmtDate(iso)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const ksh = (n) => `KSh ${Number(n || 0).toLocaleString()}`;
export const toLocalInput = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
