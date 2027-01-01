import { Link } from "react-router-dom";

export const LogoMark = ({ size = 48, className = "" }) => (
  <img src="/brand/crest.svg" width={size} height={size} alt="" className={className} />
);

export const Logo = ({ compact = false }) => (
  <Link to="/" aria-label="Odds Arena home" data-testid="brand-logo-link" className="inline-flex items-center gap-2 group shrink-0">
    <LogoMark size={compact ? 42 : 50} className={`motion-safe:transition-transform group-hover:-rotate-6 ${compact ? "" : "w-[42px] sm:w-[50px]"}`} />
    <span className={compact ? "w-[120px]" : "w-[116px] min-[360px]:w-[128px] sm:w-[150px]"}>
      <img src="/brand/wordmark.svg" alt="Odds Arena" width="282" height="32" className="w-full" />
      <span className="flex justify-between uppercase font-bold text-[8px] sm:text-[9px] tracking-[.13em] text-zinc-300 mt-1 leading-none">
        <span>Predict.</span><span>Analyze.</span><span>Win.</span>
      </span>
    </span>
  </Link>
);
