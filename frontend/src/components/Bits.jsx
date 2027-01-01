import { useState } from "react";
import { motion } from "framer-motion";
import { TEAM_COLORS } from "../data/mock";

export const Reveal = ({ children, delay = 0, y = 28, className = "", ...rest }) => (
  <motion.div
    initial={{ opacity: 0, y }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.15 }}
    transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
    className={className}
    {...rest}
  >
    {children}
  </motion.div>
);

export function LeagueBadge({ logo, size = 30 }) {
  const [failed, setFailed] = useState(null);
  if (!logo || logo === failed) return null;
  return <img src={logo} width={size} height={size} alt="" loading="lazy" decoding="async"
    referrerPolicy="no-referrer" onError={() => setFailed(logo)} data-badge="league"
    className="shrink-0 rounded-md bg-white object-contain p-0.5" style={{ width: size, height: size }} />;
}

export const TeamBadge = ({ name, logo, size = 30 }) => {
  const [failed, setFailed] = useState(null);
  if (logo && logo !== failed) {
    return <img src={logo} width={size} height={size} alt="" title={name} loading="lazy" decoding="async"
      referrerPolicy="no-referrer" onError={() => setFailed(logo)} data-badge="team"
      className="shrink-0 object-contain drop-shadow-[0_0_1px_rgba(255,255,255,0.65)]"
      style={{ width: size, height: size }} />;
  }
  const [bg, fg] = TEAM_COLORS[name] || ["#1d2a23", "#fff"];
  const initials = name.split(" ").map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-display font-extrabold shrink-0 ring-2 ring-white/10"
      style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.32 }}
      title={name}
    >
      {initials}
    </span>
  );
};

export function Matchup({ match, size = 36, className = "" }) {
  const team = side => (
    <span className="matchup__team" data-side={side}>
      <TeamBadge name={match[side]} logo={match[side + "_logo"]} size={size} />
      <span>{match[side]}</span>
    </span>
  );
  return (
    <span className={`matchup font-display ${className}`} style={{ "--crest-size": size + "px" }}>
      {team("home")}
      <span className="matchup__vs">VS</span>
      {team("away")}
    </span>
  );
}

const FLAGS = {
  eng: "linear-gradient(#fff,#fff) center/100% 22% no-repeat, linear-gradient(#fff,#fff) center/22% 100% no-repeat, #fff",
  es: "linear-gradient(#c60b1e 25%, #ffc400 25% 75%, #c60b1e 75%)",
  it: "linear-gradient(90deg,#009246 33%,#fff 33% 66%,#ce2b37 66%)",
  de: "linear-gradient(#000 33%,#dd0000 33% 66%,#ffce00 66%)",
  fr: "linear-gradient(90deg,#0055a4 33%,#fff 33% 66%,#ef4135 66%)",
  nl: "linear-gradient(#ae1c28 33%,#fff 33% 66%,#21468b 66%)",
  pt: "linear-gradient(90deg,#006600 40%,#ff0000 40%)",
  us: "repeating-linear-gradient(#b22234 0 2px,#fff 2px 4px)",
  eu: "radial-gradient(circle,#ffcc00 20%,#003399 22%)",
};

export const Flag = ({ code }) => (
  <span className="relative inline-block w-[22px] h-[22px] rounded-full overflow-hidden ring-1 ring-white/15 shrink-0" style={{ background: FLAGS[code] || "#333" }}>
    {code === "eng" && <span className="absolute inset-0" style={{ background: "linear-gradient(#ce1124,#ce1124) center/100% 18% no-repeat, linear-gradient(#ce1124,#ce1124) center/18% 100% no-repeat" }} />}
  </span>
);

export const ConfidenceRing = ({ value, size = 44, stroke = 3.5, color = "var(--green)", label }) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.08)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          whileInView={{ strokeDashoffset: c - (value / 100) * c }}
          viewport={{ once: true }}
          transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        />
      </svg>
      <span className="absolute text-center leading-none">
        <span className="font-display font-bold" style={{ fontSize: size * 0.26 }}>{value}%</span>
        {label && <span className="block text-[11px] text-zinc-400 mt-1">{label}</span>}
      </span>
    </span>
  );
};

export const SectionEyebrow = ({ children }) => (
  <span className="inline-flex items-center gap-2 text-[12px] tracking-[0.25em] uppercase text-green font-semibold">
    <span className="w-6 h-px bg-[var(--green)]" />{children}
  </span>
);
