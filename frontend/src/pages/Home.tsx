import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useScroll, useTransform } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CreditCard, Headphones, PackageSearch, ShieldCheck, ShoppingBag, Sparkles } from "lucide-react";
import { NewsletterForm, SocialLinks, useCategories, useSite } from "@/components/layout/Shell";
import { ProductCard, ProductGrid, SectionHead } from "@/components/product";
import { apiGet } from "@/lib/api";
import { useSeo } from "@/lib/format";
import type { ProductList } from "@/lib/types";

const U = (id: string, w = 1400) => `https://images.unsplash.com/photo-${id}?w=${w}&q=80&auto=format&fit=crop`;
const HERO = [
  { men: U("1621072156002-e2fccdc0b176"), women: U("1721990336298-90832e791b5a") },
  { men: U("1774438027294-3399070a2dbe"), women: U("1597983073540-684a10b15ab1") },
  { men: U("1626557981101-aae6f84aa6ff"), women: U("1657373307141-349a3393d4d9") },
];
const EDITS = [
  { title: "The Men's Edit", sub: "Sharp shirts, easy denim, festive kurtas", to: "/men", img: U("1624835567150-0c530a20d8cc", 900), span: "lg:col-span-2 lg:row-span-2" },
  { title: "The Women's Edit", sub: "Dresses, kurtis & co-ords", to: "/women", img: U("1618244972963-dbee1a7edc95", 900), span: "" },
  { title: "Everyday Essentials", sub: "Bottles, décor & utility", to: "/essentials", img: U("1625708458528-802ec79b1ed8", 900), span: "" },
  { title: "Accessories Collection", sub: "Shades, watches, wallets", to: "/accessories", img: U("1523170335258-f5ed11844a49", 900), span: "" },
  { title: "The Weekend Collection", sub: "Sneakers, caps & slings", to: "/footwear", img: U("1460353581641-37baddab0fa2", 900), span: "" },
  { title: "Lifestyle Must-Haves", sub: "Audio & smart gadgets", to: "/gadgets", img: U("1608043152269-423dbba4e7e1", 900), span: "lg:col-span-2" },
];
const GALLERY = ["1584998316204-3b1e3b1895ae", "1572635196237-14b3f281503f", "1701365676249-9d7ab5022dec", "1553545985-1e0d8781d5db", "1585960622850-ed33c41d6418", "1622560480605-d83c853bc5c3"];

const useList = (key: string, qs: string) => useQuery({ queryKey: ["products", key], queryFn: () => apiGet<ProductList>(`/products?${qs}`) });

function Hero() {
  const { data } = useSite();
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % HERO.length), 6000); return () => clearInterval(t); }, []);
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 600], [0, 80]);
  const headline = data?.hero.headline ?? "RIDE THE WAVE OF STYLE!";
  return (
    <section className="relative h-[88vh] min-h-[560px] overflow-hidden bg-black" data-testid="hero-section">
      <motion.div style={{ y }} className="absolute inset-0 grid grid-cols-2">
        <AnimatePresence mode="sync">
          {(["men", "women"] as const).map((side) => (
            <motion.div key={side + i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }} className="relative col-span-1 row-start-1 overflow-hidden" style={{ gridColumnStart: side === "men" ? 1 : 2 }}>
              <img src={HERO[i][side]} alt={side === "men" ? "Men's fashion" : "Women's fashion"} className="animate-kenburns h-full w-full object-cover" fetchPriority="high" />
            </motion.div>
          ))}
        </AnimatePresence>
      </motion.div>
      <div className="absolute inset-0" style={{ background: "linear-gradient(to right, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.75) 100%)" }} />
      <div className="relative mx-auto flex h-full max-w-[1440px] flex-col justify-end px-5 pb-16 sm:justify-center sm:pb-0 lg:px-12">
        <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mb-4 text-[11px] font-bold uppercase tracking-[0.35em] text-gold">New season · Men & Women</motion.p>
        <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }} className="max-w-3xl font-serif text-5xl font-semibold leading-[1.02] tracking-tight text-white sm:text-7xl lg:text-8xl" data-testid="hero-headline">
          {headline.split(" ").slice(0, -1).join(" ")} <span className="italic text-gold">{headline.split(" ").slice(-1)}</span>
        </motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-6 max-w-lg text-base text-[#E5E5E5] sm:text-lg">{data?.hero.subtext ?? "Discover your style. Explore endless possibilities. Shop the latest trends with ShopyTide."}</motion.p>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }} className="mt-9 flex flex-wrap gap-3">
          <Link to="/men" className="bg-gold px-7 py-3.5 text-xs font-semibold uppercase tracking-wider text-[#111] transition-colors hover:bg-gold-soft" data-testid="hero-shop-men">Shop Men</Link>
          <Link to="/women" className="bg-white px-7 py-3.5 text-xs font-semibold uppercase tracking-wider text-[#111] transition-colors hover:bg-gold" data-testid="hero-shop-women">Shop Women</Link>
          <Link to="/shop" className="border border-white/60 px-7 py-3.5 text-xs uppercase tracking-wider text-white transition-colors hover:border-gold hover:text-gold" data-testid="hero-explore">Explore Collections</Link>
        </motion.div>
        <div className="absolute bottom-6 right-5 flex gap-2 lg:right-12">
          {HERO.map((_, j) => <button key={j} type="button" aria-label={`Slide ${j + 1}`} onClick={() => setI(j)} className={`h-0.5 transition-[width,background-color] duration-500 ${i === j ? "w-10 bg-gold" : "w-5 bg-white/40"}`} data-testid={`hero-dot-${j}`} />)}
        </div>
      </div>
    </section>
  );
}

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const diff = Math.max(0, new Date(to).getTime() - now);
  if (!to || Number.isNaN(diff) || diff === 0) return null;
  const parts = [Math.floor(diff / 864e5), Math.floor(diff / 36e5) % 24, Math.floor(diff / 6e4) % 60, Math.floor(diff / 1e3) % 60];
  return (
    <div className="flex gap-3" data-testid="offer-countdown">
      {parts.map((v, k) => (
        <div key={k} className="min-w-16 border border-gold/40 bg-black/40 px-3 py-2 text-center">
          <div className="font-mono text-2xl font-semibold text-white">{String(v).padStart(2, "0")}</div>
          <div className="text-[9px] uppercase tracking-widest text-[#A3A3A3]">{["Days", "Hrs", "Min", "Sec"][k]}</div>
        </div>
      ))}
    </div>
  );
}

function Rail({ items }: { items: ProductList["items"] }) {
  return (
    <div className="-mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-2 scrollbar-none sm:gap-6" data-testid="best-sellers-rail">
      {items.map((p, i) => <div key={p.id} className="w-[46vw] shrink-0 snap-start sm:w-[30vw] lg:w-[22%]"><ProductCard p={p} index={i} /></div>)}
    </div>
  );
}

export default function Home() {
  useSeo("ShopyTide – Ride the Wave of Style! | Fashion & Lifestyle Shopping India", "Shop men's & women's fashion, accessories, jewellery, footwear, gadgets and essentials. Secure payments, COD and pan-India delivery.");
  const { data: site } = useSite();
  const { data: cats = [] } = useCategories();
  const newA = useList("home-new", "flag=new&sort=newest&limit=8");
  const trend = useList("home-trending", "flag=trending&sort=popularity&limit=8");
  const best = useList("home-best", "flag=best&sort=popularity&limit=12");
  const offer = site?.offer;
  const wrap = "mx-auto max-w-[1440px] px-5 lg:px-12";
  return (
    <div>
      <Hero />

      <section className={`${wrap} py-20`} data-testid="shop-by-category">
        <SectionHead eyebrow="Explore" title="Shop by Category" link="/shop" linkLabel="All products" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
          {cats.map((c, i) => (
            <motion.div key={c.slug} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 6) * 0.05 }}>
              <Link to={`/category/${c.slug}`} className="group relative block aspect-[3/4] overflow-hidden border border-line" data-testid={`category-tile-${c.slug}`}>
                <img src={c.image.replace("w=900", "w=500")} alt={c.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                  <h3 className="font-serif text-lg leading-tight text-white">{c.name}</h3>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[#bbb]">{c.description}</p>
                  <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-gold">Shop now <ArrowRight className="size-3 transition-transform group-hover:translate-x-1" /></span>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      <section className={`${wrap} pb-20`} data-testid="new-arrivals-section">
        <SectionHead eyebrow="Just landed" title="New Arrivals" link="/new-arrivals" />
        <ProductGrid items={newA.data?.items ?? []} loading={newA.isLoading} testid="new-arrivals-grid" />
      </section>

      <section className="border-y border-line bg-[#111] py-20" data-testid="trending-section">
        <div className={wrap}>
          <SectionHead eyebrow="Most loved right now" title="Trending Products" link="/trending" />
          <ProductGrid items={trend.data?.items ?? []} loading={trend.isLoading} testid="trending-grid" />
        </div>
      </section>

      <section className={`${wrap} py-20`} data-testid="collections-section">
        <SectionHead eyebrow="Curated" title="Exclusive Collections" />
        <div className="grid auto-rows-[260px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EDITS.map((e) => (
            <Link key={e.title} to={e.to} className={`group relative overflow-hidden ${e.span}`} data-testid={`collection-${e.title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
              <img src={e.img} alt={e.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-1000 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
              <div className="absolute bottom-0 p-6">
                <h3 className="font-serif text-2xl text-white sm:text-3xl">{e.title}</h3>
                <p className="mt-1 text-sm text-[#ccc]">{e.sub}</p>
                <span className="mt-3 inline-block border-b border-gold text-[11px] uppercase tracking-widest text-gold">Discover</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className={`${wrap} pb-20`} data-testid="best-sellers-section">
        <SectionHead eyebrow="Customer favourites" title="Best Sellers" link="/best-sellers" />
        {best.isLoading ? <ProductGrid items={[]} loading /> : <Rail items={best.data?.items ?? []} />}
      </section>

      {offer?.active && (
        <section className="relative overflow-hidden" data-testid="offer-section">
          <img src={U("1509087859087-a384654eca4d")} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
          <div className="absolute inset-0 bg-black/75" />
          <div className={`${wrap} relative grid gap-8 py-24 lg:grid-cols-2 lg:items-center`}>
            <div>
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.3em] text-gold">{offer.eyebrow}</p>
              <h2 className="font-serif text-4xl text-white sm:text-6xl" data-testid="offer-title">{offer.title}</h2>
              <p className="mt-4 max-w-md text-[#ddd]">{offer.subtitle}</p>
              {offer.code && <p className="mt-4 inline-block border border-dashed border-gold px-4 py-2 font-mono text-gold" data-testid="offer-code">{offer.code}</p>}
            </div>
            <div className="flex flex-col items-start gap-6 lg:items-end">
              <Countdown to={offer.ends_at} />
              <Link to={offer.link || "/sale"} className="bg-gold px-8 py-4 text-xs font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft" data-testid="offer-shop-now">Shop now</Link>
            </div>
          </div>
        </section>
      )}

      <section className={`${wrap} grid gap-4 py-20 md:grid-cols-2`} data-testid="editorial-banners">
        {[{ t: "Festive, Reimagined", s: "Kurtas, sarees & statement jewellery for every celebration.", to: "/category/women?sub=Ethnic%20Wear", img: U("1705921290165-14a43ba98bf2", 1000) },
          { t: "Step Into The Weekend", s: "Clean sneakers and easy layers, made for city strolls.", to: "/category/footwear?sub=Sneakers", img: U("1628413993904-94ecb60f1239", 1000) }].map((b) => (
          <Link key={b.t} to={b.to} className="group relative aspect-[4/3] overflow-hidden md:aspect-[5/4]" data-testid={`editorial-${b.t.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
            <img src={b.img} alt={b.t} loading="lazy" className="h-full w-full object-cover transition-transform duration-1000 group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-r from-black/85 to-transparent" />
            <div className="absolute left-0 top-1/2 max-w-sm -translate-y-1/2 p-8">
              <h3 className="font-serif text-4xl italic text-white">{b.t}</h3>
              <p className="mt-3 text-sm text-[#ddd]">{b.s}</p>
              <span className="mt-5 inline-flex items-center gap-2 text-xs uppercase tracking-widest text-gold">Shop the story <ArrowRight className="size-4" /></span>
            </div>
          </Link>
        ))}
      </section>

      <section className="border-y border-line bg-[#111] py-20" data-testid="why-shopytide">
        <div className={wrap}>
          <SectionHead eyebrow="Our promise" title="Why Shop With ShopyTide?" />
          <div className="grid grid-cols-2 gap-px bg-line md:grid-cols-3 lg:grid-cols-6">
            {[[ShieldCheck, "Secure Payments", "Verified server-side through trusted gateways."], [ShoppingBag, "Easy Shopping", "Fast search, filters and a simple checkout."],
              [Headphones, "Customer Support", "Raise a ticket anytime — we respond promptly."], [PackageSearch, "Order Tracking", "Live status from confirmation to delivery."],
              [CreditCard, "Multiple Payment Options", "UPI, cards, net banking, wallets & COD."], [Sparkles, "Quality-Focused Selection", "Every product is curated by our team."]].map(([I, t, d]) => {
              const Icon = I as typeof ShieldCheck;
              return (
                <div key={t as string} className="bg-[#111] p-6">
                  <Icon className="mb-4 size-6 text-gold" />
                  <h3 className="text-sm font-semibold text-white">{t as string}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#A3A3A3]">{d as string}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-beige py-20 text-[#111]" data-testid="newsletter-section">
        <div className={`${wrap} grid items-center gap-10 lg:grid-cols-2`}>
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.3em] text-[#B8860B]">Newsletter</p>
            <h2 className="font-serif text-4xl sm:text-5xl">{site?.newsletter.headline ?? "Stay Ahead of the Trends."}</h2>
            <p className="mt-3 max-w-md text-[#4B5563]">{site?.newsletter.subtext}</p>
          </div>
          <div className="[&_input[type=email]]:border-[#ccc] [&_input[type=email]]:text-[#111] [&_label]:text-[#4B5563]"><NewsletterForm /></div>
        </div>
      </section>

      <section className={`${wrap} py-20`} data-testid="social-gallery">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.25em] text-gold">@shopytide</p>
            <h2 className="font-serif text-3xl text-white sm:text-4xl">Styled by the Tide</h2>
          </div>
          <SocialLinks />
        </div>
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
          {GALLERY.map((g) => (
            <div key={g} className="group aspect-square overflow-hidden"><img src={U(g, 500)} alt="ShopyTide lifestyle" loading="lazy" className="h-full w-full object-cover transition-[transform,filter] duration-700 group-hover:scale-110 group-hover:brightness-75" /></div>
          ))}
        </div>
      </section>
    </div>
  );
}
