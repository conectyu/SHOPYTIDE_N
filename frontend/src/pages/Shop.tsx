import { useMemo, useState } from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCategories } from "@/components/layout/Shell";
import { ProductGrid } from "@/components/product";
import { apiGet } from "@/lib/api";
import { inr, useSeo } from "@/lib/format";
import type { Facets, ProductList } from "@/lib/types";
import { cn } from "@/lib/utils";

const SORTS: Record<string, string> = { recommended: "Recommended", popularity: "Popularity", newest: "Newest First", price_asc: "Price: Low to High", price_desc: "Price: High to Low", discount: "Discount" };
const PRESETS: Record<string, { title: string; qs: Record<string, string>; blurb: string }> = {
  "/shop": { title: "Shop All", qs: {}, blurb: "The complete ShopyTide catalogue." },
  "/new-arrivals": { title: "New Arrivals", qs: { flag: "new", sort: "newest" }, blurb: "Fresh drops, added every week." },
  "/trending": { title: "Trending Now", qs: { flag: "trending" }, blurb: "What everyone is adding to their bags." },
  "/best-sellers": { title: "Best Sellers", qs: { flag: "best", sort: "popularity" }, blurb: "Our most-loved pieces." },
  "/sale": { title: "Sale", qs: { flag: "sale", sort: "discount" }, blurb: "30% off and more on selected styles." },
  "/men": { title: "Men", qs: { category: "men" }, blurb: "Shirts, tees, denim, jackets and ethnic wear." },
  "/women": { title: "Women", qs: { category: "women" }, blurb: "Dresses, kurtis, co-ords and everyday staples." },
  "/accessories": { title: "Accessories", qs: { group: "accessories" }, blurb: "Sunglasses, watches, bags, belts and caps." },
  "/jewellery": { title: "Jewellery", qs: { category: "jewellery" }, blurb: "Gold-tone everyday and statement pieces." },
  "/footwear": { title: "Footwear", qs: { category: "footwear" }, blurb: "Sneakers, formals, heels and sandals." },
  "/essentials": { title: "Essentials", qs: { group: "essentials" }, blurb: "Home, travel, grooming and fitness must-haves." },
  "/gadgets": { title: "Gadgets & Lifestyle", qs: { group: "gadgets" }, blurb: "Audio, charging and smart desk gadgets." },
  "/search": { title: "Search", qs: {}, blurb: "" },
};
const DISCOUNTS = [10, 30, 40, 50];

function Filters({ facets, sp, set }: { facets?: Facets; sp: URLSearchParams; set: (k: string, v: string) => void }) {
  const list = (k: string) => (sp.get(k) ?? "").split(",").filter(Boolean);
  const toggle = (k: string, v: string) => { const cur = list(k); set(k, (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]).join(",")); };
  const [min, setMin] = useState(sp.get("min_price") ?? "");
  const [max, setMax] = useState(sp.get("max_price") ?? "");
  const block = (title: string, children: React.ReactNode) => (
    <div className="border-b border-line py-5"><h4 className="mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-white">{title}</h4>{children}</div>
  );
  if (!facets) return <div className="h-96 animate-pulse bg-panel" />;
  return (
    <div data-testid="filters-panel">
      {facets.subcategories.length > 1 && block("Category", (
        <div className="flex flex-col gap-2">{facets.subcategories.map((s) => (
          <label key={s} className="flex cursor-pointer items-center gap-2 text-sm text-[#ccc] hover:text-white">
            <input type="checkbox" checked={list("sub").includes(s)} onChange={() => toggle("sub", s)} className="accent-[#D4AF37]" data-testid={`filter-sub-${s.toLowerCase().replace(/[^a-z]+/g, "-")}`} /> {s}
          </label>))}</div>
      ))}
      {block("Price", (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); set("min_price", min); set("max_price", max); }}>
          <input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} placeholder="₹ Min" className="w-full border border-[#333] bg-transparent px-2 py-1.5 text-sm" data-testid="filter-price-min" />
          <input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} placeholder={`₹ ${Math.ceil(facets.price_max)}`} className="w-full border border-[#333] bg-transparent px-2 py-1.5 text-sm" data-testid="filter-price-max" />
          <button className="border border-gold px-2 py-1.5 text-xs text-gold" data-testid="filter-price-apply">Go</button>
        </form>
      ))}
      {facets.sizes.length > 0 && block("Size", (
        <div className="flex flex-wrap gap-1.5">{facets.sizes.map((s) => (
          <button key={s} type="button" onClick={() => toggle("size", s)} data-testid={`filter-size-${s.replace(/\s+/g, "-").toLowerCase()}`}
            className={cn("border px-2.5 py-1 text-xs transition-colors", list("size").includes(s) ? "border-gold bg-gold text-[#111]" : "border-[#444] text-[#ccc] hover:border-gold")}>{s}</button>))}</div>
      ))}
      {facets.colors.length > 0 && block("Colour", (
        <div className="flex flex-wrap gap-2">{facets.colors.map((c) => (
          <button key={c.name} type="button" title={c.name} onClick={() => toggle("color", c.name)} data-testid={`filter-color-${c.name.toLowerCase().replace(/\s+/g, "-")}`}
            className={cn("size-7 rounded-full border-2 transition-transform hover:scale-110", list("color").includes(c.name) ? "border-gold" : "border-transparent ring-1 ring-white/20")} style={{ background: c.hex }} />))}</div>
      ))}
      {facets.brands.length > 1 && block("Brand", (
        <div className="flex flex-col gap-2">{facets.brands.map((b) => (
          <label key={b} className="flex items-center gap-2 text-sm text-[#ccc]"><input type="checkbox" checked={list("brand").includes(b)} onChange={() => toggle("brand", b)} className="accent-[#D4AF37]" data-testid={`filter-brand-${b.toLowerCase().replace(/[^a-z]+/g, "-")}`} /> {b}</label>))}</div>
      ))}
      {block("Discount", (
        <div className="flex flex-col gap-2">{DISCOUNTS.map((d) => (
          <label key={d} className="flex items-center gap-2 text-sm text-[#ccc]"><input type="radio" name="disc" checked={sp.get("min_discount") === String(d)} onChange={() => set("min_discount", String(d))} className="accent-[#D4AF37]" data-testid={`filter-discount-${d}`} /> {d}% and above</label>))}</div>
      ))}
      {block("Availability", (
        <label className="flex items-center gap-2 text-sm text-[#ccc]"><input type="checkbox" checked={sp.get("in_stock") === "true"} onChange={(e) => set("in_stock", e.target.checked ? "true" : "")} className="accent-[#D4AF37]" data-testid="filter-in-stock" /> In stock only</label>
      ))}
    </div>
  );
}

export default function Shop() {
  const { pathname } = useLocation();
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState(false);
  const { data: cats = [] } = useCategories();
  const cat = slug ? cats.find((c) => c.slug === slug) : undefined;
  const preset = slug ? { title: cat?.name ?? "Category", qs: { category: slug }, blurb: cat?.description ?? "" } : PRESETS[pathname] ?? PRESETS["/shop"];
  const q = sp.get("q") ?? "";
  const title = pathname === "/search" ? (q ? `Results for “${q}”` : "Search") : preset.title;
  useSeo(pathname === "/search" ? `Search: ${q}` : `${preset.title} – Shop Online`, preset.blurb || `Shop ${preset.title} at ShopyTide.`);

  const params = useMemo(() => {
    const p = new URLSearchParams({ sort: "recommended", ...preset.qs });
    sp.forEach((v, k) => { if (v) p.set(k, v); });
    p.set("limit", "24");
    return p.toString();
  }, [sp, preset.qs]);
  const { data, isLoading, isFetching, isError } = useQuery({ queryKey: ["products", params], queryFn: () => apiGet<ProductList>(`/products?${params}`), placeholderData: keepPreviousData });
  const set = (k: string, v: string) => setSp((prev) => { const n = new URLSearchParams(prev); if (v) n.set(k, v); else n.delete(k); n.delete("page"); return n; }, { replace: true });
  const page = Number(sp.get("page") ?? 1);
  const activeKeys = ["sub", "size", "color", "brand", "min_price", "max_price", "min_discount", "in_stock"].filter((k) => sp.get(k));
  const sort = sp.get("sort") ?? preset.qs.sort ?? "recommended";

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-10 lg:px-12" data-testid="shop-page">
      <nav className="mb-4 text-xs text-[#777]" aria-label="Breadcrumb">Home / <span className="text-[#ccc]">{title}</span></nav>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <h1 className="font-serif text-4xl text-white sm:text-5xl" data-testid="shop-title">{title}</h1>
          {preset.blurb && <p className="mt-2 text-sm text-[#A3A3A3]">{preset.blurb}</p>}
          <p className="mt-2 font-mono text-xs text-[#777]" data-testid="shop-result-count">{data ? `${data.total} products` : " "}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 border border-[#444] px-4 py-2 text-xs uppercase tracking-wider lg:hidden" data-testid="mobile-filters-button"><SlidersHorizontal className="size-4" /> Filters</button>
          <Select value={sort} onValueChange={(v: string) => set("sort", v)}>
            <SelectTrigger className="w-48 rounded-none border-[#444]" data-testid="sort-select"><SelectValue>{(v) => SORTS[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>{Object.entries(SORTS).map(([k, l]) => <SelectItem key={k} value={k} data-testid={`sort-option-${k}`}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {activeKeys.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-2" data-testid="active-filters">
          {activeKeys.map((k) => <button key={k} type="button" onClick={() => set(k, "")} className="flex items-center gap-1 border border-gold/50 px-2.5 py-1 text-xs text-gold">{k.replace("_", " ")}: {k.includes("price") ? inr(Number(sp.get(k))) : sp.get(k)} <X className="size-3" /></button>)}
          <button type="button" onClick={() => setSp(q ? { q } : {}, { replace: true })} className="text-xs text-[#A3A3A3] underline" data-testid="clear-filters">Clear all</button>
        </div>
      )}
      <div className="grid gap-10 lg:grid-cols-[240px_1fr]">
        <aside className="sticky top-28 hidden max-h-[calc(100vh-8rem)] self-start overflow-y-auto pr-2 lg:block">
          <Filters key={params} facets={data?.facets} sp={sp} set={set} />
        </aside>
        <div className={cn("transition-opacity", isFetching && !isLoading && "opacity-60")}>
          {isError ? <p className="py-20 text-center text-[#A3A3A3]">We couldn't load products right now. Please refresh.</p>
            : data && data.items.length === 0 ? (
              <div className="py-24 text-center" data-testid="shop-empty"><p className="font-serif text-2xl text-white">No products match your filters</p><p className="mt-2 text-sm text-[#A3A3A3]">Try removing a filter or searching for something else.</p></div>
            ) : <ProductGrid items={data?.items ?? []} loading={isLoading} />}
          {data && data.pages > 1 && (
            <div className="mt-12 flex justify-center gap-2" data-testid="pagination">
              {Array.from({ length: data.pages }).map((_, i) => (
                <button key={i} type="button" onClick={() => { setSp((prev) => { const n = new URLSearchParams(prev); n.set("page", String(i + 1)); return n; }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                  className={cn("size-10 border font-mono text-sm", page === i + 1 ? "border-gold bg-gold text-[#111]" : "border-[#444] hover:border-gold")} data-testid={`page-${i + 1}`}>{i + 1}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[88vw] max-w-sm overflow-y-auto border-line bg-[#0D0D0D] p-5" data-testid="mobile-filters-sheet">
          <SheetTitle className="font-serif text-2xl text-white">Filters</SheetTitle>
          <Filters facets={data?.facets} sp={sp} set={set} />
          <button type="button" onClick={() => setOpen(false)} className="mt-6 w-full bg-gold py-3 text-xs font-semibold uppercase text-[#111]" data-testid="mobile-filters-apply">Show {data?.total ?? ""} results</button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
