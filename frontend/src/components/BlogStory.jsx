import { ArrowRight, ArrowUpRight } from "lucide-react";

export function ReadMore({ publisher }) {
  const Arrow = publisher ? ArrowUpRight : ArrowRight;
  return (
    <span className="inline-flex items-center gap-1.5 mt-3 text-base font-display font-black text-[#ff5252] underline-offset-4 group-hover:underline group-focus-visible:underline">
      Read more
      {publisher && <span className="sr-only"> on {publisher} (opens in a new tab)</span>}
      <Arrow size={18} strokeWidth={3} aria-hidden />
    </span>
  );
}
