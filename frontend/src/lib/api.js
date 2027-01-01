import { apiOrigin } from "../admin/lib/origin";
import { createClient } from "../admin/lib/client";
export { errMsg } from "../admin/lib/client";

export const { api, useApi, setToken: setTokenGetter } = createClient(
  apiOrigin, "public"
);

const pad = (n) => String(n).padStart(2, "0");
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayLabel = (iso) => { if (!iso) return ""; const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso); return `${pad(d.getDate())} ${MO[d.getMonth()]}`; };
export const timeOf = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fmtDateTime = (iso) => (iso ? `${dayLabel(iso)}, ${timeOf(iso)}` : "—");
export const predictionSources = { footystats: "FootyStats", espn: "ESPN", manual: "Analyst" };

// Start each Nairobi day with one match per league, keeping nearer dates first.
export function leaguePreview(matches) {
  const days = new Map();
  for (const match of matches) {
    const date = match.date || match.kickoff?.slice(0, 10);
    if (!days.has(date)) days.set(date, { seen: new Set(), first: [], rest: [] });
    const { seen, first, rest } = days.get(date);
    const key = JSON.stringify([match.country, match.league]);
    (seen.has(key) ? rest : first).push(match);
    seen.add(key);
  }
  return [...days.values()].flatMap(({ first, rest }) => [...first, ...rest]);
}

export const dateTabs = () => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(p => [p.type, p.value]));
  const t = new Date(Number(values.year), Number(values.month) - 1, Number(values.day), 12);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(t); d.setDate(t.getDate() + i - 1);
    const name = i === 0 ? "Yesterday" : i === 1 ? "Today" : i === 2 ? "Tomorrow" : WD[d.getDay()];
    return { name, iso: isoDay(d), label: `${pad(d.getDate())} ${MO[d.getMonth()]}` };
  });
};
