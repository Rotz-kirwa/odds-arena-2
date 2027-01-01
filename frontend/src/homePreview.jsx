// Compiled only by the HTML template. Never render member or ticket data here.
import { renderToStaticMarkup } from "react-dom/server.edge";
import { MemoryRouter } from "react-router-dom";
import { LINKS } from "./lib/navigation";
import BottomNav from "./components/BottomNav";
import HeroContent from "./components/HeroContent";
import { Logo } from "./components/Logo";

export default renderToStaticMarkup(
  <MemoryRouter>
    <div id="home-preview" className="bg-[#050807] text-white">
      <div className="border-b border-white/[0.06]">
        <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-10 h-[76px] lg:h-[84px] flex items-center">
          <Logo />
          <nav className="hidden xl:flex mx-auto items-center gap-6 2xl:gap-9 text-[15px]">
            {LINKS.map(([label, to]) => <a key={to} className={to === "/" ? "text-green" : "text-zinc-200"} href={to}>{label}</a>)}
          </nav>
        </div>
      </div>
      <section className="relative grain overflow-hidden"><HeroContent /></section>
      <BottomNav />
    </div>
  </MemoryRouter>
);
