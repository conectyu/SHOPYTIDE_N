import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { Show, UserButton } from "@clerk/react";
import { Heart, Menu, Minus, MessageCircle, Plus, Search, ShoppingBag, User, X } from "lucide-react";
import { SiFacebook, SiInstagram, SiPinterest, SiX, SiYoutube } from "@icons-pack/react-simple-icons";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { QuickView } from "@/components/product";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { inr } from "@/lib/format";
import { useShop } from "@/lib/store";
import type { Category, SiteSettings, Suggest } from "@/lib/types";
import { useAuthEnabled } from "@/components/auth/ClerkAuthProvider";

export const useSite = () => useQuery({ queryKey: ["site"], queryFn: () => apiGet<SiteSettings>("/site"), staleTime: 60_000 });
export const useCategories = () => useQuery({ queryKey: ["categories"], queryFn: () => apiGet<Category[]>("/categories"), staleTime: 300_000 });

const NAV: { label: string; to: string; mega?: string[] }[] = [
  { label: "Home", to: "/" },
  { label: "New Arrivals", to: "/new-arrivals" },
  { label: "Men", to: "/men", mega: ["men"] },
  { label: "Women", to: "/women", mega: ["women"] },
  { label: "Accessories", to: "/accessories", mega: ["accessories", "watches", "bags"] },
  { label: "Jewellery", to: "/jewellery", mega: ["jewellery"] },
  { label: "Footwear", to: "/footwear", mega: ["footwear"] },
  { label: "Essentials", to: "/essentials", mega: ["beauty", "home-living", "travel", "lifestyle"] },
  { label: "Gadgets & Lifestyle", to: "/gadgets", mega: ["gadgets"] },
  { label: "Sale", to: "/sale" },
];

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" className={`flex flex-col leading-none ${className}`} data-testid="header-logo" aria-label="ShopyTide home">
      <span className="font-serif text-lg font-bold uppercase tracking-[0.18em] text-gold sm:text-2xl sm:tracking-[0.25em]">ShopyTide</span>
      <span className="mt-1 hidden text-[8px] uppercase tracking-[0.35em] text-[#A3A3A3] sm:block">Ride the wave of style</span>
    </Link>
  );
}

function AnnouncementBar() {
  const { data } = useSite();
  const msgs = data?.announcements?.length ? data.announcements : ["Welcome to ShopyTide — Ride the Wave of Style!"];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % msgs.length), 4000);
    return () => clearInterval(t);
  }, [msgs.length]);
  return (
    <div className="flex h-9 items-center justify-center overflow-hidden border-b border-[#222] bg-[#111] px-4 text-[11px] uppercase tracking-widest text-gold" data-testid="announcement-bar">
      <AnimatePresence mode="wait">
        <motion.span key={i} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: 0.35 }} className="truncate">
          {msgs[i % msgs.length]}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function MegaMenu({ cats }: { cats: Category[] }) {
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}
      className="absolute left-0 top-full z-40 w-full border-b border-line bg-[#141414] shadow-2xl" data-testid="mega-menu">
      <div className="mx-auto grid max-w-7xl grid-cols-5 gap-8 px-8 py-8">
        <div className="col-span-3 grid grid-cols-3 gap-6">
          {cats.map((c) => (
            <div key={c.slug}>
              <Link to={`/category/${c.slug}`} className="mb-3 block font-serif text-lg text-white hover:text-gold">{c.name}</Link>
              <ul className="space-y-1.5">
                {c.subcategories.slice(0, 8).map((s) => (
                  <li key={s}><Link to={`/category/${c.slug}?sub=${encodeURIComponent(s)}`} className="text-sm text-[#A3A3A3] transition-colors hover:text-gold" data-testid={`mega-link-${c.slug}-${s.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{s}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="col-span-2 grid grid-cols-2 gap-4">
          {cats.slice(0, 2).map((c) => (
            <Link key={c.slug} to={`/category/${c.slug}`} className="group relative aspect-[4/5] overflow-hidden">
              <img src={c.image} alt={c.name} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 p-4 text-sm uppercase tracking-widest text-white">Shop {c.name}</span>
            </Link>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

function SearchOverlay() {
  const { searchOpen, setSearchOpen } = useShop();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();
  const recent = useMemo<string[]>(() => JSON.parse(localStorage.getItem("st_searches") || "[]"), [searchOpen]);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 220); return () => clearTimeout(t); }, [q]);
  const { data } = useQuery({ queryKey: ["suggest", debounced], queryFn: () => apiGet<Suggest>(`/search/suggest?q=${encodeURIComponent(debounced)}`), enabled: debounced.length >= 2 });
  const go = (term: string) => {
    if (!term.trim()) return;
    localStorage.setItem("st_searches", JSON.stringify([term, ...recent.filter((r) => r !== term)].slice(0, 6)));
    setSearchOpen(false); setQ("");
    navigate(`/search?q=${encodeURIComponent(term)}`);
  };
  return (
    <AnimatePresence>
      {searchOpen && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] bg-black/95 backdrop-blur-xl" data-testid="search-overlay">
          <div className="mx-auto max-w-3xl px-5 pt-20">
            <button type="button" onClick={() => setSearchOpen(false)} className="absolute right-5 top-5 p-2 text-white hover:text-gold" aria-label="Close search" data-testid="search-close-button"><X /></button>
            <form onSubmit={(e) => { e.preventDefault(); go(q); }} className="flex items-center gap-3 border-b border-gold pb-3">
              <Search className="size-6 text-gold" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for shirts, sneakers, earbuds…" className="w-full bg-transparent font-serif text-2xl text-white outline-none placeholder:text-[#555] sm:text-3xl" data-testid="search-input" />
            </form>
            {data && debounced.length >= 2 ? (
              <div className="mt-8 space-y-6">
                {data.categories.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {data.categories.map((c) => <Link key={c.slug} to={`/category/${c.slug}`} onClick={() => setSearchOpen(false)} className="border border-[#444] px-3 py-1 text-xs uppercase tracking-wider text-white hover:border-gold">{c.name}</Link>)}
                  </div>
                )}
                <ul className="divide-y divide-line" data-testid="search-suggestions">
                  {data.products.map((p) => (
                    <li key={p.slug}>
                      <Link to={`/product/${p.slug}`} onClick={() => setSearchOpen(false)} className="flex items-center gap-4 py-3 hover:bg-white/5" data-testid={`search-suggestion-${p.slug}`}>
                        <img src={p.image} alt="" className="size-14 object-cover" />
                        <span className="flex-1 text-sm text-white">{p.name}</span>
                        <span className="font-mono text-sm text-gold">{inr(p.price)}</span>
                      </Link>
                    </li>
                  ))}
                  {data.products.length === 0 && <li className="py-6 text-sm text-[#A3A3A3]">No matches — try another word.</li>}
                </ul>
              </div>
            ) : (
              <div className="mt-8">
                <p className="mb-3 text-[11px] uppercase tracking-[0.2em] text-[#A3A3A3]">{recent.length ? "Recent searches" : "Popular"}</p>
                <div className="flex flex-wrap gap-2">
                  {(recent.length ? recent : ["Kurta", "Sneakers", "Dress", "Earbuds", "Watch", "Backpack"]).map((t) => (
                    <button key={t} type="button" onClick={() => go(t)} className="border border-[#444] px-3 py-1.5 text-xs text-white transition-colors hover:border-gold hover:text-gold">{t}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function CartDrawer() {
  const { bag, cartOpen, setCartOpen, updateLine, removeLine } = useShop();
  const subtotal = bag.reduce((s, x) => s + x.price * x.quantity, 0);
  const { data: site } = useSite();
  const free = site?.shipping.free_threshold ?? 999;
  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 border-line bg-[#111] p-0 sm:max-w-md" data-testid="cart-drawer">
        <div className="border-b border-line p-5">
          <SheetTitle className="font-serif text-2xl text-white">Your Bag ({bag.length})</SheetTitle>
          {bag.length > 0 && (
            <p className="mt-2 text-xs text-[#A3A3A3]">{subtotal >= free ? "You've unlocked free shipping." : `Add ${inr(free - subtotal)} more for free shipping.`}</p>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {bag.length === 0 ? (
            <div className="grid h-full place-items-center text-center" data-testid="cart-drawer-empty">
              <div>
                <ShoppingBag className="mx-auto mb-4 size-10 text-gold" />
                <p className="font-serif text-xl text-white">Your bag is empty</p>
                <Link to="/shop" onClick={() => setCartOpen(false)} className="mt-5 inline-block bg-gold px-6 py-3 text-xs font-semibold uppercase tracking-wider text-[#111]">Start shopping</Link>
              </div>
            </div>
          ) : (
            <ul className="space-y-5">
              {bag.map((x, i) => (
                <motion.li layout key={`${x.product_id}-${x.size}-${x.color}`} className="flex gap-4" data-testid={`cart-drawer-item-${i}`}>
                  <img src={x.image} alt={x.name} className="h-24 w-20 object-cover" />
                  <div className="flex flex-1 flex-col">
                    <Link to={`/product/${x.slug}`} onClick={() => setCartOpen(false)} className="text-sm text-white hover:text-gold">{x.name}</Link>
                    <p className="text-xs text-[#A3A3A3]">{[x.size, x.color].filter(Boolean).join(" · ")}</p>
                    <div className="mt-auto flex items-center justify-between">
                      <div className="flex items-center border border-[#333]">
                        <button type="button" aria-label="Decrease" className="p-1.5" onClick={() => (x.quantity > 1 ? updateLine(i, { quantity: x.quantity - 1 }) : removeLine(i))} data-testid={`cart-drawer-dec-${i}`}><Minus className="size-3" /></button>
                        <span className="w-7 text-center font-mono text-xs" data-testid={`cart-drawer-qty-${i}`}>{x.quantity}</span>
                        <button type="button" aria-label="Increase" className="p-1.5" onClick={() => updateLine(i, { quantity: Math.min(10, x.quantity + 1) })} data-testid={`cart-drawer-inc-${i}`}><Plus className="size-3" /></button>
                      </div>
                      <span className="font-mono text-sm text-white">{inr(x.price * x.quantity)}</span>
                    </div>
                  </div>
                  <button type="button" aria-label="Remove" onClick={() => removeLine(i)} className="self-start text-[#777] hover:text-white" data-testid={`cart-drawer-remove-${i}`}><X className="size-4" /></button>
                </motion.li>
              ))}
            </ul>
          )}
        </div>
        {bag.length > 0 && (
          <div className="space-y-3 border-t border-line p-5">
            <div className="flex justify-between text-sm"><span className="text-[#A3A3A3]">Subtotal</span><span className="font-mono text-white" data-testid="cart-drawer-subtotal">{inr(subtotal)}</span></div>
            <p className="text-[11px] text-[#777]">Prices include GST. Shipping and coupons are applied at checkout.</p>
            <div className="grid grid-cols-2 gap-2">
              <Link to="/cart" onClick={() => setCartOpen(false)} className="border border-[#444] py-3 text-center text-xs uppercase tracking-wider text-white hover:border-gold" data-testid="cart-drawer-view-bag">View bag</Link>
              <Link to="/checkout" onClick={() => setCartOpen(false)} className="bg-gold py-3 text-center text-xs font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft" data-testid="cart-drawer-checkout">Checkout</Link>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Header() {
  const { bagCount, wishlist, setCartOpen, setSearchOpen, me } = useShop();
  const authEnabled = useAuthEnabled();
  const { data: cats = [] } = useCategories();
  const [mega, setMega] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMega(null); setMobile(false); }, [loc.pathname, loc.search]);
  const megaCats = (slugs?: string[]) => cats.filter((c) => slugs?.includes(c.slug));
  const active = NAV.find((n) => n.label === mega);
  return (
    <header className="sticky top-0 z-50 border-b border-[#222] bg-[#0D0D0D]/95 backdrop-blur-md" onMouseLeave={() => setMega(null)} data-testid="site-header">
      <div className="mx-auto flex max-w-[1440px] items-center gap-2 px-3 py-3.5 sm:gap-4 sm:px-4 lg:px-8">
        <button type="button" className="p-1 text-white xl:hidden" aria-label="Open menu" onClick={() => setMobile(true)} data-testid="mobile-menu-button"><Menu /></button>
        <Logo />
        <nav className="mx-auto hidden items-center gap-4 2xl:gap-7 xl:flex" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.label} to={n.to} end={n.to === "/"} onMouseEnter={() => setMega(n.mega ? n.label : null)} data-testid={`nav-link-${n.label.toLowerCase().replace(/[^a-z]+/g, "-")}`}
              className={({ isActive }) => `relative whitespace-nowrap py-2 text-[11px] font-medium uppercase tracking-[0.1em] transition-colors hover:text-gold 2xl:text-xs 2xl:tracking-[0.14em] ${isActive ? "text-gold" : n.label === "Sale" ? "text-[#E5C158]" : "text-[#E5E5E5]"} after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-gold after:transition-transform hover:after:scale-x-100`}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 xl:ml-0">
          <button type="button" aria-label="Search" onClick={() => setSearchOpen(true)} className="p-2 text-[#ccc] transition-colors hover:text-gold" data-testid="header-search-button"><Search className="size-5" /></button>
          {authEnabled ? (
            <>
              <Show when="signed-in">
                <Link to={me?.role === "admin" ? "/admin" : "/account"} className="hidden p-2 text-[10px] uppercase tracking-widest text-gold sm:block" data-testid="header-account-link">{me?.role === "admin" ? "Admin" : "Account"}</Link>
                <div className="p-1.5"><UserButton /></div>
              </Show>
              <Show when="signed-out">
                <Link to="/sign-in" aria-label="Account" className="p-2 text-[#ccc] transition-colors hover:text-gold" data-testid="header-signin-link"><User className="size-5" /></Link>
              </Show>
            </>
          ) : (
            <Link to="/sign-in" aria-label="Account" className="p-2 text-[#ccc] transition-colors hover:text-gold" data-testid="header-signin-link"><User className="size-5" /></Link>
          )}
          <Link to="/wishlist" aria-label="Wishlist" className="relative p-2 text-[#ccc] transition-colors hover:text-gold" data-testid="header-wishlist-link">
            <Heart className="size-5" />
            {wishlist.length > 0 && <span className="absolute right-0 top-0 grid size-4 place-items-center rounded-full bg-gold text-[9px] font-bold text-[#111]" data-testid="header-wishlist-count">{wishlist.length}</span>}
          </Link>
          <button type="button" aria-label="Bag" onClick={() => setCartOpen(true)} className="relative p-2 text-[#ccc] transition-colors hover:text-gold" data-testid="header-cart-button">
            <ShoppingBag className="size-5" />
            <AnimatePresence>
              {bagCount > 0 && (
                <motion.span key={bagCount} initial={{ scale: 0.4 }} animate={{ scale: 1 }} className="absolute right-0 top-0 grid size-4 place-items-center rounded-full bg-gold text-[9px] font-bold text-[#111]" data-testid="header-cart-count">{bagCount}</motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>
      </div>
      <AnimatePresence>{active?.mega && megaCats(active.mega).length > 0 && <MegaMenu key={active.label} cats={megaCats(active.mega)} />}</AnimatePresence>
      <Sheet open={mobile} onOpenChange={setMobile}>
        <SheetContent side="left" className="w-[86vw] max-w-sm border-line bg-[#0D0D0D] p-0" data-testid="mobile-menu">
          <div className="border-b border-line p-5"><SheetTitle className="font-serif text-xl uppercase tracking-[0.25em] text-gold">ShopyTide</SheetTitle></div>
          <nav className="flex flex-col overflow-y-auto p-2">
            {NAV.map((n) => (
              <div key={n.label} className="border-b border-[#1a1a1a]">
                <Link to={n.to} className="block px-3 py-3.5 text-sm uppercase tracking-widest text-white" data-testid={`mobile-nav-${n.label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{n.label}</Link>
                {n.mega && (
                  <div className="flex gap-2 overflow-x-auto px-3 pb-3 scrollbar-none">
                    {megaCats(n.mega).flatMap((c) => c.subcategories.slice(0, 6).map((s) => (
                      <Link key={c.slug + s} to={`/category/${c.slug}?sub=${encodeURIComponent(s)}`} className="shrink-0 border border-[#333] px-2.5 py-1 text-[11px] text-[#A3A3A3]">{s}</Link>
                    )))}
                  </div>
                )}
              </div>
            ))}
            <Link to="/track-order" className="px-3 py-3.5 text-sm text-[#A3A3A3]">Track my order</Link>
            <Link to="/account" className="px-3 py-3.5 text-sm text-[#A3A3A3]">My account</Link>
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}

export function NewsletterForm({ compact = false }: { compact?: boolean }) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = compact ? "footer" : "home";
  return (
    <form className="w-full" data-testid={`newsletter-form-${id}`} onSubmit={async (e) => {
      e.preventDefault();
      if (!/^\S+@\S+\.\S+$/.test(email)) return toast.error("Enter a valid email address");
      if (!consent) return toast.error("Please tick the consent box to subscribe");
      setBusy(true);
      try {
        const r = await apiPost<{ already: boolean }>("/newsletter", { email, consent });
        toast.success(r.already ? "You're already subscribed." : "You're on the list. Welcome to ShopyTide!");
        setEmail(""); setConsent(false);
      } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
    }}>
      <div className="flex">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" aria-label="Email address"
          className="min-w-0 flex-1 border border-[#333] bg-transparent px-4 py-3 text-sm text-white outline-none focus:border-gold" data-testid={`newsletter-email-${id}`} />
        <button disabled={busy} className="bg-gold px-5 text-xs font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft disabled:opacity-60" data-testid={`newsletter-submit-${id}`}>Subscribe</button>
      </div>
      <label className="mt-3 flex items-start gap-2 text-[11px] text-[#8a8a8a]">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#D4AF37]" data-testid={`newsletter-consent-${id}`} />
        I agree to receive marketing emails from ShopyTide and accept the Privacy Policy.
      </label>
    </form>
  );
}

const SOCIAL_ICONS: Record<string, typeof SiInstagram> = { instagram: SiInstagram, facebook: SiFacebook, youtube: SiYoutube, x: SiX, pinterest: SiPinterest };

export function SocialLinks() {
  const { data } = useSite();
  const links = Object.entries(data?.social ?? {}).filter(([, v]) => v);
  if (!links.length) return <p className="text-xs text-[#666]" data-testid="social-links-empty">Social profiles coming soon.</p>;
  return (
    <div className="flex gap-3" data-testid="social-links">
      {links.map(([k, v]) => { const I = SOCIAL_ICONS[k]; return I ? <a key={k} href={v} target="_blank" rel="noreferrer" aria-label={k} className="text-[#999] hover:text-gold"><I size={18} /></a> : null; })}
    </div>
  );
}

function Footer() {
  const { data } = useSite();
  const col = (title: string, links: [string, string][]) => (
    <div>
      <h3 className="mb-4 text-xs font-bold uppercase tracking-[0.2em] text-white">{title}</h3>
      <ul className="space-y-2.5 text-sm">{links.map(([l, to]) => <li key={l}><Link to={to} className="transition-colors hover:text-gold" data-testid={`footer-link-${l.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{l}</Link></li>)}</ul>
    </div>
  );
  return (
    <footer className="border-t border-[#1F1F1F] bg-[#080808] text-[#999]" data-testid="site-footer">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-10 px-6 py-16 md:grid-cols-2 lg:grid-cols-5 lg:px-12">
        <div className="lg:col-span-2">
          <Logo />
          <p className="mt-5 max-w-sm text-sm leading-relaxed">ShopyTide is an Indian online destination for fashion, accessories, jewellery, footwear, gadgets and everyday essentials. Ride the Wave of Style!</p>
          <div className="mt-6 max-w-sm"><NewsletterForm compact /></div>
          <div className="mt-6"><SocialLinks /></div>
        </div>
        {col("Shop", [["New Arrivals", "/new-arrivals"], ["Men", "/men"], ["Women", "/women"], ["Accessories", "/accessories"], ["Footwear", "/footwear"], ["Sale", "/sale"]])}
        {col("Help", [["Contact Us", "/contact"], ["FAQs", "/faq"], ["Track My Order", "/track-order"], ["My Account", "/account"], ["Wishlist", "/wishlist"], ["Customer Support", "/contact"]])}
        {col("Policies", [["About ShopyTide", "/about"], ["Shipping Policy", "/shipping-policy"], ["Return & Refund", "/return-refund-policy"], ["Cancellation Policy", "/cancellation-policy"], ["Privacy Policy", "/privacy-policy"], ["Terms & Conditions", "/terms-and-conditions"], ["Payment Policy", "/payment-policy"], ["Disclaimer", "/disclaimer"]])}
      </div>
      <div className="border-t border-[#1F1F1F] px-6 py-6 text-center text-xs lg:px-12">
        © {new Date().getFullYear()} {data?.business.name ?? "ShopyTide"}. All rights reserved. · Prices in INR, inclusive of GST.
      </div>
    </footer>
  );
}

const AWAY_MS = 30 * 60 * 1000; // a "return visit" = back after 30+ minutes

/** Gentle reminder for returning shoppers whose bag still has items (stored in this browser). */
function BagReminder() {
  const { bag, bagCount, setCartOpen } = useShop();
  const loc = useLocation();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const last = Number(localStorage.getItem("st_last_seen") || 0);
    const dismissed = sessionStorage.getItem("st_bag_reminder_closed") === "1";
    if (bag.length && last && Date.now() - last > AWAY_MS && !dismissed) setShow(true);
    const stamp = () => localStorage.setItem("st_last_seen", String(Date.now()));
    stamp();
    const t = setInterval(stamp, 60_000);
    window.addEventListener("beforeunload", stamp);
    return () => { clearInterval(t); window.removeEventListener("beforeunload", stamp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = () => { setShow(false); sessionStorage.setItem("st_bag_reminder_closed", "1"); };
  const hidden = !show || !bag.length || ["/cart", "/checkout"].includes(loc.pathname) || loc.pathname.startsWith("/admin");
  return (
    <AnimatePresence>
      {!hidden && (
        <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ duration: 0.35 }}
          className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-xl items-center gap-3 border border-gold/40 bg-[#141414]/95 p-3 shadow-2xl backdrop-blur sm:bottom-6" data-testid="bag-reminder">
          <div className="flex -space-x-3">
            {bag.slice(0, 3).map((b) => <img key={b.product_id + b.size + b.color} src={b.image} alt="" className="size-11 border-2 border-[#141414] object-cover" />)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white" data-testid="bag-reminder-text">Welcome back! {bagCount} {bagCount === 1 ? "item is" : "items are"} still waiting in your bag.</p>
            <p className="truncate text-xs text-[#A3A3A3]">{bag[0].name}{bag.length > 1 ? ` + ${bag.length - 1} more` : ""}</p>
          </div>
          <button type="button" onClick={() => { close(); setCartOpen(true); }} className="shrink-0 bg-gold px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft" data-testid="bag-reminder-view">View bag</button>
          <button type="button" aria-label="Dismiss" onClick={close} className="shrink-0 p-1 text-[#777] hover:text-white" data-testid="bag-reminder-dismiss"><X className="size-4" /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function WhatsAppButton() {
  const { data } = useSite();
  const n = (data?.whatsapp_number ?? "").replace(/\D/g, "");
  if (!n) return null;
  return (
    <a href={`https://wa.me/${n}?text=${encodeURIComponent("Hi ShopyTide, I need help with")}`} target="_blank" rel="noreferrer" aria-label="WhatsApp support" data-testid="whatsapp-button"
      className="fixed bottom-20 right-5 z-40 grid size-12 place-items-center rounded-full bg-[#25D366] text-white shadow-xl transition-transform hover:scale-110 sm:bottom-6">
      <MessageCircle className="size-6" />
    </a>
  );
}

export default function Layout() {
  const loc = useLocation();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [loc.pathname]);
  return (
    <div className="flex min-h-screen flex-col bg-[#0D0D0D] text-[#F5F5F5]">
      <AnnouncementBar />
      <Header />
      <motion.main key={loc.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="flex-1">
        <Outlet />
      </motion.main>
      <Footer />
      <SearchOverlay />
      <CartDrawer />
      <QuickView />
      <WhatsAppButton />
      <BagReminder />
      <Toaster position="bottom-right" richColors />
    </div>
  );
}
