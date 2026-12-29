import { useState } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { ArrowUpRight, Clock, Mail } from "lucide-react";
import { IMG } from "../data/mock";
import { useApi } from "../lib/api";
const COVERS = { Football: IMG.footballer, Basketball: IMG.basketballer, Jackpot: IMG.trophy, Strategy: IMG.lock };
import { Reveal, SectionEyebrow } from "../components/Bits";

const CATS = ["All", "Football", "Basketball", "Jackpot", "Strategy"];
const catColor = (c) => ({ Football: "text-green", Basketball: "text-orange", Jackpot: "text-gold" }[c] || "text-zinc-200");

const Card = ({ p, i }) => (
  <Reveal delay={(i % 3) * 0.08}>
    <motion.article whileHover="hover" className="group cursor-pointer" data-testid={`blog-card-${p.id}`}>
      <div className="relative overflow-hidden rounded-[14px] aspect-[4/3] border border-white/10">
        <motion.img variants={{ hover: { scale: 1.08 } }} transition={{ duration: 0.8 }} src={p.img} alt={p.title} className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
        <span className="absolute top-4 right-4 w-10 h-10 rounded-full bg-[var(--green)] text-black flex items-center justify-center scale-0 group-hover:scale-100 transition-transform duration-300"><ArrowUpRight size={20} /></span>
      </div>
      <div className="flex items-center gap-3 text-sm mt-4"><span className={`font-semibold ${catColor(p.cat)}`}>{p.cat}</span><span className="text-zinc-400">· {p.date}</span><span className="text-zinc-400 flex items-center gap-1"><Clock size={13} />{p.read}</span></div>
      <h3 className="font-display text-xl font-bold mt-2 leading-snug group-hover:text-green transition-colors">{p.title}</h3>
      <p className="text-zinc-400 mt-2 text-[15px] leading-relaxed">{p.excerpt}</p>
    </motion.article>
  </Reveal>
);

export default function BlogPage() {
  const [cat, setCat] = useState("All");
  const { data: raw } = useApi("/posts", []);
  const POSTS = (Array.isArray(raw) ? raw : []).map((p) => ({ ...p, cat: p.category, img: p.cover || COVERS[p.category] || IMG.ball, date: (p.created_at || "").slice(5, 10), read: `${Math.max(1, Math.round((p.body || "").split(/\s+/).length / 200))} min` }));
  const [open, setOpen] = useState(null);
  const [featured, ...rest] = POSTS;
  const list = (cat === "All" ? rest : POSTS.filter((p) => p.cat === cat));
  if (open) return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 pt-10 pb-10" data-testid="blog-article">
      <button onClick={() => setOpen(null)} className="text-sm text-green" data-testid="blog-back-btn">← All articles</button>
      <div className="text-sm text-zinc-400 mt-6">{open.cat} · {open.date}</div>
      <h1 className="font-display text-3xl sm:text-5xl font-bold mt-2">{open.title}</h1>
      <img src={open.img} alt="" className="w-full rounded-xl mt-6 aspect-[16/9] object-cover" />
      <div className="mt-6 text-zinc-200 leading-relaxed space-y-4">{(open.body || open.excerpt).split(/\n+/).map((t, i) => <p key={i}>{t}</p>)}</div>
    </article>
  );
  return (
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 pt-10 md:pt-12 pb-6 md:pb-28" data-testid="blog-page">
      <SectionEyebrow>The Odds Arena Journal</SectionEyebrow>
      <h1 className="font-display font-black uppercase text-[34px] sm:text-6xl lg:text-7xl tracking-tight mt-4 overflow-hidden">
        <motion.span className="block" initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>Insights <span className="text-green">& Tips</span></motion.span>
      </h1>

      {cat === "All" && featured && (
        <Reveal className="mt-10">
          <article className="relative overflow-hidden rounded-[14px] border border-white/10 grid md:grid-cols-2 group" data-testid="blog-featured">
            <div className="relative h-52 md:h-[420px] overflow-hidden"><img src={featured.img} alt={featured.title} className="w-full h-full object-cover transition-transform duration-[1.2s] group-hover:scale-105" /></div>
            <div className="panel !rounded-none !border-0 p-7 sm:p-10 flex flex-col justify-center">
              <span className="text-xs tracking-[0.2em] text-green font-semibold">FEATURED · {featured.cat.toUpperCase()}</span>
              <h2 className="font-display text-2xl sm:text-4xl font-bold mt-3 sm:mt-4 leading-tight">{featured.title}</h2>
              <p className="text-zinc-300 mt-4 leading-relaxed">{featured.excerpt}</p>
              <button onClick={() => setOpen(featured)} data-testid="blog-featured-read-btn" className="mt-8 self-start btn-green rounded-lg px-6 py-3 inline-flex items-center gap-2">Read article <ArrowUpRight size={18} /></button>
            </div>
          </article>
        </Reveal>
      )}

      <div className="flex gap-2 mt-12 overflow-x-auto no-scrollbar" data-testid="blog-categories">
        {CATS.map((c) => (
          <button key={c} onClick={() => setCat(c)} data-testid={`blog-cat-${c.toLowerCase()}`} className={`relative px-5 py-2.5 rounded-full text-sm shrink-0 ${cat === c ? "text-black font-semibold" : "panel !rounded-full text-zinc-200 hover:text-white"}`}>
            {cat === c && <motion.span layoutId="blog-pill" className="absolute inset-0 rounded-full bg-[var(--green)]" />}<span className="relative">{c}</span>
          </button>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-12 mt-8">
        {list.map((p, i) => <div key={p.id} onClick={() => setOpen(p)}><Card p={p} i={i} /></div>)}
        {POSTS.length === 0 && <p className="text-zinc-400" data-testid="blog-empty">No articles published yet.</p>}
      </div>

      <Reveal className="panel mt-20 p-7 sm:p-10 flex flex-col md:flex-row md:items-center gap-6 justify-between" data-testid="newsletter">
        <div><div className="font-display text-2xl font-bold">Get the weekly edge in your inbox</div><p className="text-zinc-400 mt-1">Top picks, jackpot previews and strategy — every Friday.</p></div>
        <form onSubmit={(e) => { e.preventDefault(); toast.success("Subscribed (demo)"); e.target.reset(); }} className="flex gap-3 w-full md:w-auto">
          <div className="flex-1 md:w-80 flex items-center gap-2 panel px-4"><Mail size={18} className="text-zinc-400" /><input required type="email" placeholder="you@email.com" data-testid="newsletter-email-input" className="bg-transparent outline-none py-3 w-full text-sm" /></div>
          <button data-testid="newsletter-submit-btn" className="btn-green rounded-lg px-6">Subscribe</button>
        </form>
      </Reveal>
    </div>
  );
}
