import { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dateTabs, dayLabel } from "../lib/api";
import { Reveal } from "./Bits";

// Illustrative targets only. Missing observations stay null, including at the year boundary.
const EXAMPLE = [
  75, 76, 77, 77, 78, 79, 79, 80, 82, 82,
  82, 83, 84, 84, 85, 86, 87, 87, 88, 88,
  89, 91, 91, 91, 92, 92, 93, 94, 94, 95,
];

function chartDays(trend, today) {
  const byDay = new Map(trend.map(({ day, acc }) => [day, acc]));
  return EXAMPLE.map((example, i) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + i + 1 - EXAMPLE.length);
    const iso = date.toISOString().slice(0, 10);
    return { date: dayLabel(iso), example, acc: byDay.get(iso.slice(5)) ?? null };
  });
}

function DayTooltip({ active, label, payload, showExample, status }) {
  const day = payload?.[0]?.payload;
  if (!active || !day) return null;
  return (
    <div className="panel p-3 text-xs space-y-1 shadow-xl">
      <strong>{label}</strong>
      <p className="text-gold">{status || (day.acc == null ? "No settled picks" : `Recorded accuracy · ${day.acc}%`)}</p>
      {showExample && <p className="text-green">Example · {day.example}%</p>}
    </div>
  );
}

export default function AccuracyTrend({ trend, status }) {
  const [showExample, setShowExample] = useState(true);
  const today = dateTabs()[1].iso;
  const days = useMemo(() => chartDays(trend, today), [trend, today]);
  const count = days.filter(day => day.acc != null).length;
  return (
    <Reveal className="panel min-w-0 p-4 sm:p-6" data-testid="accuracy-trend">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="font-display font-bold text-lg flex items-center gap-2">
          <TrendingUp className="text-green" size={20} aria-hidden />Accuracy trend
        </h2>
        <span className="text-xs sm:text-sm text-zinc-300">Last 30 days</span>
      </div>
      <div className="flex items-center flex-wrap gap-x-4 gap-y-1 mt-2 text-xs sm:text-sm">
        <button type="button" aria-pressed={showExample} onClick={() => setShowExample(v => !v)}
          className="flex items-center gap-2 min-h-10 text-green aria-[pressed=false]:text-zinc-400 aria-[pressed=false]:line-through">
          <span className="w-5 border-t-2 border-dashed border-current" aria-hidden />Example path to 95%
        </button>
        <span className="flex items-center gap-2 text-zinc-200">
          <span className="w-2 h-2 rounded-full bg-[var(--gold)]" aria-hidden />Recorded
        </span>
      </div>
      <div className="h-52 mt-2" data-testid="accuracy-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={days} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="accuracy-example" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2edb4b" stopOpacity={0.32} />
                <stop offset="100%" stopColor="#2edb4b" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#ffffff18" strokeDasharray="3 5" />
            <XAxis dataKey="date" ticks={[0, 7, 14, 21, 29].map(i => days[i].date)} interval="preserveStartEnd"
              stroke="#a1a1aa" fontSize={11} tickLine={false} axisLine={false} tickMargin={9} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" stroke="#a1a1aa" fontSize={11} tickLine={false} axisLine={false} width={38} />
            <Tooltip filterNull={false} cursor={{ stroke: "#ffffff40" }} content={<DayTooltip showExample={showExample} status={status} />} />
            {showExample && <Area dataKey="example" type="monotone" stroke="#2edb4b" strokeDasharray="6 4"
              strokeWidth={2.5} fill="url(#accuracy-example)" isAnimationActive={false} />}
            <Line dataKey="acc" stroke="#f6c419" strokeWidth={2.5} dot={{ r: 3.5, fill: "#f6c419", stroke: "#0d1310", strokeWidth: 1.5 }}
              connectNulls={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-zinc-400 mt-2">
        {status || (count ? `Picks settled on ${count} of the last 30 days.` : "No settled picks in the last 30 days.")} Dates follow Nairobi time.
      </p>
    </Reveal>
  );
}
