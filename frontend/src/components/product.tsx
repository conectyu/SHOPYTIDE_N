import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Eye, Heart, ShoppingBag, Star } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { inr } from "@/lib/format";
import { useShop } from "@/lib/store";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Price({ price, mrp, pct, size = "sm" }: { price: number; mrp: number; pct: number; size?: "sm" | "lg" }) {
  return (
    <div className={cn("flex items-baseline gap-2 font-mono", size === "lg" ? "text-2xl" : "text-sm")} data-testid="product-price">
      <span className="font-semibold text-white">{inr(price)}</span>
      {mrp > price && <span className={cn("text-[#6B7280] line-through", size === "lg" ? "text-base" : "text-xs")}>{inr(mrp)}</span>}
      {pct > 0 && <span className={cn("text-gold font-sans font-bold", size === "lg" ? "text-sm" : "text-[11px]")}>{pct}% OFF</span>}
    </div>
  );
}

export function Stars({ value, count }: { value: number; count: number }) {
  if (!count) return null; // only real reviews are ever shown
  return (
    <div className="flex items-center gap-1 text-xs text-[#A3A3A3]" data-testid="product-rating">
      <Star className="size-3 fill-gold text-gold" /> {value.toFixed(1)} <span>({count})</span>
    </div>
  );
}

export function WishButton({ id, className }: { id: string; className?: string }) {
  const { wishlist, toggleWish } = useShop();
  const on = wishlist.includes(id);
  return (
    <button
      type="button"
      aria-label={on ? "Remove from wishlist" : "Add to wishlist"}
      data-testid={`wishlist-toggle-${id}`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleWish(id); }}
      className={cn("grid size-9 place-items-center bg-black/60 backdrop-blur text-white transition-colors hover:text-gold", className)}
    >
      <Heart key={String(on)} className={cn("size-4", on && "fill-gold text-gold animate-heart")} />
    </button>
  );
}

export function ProductCard({ p, index = 0 }: { p: Product; index?: number }) {
  const { addToBag, setQuickView } = useShop();
  const [hover, setHover] = useState(false);
  const badge = p.discount_pct >= 40 ? "Sale" : p.new_arrival ? "New" : p.best_seller ? "Best Seller" : "";
  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.4, delay: Math.min(index, 8) * 0.04 }}
      className="group relative flex flex-col overflow-hidden border border-line bg-panel transition-[border-color] duration-300 hover:border-gold/60"
      data-testid={`product-card-${p.slug}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <Link to={`/product/${p.slug}`} className="relative block aspect-[3/4] overflow-hidden bg-[#1E1E1E]" data-testid={`product-card-link-${p.slug}`}>
        <img src={p.images[0]} alt={p.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-[transform,opacity] duration-700 group-hover:scale-105" />
        {p.images[1] && (
          <img src={p.images[1]} alt="" aria-hidden loading="lazy" className={cn("absolute inset-0 h-full w-full object-cover transition-opacity duration-500", hover ? "opacity-100" : "opacity-0")} />
        )}
        {badge && <span className="absolute left-2.5 top-2.5 bg-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#111]">{badge}</span>}
        {p.stock <= 0 && <span className="absolute inset-x-0 bottom-0 bg-black/80 py-2 text-center text-xs uppercase tracking-widest">Out of stock</span>}
      </Link>
      <WishButton id={p.id} className="absolute right-2.5 top-2.5" />
      <div className="absolute inset-x-2 top-[calc(75%*1.333-3.5rem)] hidden" />
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-4">
        <p className="text-[10px] uppercase tracking-[0.18em] text-[#8a8a8a]">{p.subcategory}</p>
        <Link to={`/product/${p.slug}`} className="line-clamp-2 text-sm font-medium leading-snug text-white hover:text-gold" data-testid="product-card-name">{p.name}</Link>
        <Price price={p.price} mrp={p.mrp} pct={p.discount_pct} />
        <Stars value={p.rating_avg} count={p.rating_count} />
        {p.colors.length > 1 && (
          <div className="flex gap-1.5 pt-0.5" aria-label="Available colours">
            {p.colors.map((c) => <span key={c.name} title={c.name} className="size-3 rounded-full border border-white/20" style={{ background: c.hex }} />)}
          </div>
        )}
        <div className="mt-auto flex gap-2 pt-2">
          <button
            type="button"
            data-testid={`quick-add-${p.slug}`}
            onClick={() => addToBag(p)}
            className="flex flex-1 items-center justify-center gap-1.5 bg-gold py-2 text-[11px] font-semibold uppercase tracking-wider text-[#111] transition-[background-color,transform] duration-200 hover:bg-gold-soft active:scale-95"
          >
            <ShoppingBag className="size-3.5" /> {p.sizes.length ? "Choose size" : "Add"}
          </button>
          <button type="button" aria-label="Quick view" data-testid={`quick-view-${p.slug}`} onClick={() => setQuickView(p)}
            className="grid w-9 place-items-center border border-[#444] text-white transition-colors hover:border-gold hover:text-gold">
            <Eye className="size-4" />
          </button>
        </div>
      </div>
    </motion.article>
  );
}

export function ProductGrid({ items, loading, testid = "product-grid" }: { items: Product[]; loading?: boolean; testid?: string }) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:gap-6 md:grid-cols-3 lg:grid-cols-4" data-testid={`${testid}-loading`}>
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-[3/5] animate-pulse bg-panel" />)}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-6 md:grid-cols-3 lg:grid-cols-4" data-testid={testid}>
      {items.map((p, i) => <ProductCard key={p.id} p={p} index={i} />)}
    </div>
  );
}

export function SizeColorPicker({ p, size, setSize, color, setColor }: { p: Product; size: string; setSize: (s: string) => void; color: string; setColor: (c: string) => void }) {
  return (
    <div className="space-y-5">
      {p.colors.length > 0 && (
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.15em] text-[#A3A3A3]">Colour: <span className="text-white">{color}</span></p>
          <div className="flex flex-wrap gap-2">
            {p.colors.map((c) => (
              <button key={c.name} type="button" title={c.name} data-testid={`color-option-${c.name.toLowerCase().replace(/\s+/g, "-")}`} onClick={() => setColor(c.name)}
                className={cn("size-8 rounded-full border-2 transition-[border-color,transform] hover:scale-110", color === c.name ? "border-gold" : "border-transparent ring-1 ring-white/20")}
                style={{ background: c.hex }} />
            ))}
          </div>
        </div>
      )}
      {p.sizes.length > 0 && (
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.15em] text-[#A3A3A3]">Size {size && <span className="text-white">: {size}</span>}</p>
          <div className="flex flex-wrap gap-2">
            {p.sizes.map((s) => (
              <button key={s} type="button" data-testid={`size-option-${s.replace(/\s+/g, "-").toLowerCase()}`} onClick={() => setSize(s)}
                className={cn("min-w-11 border px-3 py-2 text-xs font-medium transition-colors", size === s ? "border-gold bg-gold text-[#111]" : "border-[#444] text-white hover:border-gold")}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function QuickView() {
  const { quickView: p, setQuickView, addToBag } = useShop();
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  useEffect(() => { setSize(""); setColor(p?.colors[0]?.name ?? ""); }, [p]);
  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && setQuickView(null)}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden border-line bg-panel p-0 sm:max-w-3xl" data-testid="quick-view-dialog">
        {p && (
          <div className="grid md:grid-cols-2">
            <img src={p.images[0]} alt={p.name} className="aspect-[3/4] w-full object-cover" />
            <div className="flex flex-col gap-4 p-6">
              <p className="text-[10px] uppercase tracking-[0.2em] text-gold">{p.subcategory}</p>
              <DialogTitle className="font-serif text-2xl text-white">{p.name}</DialogTitle>
              <Price price={p.price} mrp={p.mrp} pct={p.discount_pct} size="lg" />
              <p className="line-clamp-3 text-sm text-[#A3A3A3]">{p.description}</p>
              <SizeColorPicker p={p} size={size} setSize={setSize} color={color} setColor={setColor} />
              <div className="mt-auto flex gap-2">
                <button type="button" data-testid="quick-view-add-to-bag" disabled={p.stock <= 0}
                  onClick={() => { if (addToBag(p, { size, color })) setQuickView(null); }}
                  className="flex-1 bg-gold py-3 text-xs font-semibold uppercase tracking-wider text-[#111] transition-colors hover:bg-gold-soft disabled:opacity-50">
                  {p.stock <= 0 ? "Out of stock" : "Add to bag"}
                </button>
                <Link to={`/product/${p.slug}`} onClick={() => setQuickView(null)} data-testid="quick-view-details-link"
                  className="border border-[#444] px-4 py-3 text-xs uppercase tracking-wider text-white hover:border-gold hover:text-gold">Details</Link>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SectionHead({ eyebrow, title, link, linkLabel = "View all" }: { eyebrow?: string; title: string; link?: string; linkLabel?: string }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 sm:mb-10">
      <div>
        {eyebrow && <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.25em] text-gold">{eyebrow}</p>}
        <h2 className="font-serif text-3xl font-medium tracking-tight text-white sm:text-4xl">{title}</h2>
      </div>
      {link && <Link to={link} className="shrink-0 border-b border-gold pb-0.5 text-xs uppercase tracking-widest text-gold hover:text-gold-soft" data-testid={`section-link-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{linkLabel}</Link>}
    </div>
  );
}
