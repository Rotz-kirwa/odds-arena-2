import { Trophy, Gem, Crown } from "lucide-react";

export const FootballIcon = ({ size = 22, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 7.2l3.6 2.6-1.4 4.3H9.8L8.4 9.8z" fill={color} />
    <path d="M12 7.2V3M15.6 9.8l4-1.4M14.2 14.1l2.4 3.6M9.8 14.1l-2.4 3.6M8.4 9.8l-4-1.4" />
  </svg>
);

export const BasketballIcon = ({ size = 22, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" />
    <path d="M2.5 12h19M12 2.5v19M5.3 5.3c3 2.6 3 10.8 0 13.4M18.7 5.3c-3 2.6-3 10.8 0 13.4" />
  </svg>
);

const TONES = {
  green: { c: "#2edb4b", bg: "rgba(46,219,75,.12)", ring: "rgba(46,219,75,.35)" },
  orange: { c: "#ff7a1a", bg: "rgba(255,122,26,.12)", ring: "rgba(255,122,26,.35)" },
  gold: { c: "#f6c419", bg: "rgba(246,196,25,.12)", ring: "rgba(246,196,25,.35)" },
};
export const toneOf = (t) => TONES[t] || TONES.green;

export const SportBadge = ({ kind, tone, size = 64 }) => {
  const t = toneOf(tone);
  const s = size * 0.5;
  const icon = {
    football: <FootballIcon size={s} color={t.c} />,
    basketball: <BasketballIcon size={s} color={t.c} />,
    trophy: <Trophy size={s} color={t.c} fill={t.c} />,
    gem: <Gem size={s} color={t.c} />,
    crown: <Crown size={s} color={t.c} fill={t.c} />,
  }[kind];
  return (
    <span className="inline-flex items-center justify-center rounded-full shrink-0" style={{ width: size, height: size, background: t.bg, boxShadow: `inset 0 0 0 1px ${t.ring}, 0 0 30px -6px ${t.ring}` }}>
      {icon}
    </span>
  );
};
