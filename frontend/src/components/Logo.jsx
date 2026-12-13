import { Link } from "react-router-dom";

export const LogoMark = ({ size = 48, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
    <circle cx="32" cy="32" r="27" fill="#07100b" stroke="#1fae37" strokeWidth="3" />
    <path d="M19 33l9 9 18-21" fill="none" stroke="#2edb4b" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Logo = ({ compact = false }) => (
  <Link to="/" data-testid="brand-logo-link" className="flex items-center gap-2.5 group shrink-0">
    <span className="transition-transform duration-500 group-hover:rotate-[-12deg]"><LogoMark size={compact ? 40 : 50} className={compact ? "" : "w-10 h-10 sm:w-[50px] sm:h-[50px]"} /></span>
    <span className="leading-none">
      <span className={`font-display font-extrabold tracking-tight block ${compact ? "text-[22px]" : "text-[21px] sm:text-[28px]"}`}>
        Odds <span className="text-green">Arena</span>
      </span>
      <span className="block text-[9px] sm:text-[11px] tracking-[0.16em] sm:tracking-[0.2em] text-zinc-300 mt-1 font-medium">PREDICT. ANALYZE. WIN.</span>
    </span>
  </Link>
);
