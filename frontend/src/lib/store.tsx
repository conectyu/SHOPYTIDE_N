import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { apiGet, apiPut } from "@/lib/api";
import type { CartItem, Me, Product } from "@/lib/types";

/** Cart line kept in the browser: the server re-prices everything in /cart/quote and /orders. */
export interface BagItem extends CartItem { name: string; image: string; price: number; slug: string }

interface Shop {
  bag: BagItem[];
  wishlist: string[];
  bagCount: number;
  addToBag: (p: Product, opts?: { size?: string; color?: string; quantity?: number; silent?: boolean }) => boolean;
  updateLine: (idx: number, patch: Partial<BagItem>) => void;
  removeLine: (idx: number) => void;
  clearBag: () => void;
  toggleWish: (id: string) => void;
  cartOpen: boolean;
  setCartOpen: (v: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  quickView: Product | null;
  setQuickView: (p: Product | null) => void;
  me: Me | null;
  setMe: (m: Me | null) => void;
}

const Ctx = createContext<Shop | null>(null);
const read = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) || "") as T;
  } catch {
    return d;
  }
};

export function ShopProvider({ children }: { children: ReactNode }) {
  const [bag, setBag] = useState<BagItem[]>(() => read("st_bag", []));
  const [wishlist, setWishlist] = useState<string[]>(() => read("st_wish", []));
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickView, setQuickView] = useState<Product | null>(null);
  const [me, setMeState] = useState<Me | null>(null);
  const meRef = useRef<Me | null>(null);

  useEffect(() => {
    localStorage.setItem("st_bag", JSON.stringify(bag));
    if (meRef.current) apiPut("/me/cart", { items: bag.map(({ product_id, quantity, size, color }) => ({ product_id, quantity, size, color })) }).catch(() => {});
  }, [bag]);
  useEffect(() => {
    localStorage.setItem("st_wish", JSON.stringify(wishlist));
    if (meRef.current) apiPut("/me/wishlist", { product_ids: wishlist }).catch(() => {});
  }, [wishlist]);

  // On sign-in: merge the saved server cart/wishlist into the local ones.
  const setMe = useCallback((m: Me | null) => {
    const firstLogin = m && !meRef.current;
    meRef.current = m;
    setMeState(m);
    if (!firstLogin || !m) return;
    setWishlist((w) => Array.from(new Set([...w, ...m.wishlist])));
    const missing = m.cart.filter((c) => !bag.some((b) => b.product_id === c.product_id && b.size === c.size && b.color === c.color));
    if (missing.length) {
      apiGet<{ items: Product[] }>(`/products?ids=${missing.map((c) => c.product_id).join(",")}&limit=50`).then(({ items }) => {
        const add: BagItem[] = missing.flatMap((c) => {
          const p = items.find((i) => i.id === c.product_id);
          return p ? [{ ...c, name: p.name, image: p.images[0], price: p.price, slug: p.slug }] : [];
        });
        setBag((b) => [...b, ...add]);
      }).catch(() => {});
    } else {
      setBag((b) => [...b]); // push local bag to the server
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addToBag: Shop["addToBag"] = useCallback((p, opts = {}) => {
    const size = opts.size ?? (p.sizes.length ? "" : "");
    const color = opts.color ?? p.colors[0]?.name ?? "";
    if (p.sizes.length && !size) {
      setQuickView(p);
      toast("Pick a size first");
      return false;
    }
    if (p.stock <= 0) {
      toast.error("This item is out of stock");
      return false;
    }
    const qty = opts.quantity ?? 1;
    setBag((b) => {
      const i = b.findIndex((x) => x.product_id === p.id && x.size === size && x.color === color);
      if (i >= 0) return b.map((x, j) => (j === i ? { ...x, quantity: Math.min(10, x.quantity + qty) } : x));
      return [...b, { product_id: p.id, quantity: qty, size, color, name: p.name, image: p.images[0], price: p.price, slug: p.slug }];
    });
    if (!opts.silent) {
      toast.success("Added to bag", { description: `${p.name}${size ? ` · ${size}` : ""}` });
      setCartOpen(true);
    }
    return true;
  }, []);

  const value = useMemo<Shop>(() => ({
    bag, wishlist, bagCount: bag.reduce((s, x) => s + x.quantity, 0), addToBag,
    updateLine: (idx, patch) => setBag((b) => b.map((x, i) => (i === idx ? { ...x, ...patch } : x))),
    removeLine: (idx) => setBag((b) => b.filter((_, i) => i !== idx)),
    clearBag: () => setBag([]),
    toggleWish: (id) => setWishlist((w) => {
      const has = w.includes(id);
      toast(has ? "Removed from wishlist" : "Saved to wishlist");
      return has ? w.filter((x) => x !== id) : [...w, id];
    }),
    cartOpen, setCartOpen, searchOpen, setSearchOpen, quickView, setQuickView, me, setMe,
  }), [bag, wishlist, addToBag, cartOpen, searchOpen, quickView, me, setMe]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useShop() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useShop outside ShopProvider");
  return c;
}

// eslint-disable-next-line react-refresh/only-export-components
export function pushRecent(id: string) {
  const r = read<string[]>("st_recent", []).filter((x) => x !== id);
  localStorage.setItem("st_recent", JSON.stringify([id, ...r].slice(0, 12)));
}
// eslint-disable-next-line react-refresh/only-export-components
export const getRecent = () => read<string[]>("st_recent", []);
