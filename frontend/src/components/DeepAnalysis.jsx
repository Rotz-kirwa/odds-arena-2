import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { useApi } from "../lib/api";

export default function DeepAnalysis({ path }) {
  const [open, setOpen] = useState(false);
  const { data, loading, error, reload } = useApi(open ? path : null, null);
  return (
    <section data-testid="ai-analysis">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 p-5 text-left font-display font-bold sm:px-6 sm:text-lg">
        <Sparkles className="text-green shrink-0" size={19} aria-hidden /> AI Deep Analysis
        <ChevronDown size={18} className={`ml-auto shrink-0 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && <div className="px-5 sm:px-6 pb-5 leading-relaxed text-zinc-200" aria-live="polite">
        {loading && <p data-testid="ai-analysis-loading">Reviewing the published picks…</p>}
        {error && <p data-testid="ai-analysis-error">{error} <button className="text-green underline" onClick={reload}>Retry</button></p>}
        {data?.text && <>
          <p className="text-sm text-zinc-400 mb-3">{data.kind === "statistics"
            ? "AI is unavailable. This statistical breakdown uses the published data."
            : "AI-generated analysis based on published data. Estimates can be wrong."}</p>
          <div className="space-y-3" data-testid="ai-analysis-text">
            {data.text.split(/\n+/).map((line, i) => <p key={i}>{line}</p>)}
          </div>
        </>}
      </div>}
    </section>
  );
}
