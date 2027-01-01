import { useState } from "react";
import { motion } from "framer-motion";

import { Clock } from "lucide-react";
import { ReadMore } from "../components/BlogStory";
import { IMG } from "../data/mock";
import { useApi } from "../lib/api";
const COVERS = { Football: IMG.footballer, Basketball: IMG.basketballer, Jackpot: IMG.trophy, Strategy: IMG.lock };
import { Reveal } from "../components/Bits";
import FootballNews from "../components/FootballNews";

const CATS = ["All", "Football", "Basketball", "Jackpot", "Strategy"];

const Card = ({ p, i }) => (
  <Reveal delay={(i % 3) * 0.08}>
    <motion.article whileHover="hover" className="text-green" data-testid={`blog-card-${p.id}`}>
      <div className="relative overflow-hidden -mx-4 sm:mx-0 aspect-[4/3] md:aspect-video">
        <motion.img variants={{ hover: { scale: 1.03 } }} transition={{ duration: 0.8 }} src={p.img} alt={p.title} loading="lazy" className="w-full h-full rounded-none object-cover" />
      </div>
      <div className="flex items-center gap-3 text-sm mt-4"><span className="font-semibold">{p.cat}</span><span className="text-zinc-400">· {p.date}</span><span className="text-zinc-400 flex items-center gap-1"><Clock size={13} />{p.read}</span></div>
      <h3 className="font-display text-xl font-bold mt-2 leading-snug">{p.title}</h3>
      <p className="text-zinc-400 mt-2 text-[15px] leading-relaxed">{p.excerpt}</p>
      <ReadMore />
    </motion.article>
  </Reveal>
);

export default function BlogPage() {
  const [cat, setCat] = useState("All");
  const { data: raw, loading, error, reload } = useApi("/posts", []);
  const POSTS = (Array.isArray(raw) ? raw : []).map((p) => ({ ...p, cat: p.category, img: p.cover || COVERS[p.category] || IMG.ball, date: (p.created_at || "").slice(5, 10), read: `${Math.max(1, Math.round((p.body || "").split(/\s+/).length / 200))} min` }));
  const [open, setOpen] = useState(null);
  const [featured, ...rest] = POSTS;
  const list = (cat === "All" ? rest : POSTS.filter((p) => p.cat === cat));
  if (open) return (
    <article className="max-w-6xl mx-auto sm:px-6 pt-8 pb-10" data-testid="blog-article">
      <button onClick={() => setOpen(null)} className="mx-4 sm:mx-0 text-sm text-green" data-testid="blog-back-btn">← All articles</button>
      <div className="px-4 sm:px-0 text-sm text-zinc-400 mt-6">{open.cat} · {open.date}</div>
      <h1 className="px-4 sm:px-0 font-display text-3xl sm:text-5xl font-bold mt-2">{open.title}</h1>
      <img src={open.img} alt="" className="w-full rounded-none mt-6 aspect-video object-cover" />
      <div className="max-w-3xl mx-auto px-4 sm:px-0 mt-6 text-zinc-200 leading-relaxed space-y-4">{(open.body || open.excerpt).split(/\n+/).map((t, i) => <p key={i}>{t}</p>)}</div>
    </article>
  );
  return (
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 md:pt-9" data-testid="blog-page">
      <FootballNews />
      {(POSTS.length > 0 || error || loading) && <section className="border-t border-white/10 mt-12 pt-8">
      <h2 className="font-display font-bold text-2xl">Odds Arena articles</h2>

      {cat === "All" && featured && (
        <Reveal className="mt-6">
          <article className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5 lg:gap-8 xl:gap-10 group" data-testid="blog-featured">
            <div className="relative -mx-4 sm:mx-0 h-56 sm:h-auto sm:aspect-video lg:aspect-auto lg:min-h-[420px] overflow-hidden"><img src={featured.img} alt={featured.title} className="absolute inset-0 w-full h-full rounded-none object-cover transition-transform duration-500 group-hover:scale-[1.03]" /></div>
            <div className="flex flex-col justify-center text-green">
              <span className="text-xs tracking-[0.2em] font-semibold">FEATURED · {featured.cat.toUpperCase()}</span>
              <h2 className="font-display text-2xl sm:text-4xl font-bold mt-3 sm:mt-4 leading-tight">{featured.title}</h2>
              <p className="text-zinc-300 mt-4 leading-relaxed">{featured.excerpt}</p>
              <button onClick={() => setOpen(featured)} data-testid="blog-featured-read-btn" className="self-start pb-3"><ReadMore /></button>
            </div>
          </article>
        </Reveal>
      )}

      <div className="flex gap-2 mt-6 overflow-x-auto no-scrollbar" data-testid="blog-categories">
        {CATS.map((c) => (
          <button key={c} onClick={() => setCat(c)} data-testid={`blog-cat-${c.toLowerCase()}`} className={`relative px-5 py-2.5 rounded-full text-sm shrink-0 ${cat === c ? "text-black font-semibold" : "panel !rounded-full text-zinc-200 hover:text-white"}`}>
            {cat === c && <motion.span layoutId="blog-pill" className="absolute inset-0 rounded-full bg-[var(--green)]" />}<span className="relative">{c}</span>
          </button>
        ))}
      </div>
      <div className="grid md:grid-cols-2 gap-x-6 gap-y-12 mt-8">
        {list.map((p, i) => <button type="button" className="group text-left self-start" key={p.id} onClick={() => setOpen(p)}><Card p={p} i={i} /></button>)}
        {error ? <button role="alert" onClick={reload}>Could not load articles. Retry</button> : loading ? <p>Loading articles…</p> : !list.length && (!featured || cat !== "All") && <p className="text-zinc-400" data-testid="blog-empty">No articles published yet.</p>}
      </div>
      </section>}
    </div>
  );
}
