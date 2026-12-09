import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Show, useClerk } from "@clerk/react";
import { toast } from "sonner";
import { OrderView } from "@/pages/Orders";
import { Wishlist } from "@/pages/Cart";
import { apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import { fmtDate, inr, PHONE_RE, PIN_RE, STATES, useSeo } from "@/lib/format";
import { useShop } from "@/lib/store";
import type { Address, Me, Order, Review } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAuthEnabled } from "@/components/auth/ClerkAuthProvider";

export function RequireSignIn({ children }: { children: React.ReactNode }) {
  const authEnabled = useAuthEnabled();
  if (!authEnabled) return <Navigate to="/sign-in" replace />;
  return (<><Show when="signed-in">{children}</Show><Show when="signed-out"><Navigate to="/sign-in" replace /></Show></>);
}

const LINKS = [["Overview", "/account"], ["My Profile", "/account/profile"], ["My Orders", "/account/orders"], ["My Addresses", "/account/addresses"], ["My Wishlist", "/account/wishlist"], ["My Reviews", "/account/reviews"], ["Saved Cart", "/cart"]];

export default function AccountLayout() {
  useSeo("My Account", "Manage your ShopyTide account.");
  const authEnabled = useAuthEnabled();
  if (!authEnabled) return <Navigate to="/sign-in" replace />;
  return <AccountLayoutContent />;
}

function AccountLayoutContent() {
  const { me } = useShop();
  const { signOut, openUserProfile } = useClerk();
  return (
    <RequireSignIn>
      <div className="mx-auto grid max-w-[1300px] gap-10 px-5 py-12 lg:grid-cols-[240px_1fr] lg:px-12" data-testid="account-page">
        <aside>
          <p className="text-[11px] uppercase tracking-[0.25em] text-gold">My account</p>
          <p className="mt-1 font-serif text-2xl" data-testid="account-name">{me?.name ?? "…"}</p>
          <p className="text-xs text-[#777]">{me?.email}</p>
          <nav className="mt-6 flex gap-1 overflow-x-auto scrollbar-none lg:flex-col">
            {LINKS.map(([l, to]) => <NavLink key={to} to={to} end className={({ isActive }) => cn("shrink-0 px-3 py-2 text-sm transition-colors", isActive ? "bg-panel text-gold" : "text-[#ccc] hover:text-white")} data-testid={`account-nav-${l.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{l}</NavLink>)}
            <button type="button" onClick={() => openUserProfile()} className="shrink-0 px-3 py-2 text-left text-sm text-[#ccc] hover:text-white" data-testid="account-change-password">Change Password</button>
            <button type="button" onClick={() => signOut({ redirectUrl: "/" })} className="shrink-0 px-3 py-2 text-left text-sm text-red-400" data-testid="account-logout">Logout</button>
            {me?.role === "admin" && <Link to="/admin" className="shrink-0 px-3 py-2 text-sm text-gold" data-testid="account-admin-link">Admin dashboard →</Link>}
          </nav>
        </aside>
        <section>{me ? <Outlet /> : <div className="h-64 animate-pulse bg-panel" />}</section>
      </div>
    </RequireSignIn>
  );
}

const useOrders = () => { const { me } = useShop(); return useQuery({ queryKey: ["me", "orders"], queryFn: () => apiGet<Order[]>("/me/orders"), enabled: !!me }); };

export function AccountOverview() {
  const { data: orders = [] } = useOrders();
  const { me, wishlist, bagCount } = useShop();
  return (
    <div data-testid="account-overview">
      <h1 className="font-serif text-3xl">Welcome back, {me?.name.split(" ")[0]}</h1>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["Orders", orders.length, "/account/orders"], ["Wishlist", wishlist.length, "/account/wishlist"], ["In bag", bagCount, "/cart"], ["Addresses", me?.addresses.length ?? 0, "/account/addresses"]].map(([l, v, to]) => (
          <Link key={l as string} to={to as string} className="border border-line bg-panel p-5 hover:border-gold/60"><p className="font-mono text-3xl text-gold">{v}</p><p className="mt-1 text-xs uppercase tracking-wider text-[#A3A3A3]">{l}</p></Link>
        ))}
      </div>
      {orders[0] && <div className="mt-8"><h2 className="mb-3 font-serif text-xl">Latest order</h2><div className="border border-line bg-panel p-5"><OrderView o={orders[0]} /></div></div>}
    </div>
  );
}

export function AccountProfile() {
  const { me, setMe } = useShop();
  const [name, setName] = useState(me?.name ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const save = useMutation({
    mutationFn: () => apiPut("/me", { name, phone }),
    onSuccess: async () => { toast.success("Profile updated"); setMe(await apiGet<Me>("/me")); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <form className="max-w-lg space-y-4" data-testid="profile-form" onSubmit={(e) => { e.preventDefault(); if (phone && !PHONE_RE.test(phone)) return toast.error("Enter a valid mobile number"); save.mutate(); }}>
      <h1 className="font-serif text-3xl">My Profile</h1>
      <label className="block"><span className="text-xs uppercase text-[#A3A3A3]">Full name</span><input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full border border-[#333] bg-transparent px-3 py-2.5" data-testid="profile-name" /></label>
      <label className="block"><span className="text-xs uppercase text-[#A3A3A3]">Mobile</span><input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full border border-[#333] bg-transparent px-3 py-2.5" data-testid="profile-phone" /></label>
      <label className="block"><span className="text-xs uppercase text-[#A3A3A3]">Email</span><input value={me?.email ?? ""} readOnly className="mt-1 w-full border border-[#222] bg-transparent px-3 py-2.5 text-[#777]" /></label>
      <button className="bg-gold px-8 py-3 text-xs font-semibold uppercase text-[#111]" data-testid="profile-save">Save</button>
    </form>
  );
}

export function AccountOrders() {
  const { data: orders, isLoading, refetch } = useOrders();
  const [open, setOpen] = useState<string | null>(null);
  const qc = useQueryClient();
  return (
    <div data-testid="account-orders">
      <h1 className="mb-6 font-serif text-3xl">My Orders</h1>
      {isLoading ? <div className="h-40 animate-pulse bg-panel" /> : !orders?.length ? <p className="text-[#A3A3A3]" data-testid="orders-empty">No orders yet. <Link to="/shop" className="text-gold underline">Start shopping</Link></p> : (
        <ul className="space-y-3">{orders.map((o) => (
          <li key={o.order_number} className="border border-line bg-panel">
            <button type="button" onClick={() => setOpen(open === o.order_number ? null : o.order_number)} className="flex w-full flex-wrap items-center justify-between gap-3 p-5 text-left" data-testid={`account-order-${o.order_number}`}>
              <span className="font-mono text-gold">#{o.order_number}</span><span className="text-xs text-[#A3A3A3]">{fmtDate(o.created_at)} · {o.items.length} item(s)</span>
              <span className="text-xs uppercase tracking-wider">{o.status}</span><span className="font-mono">{inr(o.total)}</span>
            </button>
            {open === o.order_number && <div className="border-t border-line p-5"><OrderView o={o} onChange={() => { refetch(); qc.invalidateQueries({ queryKey: ["products"] }); }} /></div>}
          </li>
        ))}</ul>
      )}
    </div>
  );
}

const BLANK: Address = { id: "", full_name: "", phone: "", house: "", street: "", landmark: "", city: "", state: "", pincode: "", country: "India", is_default: false };

export function AccountAddresses() {
  const { me, setMe } = useShop();
  const [list, setList] = useState<Address[]>(me?.addresses ?? []);
  const [edit, setEdit] = useState<Address | null>(null);
  useEffect(() => { setList(me?.addresses ?? []); }, [me]);
  const save = useMutation({
    mutationFn: (next: Address[]) => apiPut<Address[]>("/me/addresses", next),
    onSuccess: async () => { toast.success("Addresses saved"); setEdit(null); setMe(await apiGet<Me>("/me")); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const submit = () => {
    if (!edit) return;
    if (!PIN_RE.test(edit.pincode) || !PHONE_RE.test(edit.phone) || !edit.full_name || !edit.house || !edit.street || !edit.city || !edit.state) return toast.error("Fill all fields with a valid PIN and mobile");
    const next = edit.id ? list.map((a) => (a.id === edit.id ? edit : a)) : [...list, edit];
    save.mutate(edit.is_default ? next.map((a) => ({ ...a, is_default: a === edit || a.id === edit.id })) : next);
  };
  const f = (k: keyof Address, label: string) => <input placeholder={label} value={String(edit?.[k] ?? "")} onChange={(e) => setEdit((x) => x && { ...x, [k]: e.target.value })} className="border border-[#333] bg-transparent px-3 py-2 text-sm" data-testid={`address-${k}`} />;
  return (
    <div data-testid="account-addresses">
      <div className="mb-6 flex items-center justify-between"><h1 className="font-serif text-3xl">My Addresses</h1><button type="button" onClick={() => setEdit({ ...BLANK })} className="border border-gold px-4 py-2 text-xs uppercase text-gold" data-testid="address-add">Add address</button></div>
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((a) => (
          <div key={a.id} className="border border-line bg-panel p-5 text-sm" data-testid={`address-card-${a.id}`}>
            <p className="font-medium">{a.full_name} {a.is_default && <span className="ml-2 bg-gold px-1.5 text-[10px] uppercase text-[#111]">Default</span>}</p>
            <p className="mt-1 text-[#A3A3A3]">{a.house}, {a.street}, {a.city}, {a.state} {a.pincode} · {a.phone}</p>
            <div className="mt-3 flex gap-3 text-xs">
              <button type="button" className="text-gold" onClick={() => setEdit(a)}>Edit</button>
              {!a.is_default && <button type="button" className="text-gold" onClick={() => save.mutate(list.map((x) => ({ ...x, is_default: x.id === a.id })))} data-testid={`address-default-${a.id}`}>Set default</button>}
              <button type="button" className="text-red-400" onClick={() => save.mutate(list.filter((x) => x.id !== a.id))}>Delete</button>
            </div>
          </div>
        ))}
      </div>
      {edit && (
        <div className="mt-6 grid gap-3 border border-gold/40 p-5 sm:grid-cols-2" data-testid="address-form">
          {f("full_name", "Full name")}{f("phone", "Mobile")}{f("house", "House / flat")}{f("street", "Street / area")}{f("landmark", "Landmark")}{f("city", "City")}
          <select value={edit.state} onChange={(e) => setEdit({ ...edit, state: e.target.value })} className="border border-[#333] bg-[#0D0D0D] px-3 py-2 text-sm" data-testid="address-state"><option value="">State</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select>
          {f("pincode", "PIN code")}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.is_default} onChange={(e) => setEdit({ ...edit, is_default: e.target.checked })} className="accent-[#D4AF37]" /> Default address</label>
          <div className="flex gap-2 sm:col-span-2"><button type="button" onClick={submit} className="bg-gold px-6 py-2.5 text-xs font-semibold uppercase text-[#111]" data-testid="address-save">Save address</button><button type="button" onClick={() => setEdit(null)} className="px-4 text-xs text-[#A3A3A3]">Cancel</button></div>
        </div>
      )}
    </div>
  );
}

export function AccountWishlist() { return <div className="-mx-5 lg:-mx-12"><Wishlist /></div>; }

export function AccountReviews() {
  const { me } = useShop();
  const qc = useQueryClient();
  const { data: reviews = [] } = useQuery({ queryKey: ["me", "reviews"], queryFn: () => apiGet<Review[]>("/me/reviews"), enabled: !!me });
  const { data: orders = [] } = useOrders();
  const delivered = Array.from(new Map(orders.filter((o) => o.status === "Delivered").flatMap((o) => o.items).map((i) => [i.product_id, i])).values());
  const [form, setForm] = useState<{ pid: string; rating: number; title: string; body: string } | null>(null);
  const submit = useMutation({
    mutationFn: () => apiPost(`/products/${form?.pid}/reviews`, { rating: form?.rating, title: form?.title, body: form?.body }),
    onSuccess: () => { toast.success("Thanks for your review!"); setForm(null); qc.invalidateQueries({ queryKey: ["me", "reviews"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const loc = useLocation();
  return (
    <div data-testid="account-reviews" key={loc.key}>
      <h1 className="mb-6 font-serif text-3xl">My Reviews</h1>
      {delivered.length > 0 && <div className="mb-8"><p className="mb-2 text-xs uppercase tracking-wider text-[#A3A3A3]">Review delivered products</p><div className="flex flex-wrap gap-2">{delivered.map((i) => <button key={i.product_id} type="button" onClick={() => setForm({ pid: i.product_id, rating: 5, title: "", body: "" })} className="border border-[#333] px-3 py-1.5 text-xs hover:border-gold" data-testid={`review-product-${i.product_id}`}>{i.name}</button>)}</div></div>}
      {form && (
        <div className="mb-8 space-y-3 border border-gold/40 p-5" data-testid="review-form">
          <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setForm({ ...form, rating: n })} className={cn("text-2xl", n <= form.rating ? "text-gold" : "text-[#444]")} data-testid={`review-star-${n}`}>★</button>)}</div>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" className="w-full border border-[#333] bg-transparent px-3 py-2 text-sm" data-testid="review-title" />
          <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Your review" rows={4} className="w-full border border-[#333] bg-transparent px-3 py-2 text-sm" data-testid="review-body" />
          <button type="button" onClick={() => submit.mutate()} className="bg-gold px-6 py-2.5 text-xs font-semibold uppercase text-[#111]" data-testid="review-submit">Submit review</button>
        </div>
      )}
      {reviews.length === 0 ? <p className="text-sm text-[#A3A3A3]">You haven't written any reviews yet. You can review products after they're delivered.</p> : (
        <ul className="space-y-3">{reviews.map((r) => <li key={r.id} className="border border-line bg-panel p-5 text-sm"><Link to={`/product/${r.product_slug}`} className="text-gold">{r.product_name}</Link><p className="mt-1 text-gold">{"★".repeat(r.rating)}</p><p className="font-medium">{r.title}</p><p className="text-[#ccc]">{r.body}</p></li>)}</ul>
      )}
    </div>
  );
}
