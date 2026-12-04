import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Minus, Plus, Ruler, Share2, ShieldCheck, Truck, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Price, ProductCard, SectionHead, SizeColorPicker, Stars, WishButton } from "@/components/product";
import { useSite } from "@/components/layout/Shell";
import { apiGet, errMsg } from "@/lib/api";
import { inr, PIN_RE, useSeo } from "@/lib/format";
import { getRecent, pushRecent, useShop } from "@/lib/store";
import type { PinResult, ProductDetail, ProductList } from "@/lib/types";
import { cn } from "@/lib/utils";

function Gallery({ images, name }: { images: string[]; name: string }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  return (
    <div className="flex flex-col-reverse gap-3 md:flex-row" data-testid="product-gallery">
      <div className="flex gap-2 md:flex-col">
        {images.map((src, j) => (
          <button key={src} type="button" onClick={() => setI(j)} aria-label={`View image ${j + 1}`} data-testid={`gallery-thumb-${j}`}
            className={cn("h-20 w-16 overflow-hidden border transition-colors md:h-24 md:w-20", i === j ? "border-gold" : "border-line opacity-70 hover:opacity-100")}>
            <img src={src.replace("w=900", "w=200")} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
      <div className="relative aspect-[3/4] flex-1 cursor-zoom-in overflow-hidden bg-panel"
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}
        onMouseLeave={() => setZoom(null)} data-testid="gallery-main">
        <motion.img key={images[i]} initial={{ opacity: 0 }} animate={{ opacity: 1 }} src={images[i]?.replace("w=900", "w=1400")} alt={`${name} – view ${i + 1}`}
          className="h-full w-full object-cover transition-transform duration-200" style={zoom ? { transform: "scale(2)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined} />
      </div>
    </div>
  );
}

const SIZE_GUIDES: Record<string, { head: string[]; rows: string[][] }> = {
  a: { head: ["Size", "Chest (in)", "Waist (in)", "Length (in)"], rows: [["XS", "34", "28", "26"], ["S", "36", "30", "27"], ["M", "38", "32", "28"], ["L", "40", "34", "29"], ["XL", "42", "36", "30"], ["XXL", "44", "38", "31"]] },
  w: { head: ["Size", "Waist (in)", "Hip (in)"], rows: [["28", "28", "36"], ["30", "30", "38"], ["32", "32", "40"], ["34", "34", "42"], ["36", "36", "44"]] },
  s: { head: ["UK", "EU", "Foot length (cm)"], rows: [["5", "38", "24.1"], ["6", "39", "24.8"], ["7", "41", "25.4"], ["8", "42", "26.2"], ["9", "43", "27.1"], ["10", "44", "27.9"]] },
};

function PincodeCheck() {
  const [pin, setPin] = useState(localStorage.getItem("st_pin") ?? "");
  const [res, setRes] = useState<PinResult | null>(null);
  const [err, setErr] = useState("");
  const check = async () => {
    setErr(""); setRes(null);
    if (!PIN_RE.test(pin)) return setErr("Enter a valid 6-digit PIN code");
    try { const r = await apiGet<PinResult>(`/pincode/${pin}`); setRes(r); localStorage.setItem("st_pin", pin); } catch (e) { setErr(errMsg(e)); }
  };
  const eta = (d: number) => new Date(Date.now() + d * 864e5).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return (
    <div className="border border-line p-4" data-testid="pincode-checker">
      <p className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-[#A3A3A3]"><Truck className="size-4 text-gold" /> Check delivery</p>
      <div className="flex">
        <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="Enter PIN code" className="flex-1 border border-[#333] bg-transparent px-3 py-2 text-sm outline-none focus:border-gold" data-testid="pincode-input" />
        <button type="button" onClick={check} className="border border-gold px-4 text-xs uppercase tracking-wider text-gold hover:bg-gold hover:text-[#111]" data-testid="pincode-check-button">Check</button>
      </div>
      {err && <p className="mt-2 text-xs text-red-400" data-testid="pincode-error">{err}</p>}
      {res && (
        <p className={cn("mt-2 text-xs", res.serviceable ? "text-emerald-400" : "text-red-400")} data-testid="pincode-result">
          {res.serviceable ? `Delivery by ${eta(res.min_days ?? 4)} – ${eta(res.max_days ?? 8)} · ${res.cod ? "COD available" : "Prepaid only"}` : res.message}
        </p>
      )}
    </div>
  );
}

export default function ProductPage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { addToBag } = useShop();
  const { data: site } = useSite();
  const { data, isLoading, isError } = useQuery({ queryKey: ["product", slug], queryFn: () => apiGet<ProductDetail>(`/products/${slug}`) });
  const p = data?.product;
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [qty, setQty] = useState(1);
  const [recentIds] = useState(() => getRecent().filter((id) => id !== p?.id).slice(0, 8));
  const recent = useQuery({ queryKey: ["products", "recent", recentIds.join(",")], queryFn: () => apiGet<ProductList>(`/products?ids=${recentIds.join(",")}&limit=8`), enabled: recentIds.length > 0 });
  useEffect(() => { if (p) { pushRecent(p.id); setColor(p.colors[0]?.name ?? ""); setSize(""); setQty(1); } }, [p]);
  useSeo(p?.seo_title || p?.name || "Product", p?.seo_description || "Shop at ShopyTide", {
    image: p?.images[0],
    jsonLd: p ? { "@context": "https://schema.org", "@graph": [
      { "@type": "Product", name: p.name, image: p.images, description: p.description, sku: p.sku, brand: { "@type": "Brand", name: p.brand },
        offers: { "@type": "Offer", priceCurrency: "INR", price: p.price, availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", url: window.location.href },
        ...(p.rating_count ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating_avg, reviewCount: p.rating_count } } : {}) },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: window.location.origin },
        { "@type": "ListItem", position: 2, name: p.category, item: `${window.location.origin}/category/${p.category}` }, { "@type": "ListItem", position: 3, name: p.name }] }] } : null,
  });

  if (isLoading) return <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-10 lg:grid-cols-2 lg:px-12"><div className="aspect-[3/4] animate-pulse bg-panel" /><div className="h-96 animate-pulse bg-panel" /></div>;
  if (isError || !p) return <div className="py-32 text-center" data-testid="product-not-found"><p className="font-serif text-3xl">Product not found</p><Link to="/shop" className="mt-4 inline-block text-gold underline">Continue shopping</Link></div>;

  const kind = p.sizes[0]?.startsWith("UK") ? "s" : /^\d+$/.test(p.sizes[0] ?? "") ? "w" : p.sizes.length ? "a" : "";
  const add = (buy = false) => {
    if (p.sizes.length && !size) return toast.error("Please select a size");
    if (addToBag(p, { size, color, quantity: qty, silent: buy }) && buy) navigate("/checkout");
  };
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) await navigator.share({ title: p.name, url }).catch(() => {});
    else { await navigator.clipboard.writeText(url); toast.success("Link copied"); }
  };
  const sh = site?.shipping;

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-8 pb-28 lg:px-12 lg:pb-12" data-testid="product-page">
      <nav className="mb-6 text-xs text-[#777]" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-gold">Home</Link> / <Link to={`/category/${p.category}`} className="hover:text-gold">{p.category}</Link> / <span className="text-[#ccc]">{p.name}</span>
      </nav>
      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start"><Gallery images={p.images} name={p.name} /></div>
        <div className="space-y-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-gold">{p.brand} · {p.subcategory}</p>
            <h1 className="mt-2 font-serif text-3xl leading-tight text-white sm:text-4xl" data-testid="product-title">{p.name}</h1>
            <div className="mt-3"><Stars value={p.rating_avg} count={p.rating_count} /></div>
          </div>
          <div>
            <Price price={p.price} mrp={p.mrp} pct={p.discount_pct} size="lg" />
            <p className="mt-1 text-xs text-[#777]">MRP inclusive of all taxes (GST {p.gst_rate}%)</p>
          </div>
          <SizeColorPicker p={p} size={size} setSize={setSize} color={color} setColor={setColor} />
          {kind && (
            <Dialog>
              <DialogTrigger className="flex items-center gap-2 text-xs uppercase tracking-wider text-gold underline-offset-4 hover:underline" data-testid="size-guide-button"><Ruler className="size-4" /> Size guide</DialogTrigger>
              <DialogContent className="border-line bg-panel" data-testid="size-guide-dialog">
                <DialogTitle className="font-serif text-2xl">Size guide</DialogTitle>
                <table className="w-full text-sm"><thead><tr>{SIZE_GUIDES[kind].head.map((h) => <th key={h} className="border-b border-line py-2 text-left text-xs uppercase text-[#A3A3A3]">{h}</th>)}</tr></thead>
                  <tbody>{SIZE_GUIDES[kind].rows.map((r) => <tr key={r[0]}>{r.map((c, k) => <td key={k} className="border-b border-[#1f1f1f] py-2 font-mono">{c}</td>)}</tr>)}</tbody></table>
                <p className="text-xs text-[#A3A3A3]">Measurements are body measurements. If between sizes, size up for a relaxed fit.</p>
              </DialogContent>
            </Dialog>
          )}
          <div className="flex items-center gap-4">
            <div className="flex items-center border border-[#444]">
              <button type="button" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))} className="p-3" data-testid="qty-decrease"><Minus className="size-4" /></button>
              <span className="w-10 text-center font-mono" data-testid="qty-value">{qty}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setQty((q) => Math.min(Math.min(10, p.stock), q + 1))} className="p-3" data-testid="qty-increase"><Plus className="size-4" /></button>
            </div>
            <p className={cn("text-xs", p.stock > 5 ? "text-emerald-400" : p.stock > 0 ? "text-amber-400" : "text-red-400")} data-testid="stock-status">
              {p.stock > 5 ? "In stock" : p.stock > 0 ? `Only ${p.stock} left` : "Out of stock"}
            </p>
          </div>
          <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-line bg-[#0D0D0D]/95 p-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
            <button type="button" disabled={p.stock <= 0} onClick={() => add(false)} className="flex-1 border border-gold py-4 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold hover:text-[#111] disabled:opacity-40" data-testid="add-to-cart-button">Add to bag</button>
            <button type="button" disabled={p.stock <= 0} onClick={() => add(true)} className="flex-1 bg-gold py-4 text-xs font-semibold uppercase tracking-wider text-[#111] transition-colors hover:bg-gold-soft disabled:opacity-40" data-testid="buy-now-button">Buy now</button>
            <WishButton id={p.id} className="size-auto w-14 border border-[#444] bg-transparent" />
            <button type="button" onClick={share} aria-label="Share product" className="hidden w-14 place-items-center border border-[#444] text-white hover:text-gold sm:grid" data-testid="share-button"><Share2 className="size-4" /></button>
          </div>
          <PincodeCheck />
          <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-[#A3A3A3]">
            <div className="border border-line p-3"><ShieldCheck className="mx-auto mb-1 size-4 text-gold" />Secure payments</div>
            <div className="border border-line p-3"><Truck className="mx-auto mb-1 size-4 text-gold" />Free above {inr(sh?.free_threshold ?? 999)}</div>
            <div className="border border-line p-3"><RotateCcw className="mx-auto mb-1 size-4 text-gold" />Easy returns*</div>
          </div>
          <Tabs defaultValue="details" className="pt-2">
            <TabsList variant="line" className="w-full justify-start gap-4 border-b border-line">
              {["details", "specs", "shipping", "returns"].map((t) => <TabsTrigger key={t} value={t} className="text-xs uppercase tracking-wider" data-testid={`tab-${t}`}>{t === "specs" ? "Specifications" : t}</TabsTrigger>)}
            </TabsList>
            <TabsContent value="details" className="space-y-3 pt-4 text-sm leading-relaxed text-[#ccc]">
              <p>{p.description}</p>
              <ul className="list-disc space-y-1 pl-5">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
            </TabsContent>
            <TabsContent value="specs" className="pt-4">
              <dl className="grid grid-cols-2 gap-y-2 text-sm">
                {[["SKU", p.sku], ["Category", p.subcategory], ["Brand", p.brand], ["Colours", p.colors.map((c) => c.name).join(", ") || "—"], ["Sizes", p.sizes.join(", ") || "One size"], ["Weight", p.weight_g ? `${p.weight_g} g` : "—"], ["GST", `${p.gst_rate}%`]].map(([k, v]) => (
                  <div key={k} className="contents"><dt className="text-[#777]">{k}</dt><dd className="text-white">{v}</dd></div>
                ))}
              </dl>
            </TabsContent>
            <TabsContent value="shipping" className="pt-4 text-sm text-[#ccc]">{p.shipping_info} Standard shipping {inr(sh?.flat_rate ?? 79)}, free on orders above {inr(sh?.free_threshold ?? 999)}. <Link to="/shipping-policy" className="text-gold underline">Shipping policy</Link></TabsContent>
            <TabsContent value="returns" className="pt-4 text-sm text-[#ccc]">Eligible items can be returned within 7 days of delivery in unused condition with tags. <Link to="/return-refund-policy" className="text-gold underline">Return & refund policy</Link></TabsContent>
          </Tabs>
        </div>
      </div>

      <section className="mt-20" data-testid="reviews-section">
        <SectionHead title="Customer Reviews" />
        {data.reviews.length === 0 ? (
          <p className="text-sm text-[#A3A3A3]" data-testid="reviews-empty">No reviews yet. Customers who receive this product can review it from My Orders.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">{data.reviews.map((r) => (
            <div key={r.id} className="border border-line p-5"><Stars value={r.rating} count={1} /><p className="mt-2 font-medium text-white">{r.title}</p><p className="mt-1 text-sm text-[#ccc]">{r.body}</p><p className="mt-3 text-xs text-[#777]">{r.author}{r.verified && " · Verified purchase"}</p></div>
          ))}</div>
        )}
      </section>

      {data.together.length > 0 && (
        <section className="mt-20" data-testid="frequently-bought-together">
          <SectionHead eyebrow="Complete the look" title="Frequently Bought Together" />
          <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">{[p, ...data.together].map((x, i) => <ProductCard key={x.id} p={x} index={i} />)}</div>
        </section>
      )}
      <section className="mt-20" data-testid="similar-products">
        <SectionHead title="Similar Products" link={`/category/${p.category}`} />
        <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">{data.similar.slice(0, 8).map((x, i) => <ProductCard key={x.id} p={x} index={i} />)}</div>
      </section>
      {recent.data && recent.data.items.length > 0 && (
        <section className="mt-20" data-testid="recently-viewed">
          <SectionHead title="Recently Viewed" />
          <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">{recent.data.items.filter((x) => x.id !== p.id).slice(0, 4).map((x, i) => <ProductCard key={x.id} p={x} index={i} />)}</div>
        </section>
      )}
    </div>
  );
}
