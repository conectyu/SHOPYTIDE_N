import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Heart, Minus, Plus, ShoppingBag, Tag, X } from "lucide-react";
import { ProductCard, ProductGrid, SectionHead } from "@/components/product";
import { apiGet, apiPost } from "@/lib/api";
import { inr, useSeo } from "@/lib/format";
import { useShop, type BagItem } from "@/lib/store";
import type { ProductList, Quote } from "@/lib/types";

export const toItems = (bag: BagItem[]) => bag.map(({ product_id, quantity, size, color }) => ({ product_id, quantity, size, color }));

export function useQuote(bag: BagItem[], extra: { coupon_code?: string; pincode?: string; payment_method?: string; shipping_method?: string } = {}) {
  const body = { items: toItems(bag), ...extra };
  return useQuery({ queryKey: ["quote", body], queryFn: () => apiPost<Quote>("/cart/quote", body), enabled: bag.length > 0, placeholderData: keepPreviousData });
}

export function Summary({ q, children }: { q?: Quote; children?: React.ReactNode }) {
  const row = (l: string, v: string, id: string, cls = "") => <div className={`flex justify-between text-sm ${cls}`}><span className="text-[#A3A3A3]">{l}</span><span className="font-mono" data-testid={`summary-${id}`}>{v}</span></div>;
  return (
    <div className="space-y-3 border border-line bg-panel p-6" data-testid="order-summary">
      <h2 className="font-serif text-xl text-white">Order Summary</h2>
      {q ? (
        <>
          {row("Subtotal", inr(q.subtotal), "subtotal")}
          {q.discount > 0 && row(`Coupon (${q.coupon_code})`, `− ${inr(q.discount)}`, "discount", "text-emerald-400")}
          {row("Shipping", q.shipping ? inr(q.shipping) : "Free", "shipping")}
          {q.cod_fee > 0 && row("COD fee", inr(q.cod_fee), "cod-fee")}
          <div className="flex justify-between border-t border-line pt-3 text-base font-semibold text-white"><span>Total payable</span><span className="font-mono text-gold" data-testid="summary-total">{inr(q.total)}</span></div>
          <p className="text-[11px] text-[#777]" data-testid="summary-gst">Includes GST of {inr(q.tax_included)}</p>
          {q.errors.map((e) => <p key={e} className="text-xs text-red-400" data-testid="summary-error">{e}</p>)}
        </>
      ) : <div className="h-32 animate-pulse bg-[#1f1f1f]" />}
      {children}
    </div>
  );
}

export default function Cart() {
  useSeo("Your Bag", "Review your ShopyTide bag.");
  const { bag, updateLine, removeLine, toggleWish } = useShop();
  const [code, setCode] = useState(localStorage.getItem("st_coupon") ?? "");
  const [applied, setApplied] = useState(code);
  const { data: q } = useQuote(bag, { coupon_code: applied });
  const recs = useQuery({ queryKey: ["products", "cart-recs"], queryFn: () => apiGet<ProductList>("/products?flag=best&limit=4&sort=popularity") });
  const apply = (c: string) => { setApplied(c.toUpperCase()); localStorage.setItem("st_coupon", c.toUpperCase()); };
  if (!bag.length) {
    return (
      <div className="mx-auto max-w-[1440px] px-5 py-20 lg:px-12" data-testid="cart-empty">
        <div className="text-center"><ShoppingBag className="mx-auto size-12 text-gold" /><h1 className="mt-4 font-serif text-4xl">Your bag is empty</h1><p className="mt-2 text-[#A3A3A3]">Discover something you'll love.</p>
          <Link to="/shop" className="mt-6 inline-block bg-gold px-8 py-3 text-xs font-semibold uppercase tracking-wider text-[#111]" data-testid="cart-continue-shopping">Continue shopping</Link></div>
        <div className="mt-20"><SectionHead title="You May Like" /><ProductGrid items={recs.data?.items ?? []} loading={recs.isLoading} /></div>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-[1440px] px-5 py-10 lg:px-12" data-testid="cart-page">
      <h1 className="mb-8 font-serif text-4xl">Your Bag <span className="text-lg text-[#777]">({bag.length})</span></h1>
      <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
        <ul className="divide-y divide-line border-y border-line">
          {bag.map((x, i) => {
            const line = q?.lines.find((l) => l.product_id === x.product_id && l.size === x.size && l.color === x.color);
            return (
              <li key={`${x.product_id}-${x.size}-${x.color}`} className="flex gap-4 py-5" data-testid={`cart-item-${i}`}>
                <Link to={`/product/${x.slug}`}><img src={x.image} alt={x.name} className="h-32 w-24 object-cover sm:h-40 sm:w-32" /></Link>
                <div className="flex flex-1 flex-col gap-1">
                  <Link to={`/product/${x.slug}`} className="text-white hover:text-gold">{x.name}</Link>
                  <p className="text-xs text-[#A3A3A3]">{[x.size && `Size ${x.size}`, x.color].filter(Boolean).join(" · ")}</p>
                  <p className="font-mono text-sm">{inr(line?.unit_price ?? x.price)}</p>
                  <div className="mt-auto flex flex-wrap items-center gap-4">
                    <div className="flex items-center border border-[#444]">
                      <button type="button" aria-label="Decrease" onClick={() => x.quantity > 1 && updateLine(i, { quantity: x.quantity - 1 })} className="p-2" data-testid={`cart-item-dec-${i}`}><Minus className="size-3" /></button>
                      <span className="w-8 text-center font-mono text-sm" data-testid={`cart-item-qty-${i}`}>{x.quantity}</span>
                      <button type="button" aria-label="Increase" onClick={() => updateLine(i, { quantity: Math.min(10, x.quantity + 1) })} className="p-2" data-testid={`cart-item-inc-${i}`}><Plus className="size-3" /></button>
                    </div>
                    <button type="button" onClick={() => { toggleWish(x.product_id); removeLine(i); }} className="flex items-center gap-1 text-xs text-[#A3A3A3] hover:text-gold" data-testid={`cart-item-save-${i}`}><Heart className="size-3" /> Move to wishlist</button>
                    <button type="button" onClick={() => removeLine(i)} className="flex items-center gap-1 text-xs text-[#A3A3A3] hover:text-red-400" data-testid={`cart-item-remove-${i}`}><X className="size-3" /> Remove</button>
                  </div>
                </div>
                <p className="font-mono text-white">{inr(line?.line_total ?? x.price * x.quantity)}</p>
              </li>
            );
          })}
        </ul>
        <div className="space-y-4 lg:sticky lg:top-28 lg:self-start">
          <div className="border border-line p-5" data-testid="coupon-box">
            <p className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-[#A3A3A3]"><Tag className="size-4 text-gold" /> Coupon code</p>
            <form className="flex" onSubmit={(e) => { e.preventDefault(); apply(code); }}>
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. TIDE10" className="flex-1 border border-[#333] bg-transparent px-3 py-2 font-mono text-sm uppercase outline-none focus:border-gold" data-testid="coupon-input" />
              <button className="border border-gold px-4 text-xs uppercase text-gold hover:bg-gold hover:text-[#111]" data-testid="coupon-apply-button">Apply</button>
            </form>
            {applied && q?.coupon_message && <p className={`mt-2 text-xs ${q.coupon_code ? "text-emerald-400" : "text-red-400"}`} data-testid="coupon-message">{q.coupon_message}</p>}
            {q?.coupon_code && <button type="button" className="mt-1 text-xs text-[#A3A3A3] underline" onClick={() => { setCode(""); apply(""); }} data-testid="coupon-remove">Remove coupon</button>}
          </div>
          <Summary q={q}>
            <Link to="/checkout" className={`block bg-gold py-4 text-center text-xs font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft ${q?.errors.length ? "pointer-events-none opacity-50" : ""}`} data-testid="proceed-to-checkout">Proceed to checkout</Link>
            <Link to="/shop" className="block text-center text-xs uppercase tracking-wider text-[#A3A3A3] hover:text-gold" data-testid="cart-continue">Continue shopping</Link>
          </Summary>
        </div>
      </div>
      <div className="mt-20"><SectionHead title="Recommended For You" /><ProductGrid items={recs.data?.items ?? []} loading={recs.isLoading} /></div>
    </div>
  );
}

export function Wishlist() {
  useSeo("My Wishlist", "Your saved ShopyTide favourites.");
  const { wishlist } = useShop();
  const { data, isLoading } = useQuery({ queryKey: ["products", "wishlist", wishlist.join(",")], queryFn: () => apiGet<ProductList>(`/products?ids=${wishlist.join(",")}&limit=50`), enabled: wishlist.length > 0 });
  return (
    <div className="mx-auto max-w-[1440px] px-5 py-10 lg:px-12" data-testid="wishlist-page">
      <h1 className="mb-8 font-serif text-4xl">My Wishlist <span className="text-lg text-[#777]">({wishlist.length})</span></h1>
      {wishlist.length === 0 ? (
        <div className="py-16 text-center" data-testid="wishlist-empty"><Heart className="mx-auto size-10 text-gold" /><p className="mt-4 font-serif text-2xl">Nothing saved yet</p><Link to="/shop" className="mt-4 inline-block text-gold underline">Browse products</Link></div>
      ) : isLoading ? <ProductGrid items={[]} loading /> : (
        <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">{(data?.items ?? []).map((p, i) => <ProductCard key={p.id} p={p} index={i} />)}</div>
      )}
    </div>
  );
}
