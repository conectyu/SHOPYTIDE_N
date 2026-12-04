import { useMemo, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RequireSignIn } from "@/pages/Account";
import { apiDelete, apiDownload, apiGet, apiPatch, apiPost, apiPut, errMsg } from "@/lib/api";
import { fmtDate, inr, useSeo } from "@/lib/format";
import { useShop } from "@/lib/store";
import { ORDER_STATUSES, type Category, type Order, type Product, type SiteSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV = [["Dashboard", "/admin"], ["Products", "/admin/products"], ["Categories", "/admin/categories"], ["Orders", "/admin/orders"], ["Customers", "/admin/customers"], ["Payments", "/admin/payments"],
  ["Refunds", "/admin/refunds"], ["Coupons", "/admin/coupons"], ["Suppliers", "/admin/suppliers"], ["Shipments", "/admin/shipments"], ["Reports", "/admin/reports"], ["Content", "/admin/content"], ["Settings", "/admin/settings"]];
const inp = "w-full border border-[#333] bg-[#0D0D0D] px-3 py-2 text-sm text-white outline-none focus:border-gold";
const btn = "bg-gold px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft disabled:opacity-50";
const th = "border-b border-line px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-[#777]";
const td = "border-b border-[#1c1c1c] px-3 py-2.5 text-sm";
const useAdmin = <T,>(key: string, path: string) => { const { me } = useShop(); return useQuery({ queryKey: ["admin", key, path], queryFn: () => apiGet<T>(path), enabled: me?.role === "admin" }); };

export default function AdminLayout() {
  useSeo("Admin Dashboard", "ShopyTide admin");
  const { me } = useShop();
  return (
    <RequireSignIn>
      {!me ? <div className="h-screen animate-pulse bg-[#0D0D0D]" /> : me.role !== "admin" ? (
        <div className="py-32 text-center" data-testid="admin-forbidden"><p className="font-serif text-3xl">Admins only</p><p className="mt-2 text-sm text-[#A3A3A3]">Your account doesn't have admin access.</p><Link to="/" className="mt-4 inline-block text-gold underline">Back to store</Link></div>
      ) : (
        <div className="grid min-h-screen lg:grid-cols-[220px_1fr]" data-testid="admin-layout">
          <aside className="border-r border-line bg-[#0A0A0A] p-4">
            <Link to="/" className="font-serif text-lg uppercase tracking-[0.25em] text-gold">ShopyTide</Link>
            <p className="mb-4 text-[10px] uppercase tracking-widest text-[#777]">Admin</p>
            <nav className="flex gap-1 overflow-x-auto scrollbar-none lg:flex-col">
              {NAV.map(([l, to]) => <NavLink key={to} to={to} end className={({ isActive }) => cn("shrink-0 px-3 py-2 text-sm", isActive ? "bg-panel text-gold" : "text-[#bbb] hover:text-white")} data-testid={`admin-nav-${l.toLowerCase()}`}>{l}</NavLink>)}
            </nav>
          </aside>
          <main className="min-w-0 p-5 lg:p-8"><Outlet /></main>
        </div>
      )}
    </RequireSignIn>
  );
}

interface Stats { revenue: number; orders: number; customers: number; pending: number; delivered: number; cancelled: number; refunds: number; products: number; low_stock: number; chart: { day: string; revenue: number }[]; top_products: { name: string; qty: number; revenue: number }[]; recent: Order[] }

export function AdminDashboard() {
  const { data: s } = useAdmin<Stats>("stats", "/admin/stats");
  if (!s) return <div className="h-96 animate-pulse bg-panel" />;
  return (
    <div className="space-y-6" data-testid="admin-dashboard">
      <h1 className="font-serif text-3xl">Overview</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["Revenue (paid/delivered)", inr(s.revenue)], ["Orders", s.orders], ["Customers", s.customers], ["Pending", s.pending], ["Delivered", s.delivered], ["Cancelled", s.cancelled], ["Returns/Refunds", s.refunds], ["Low stock (<5)", s.low_stock]].map(([l, v]) => (
          <div key={l as string} className="border border-line bg-panel p-4" data-testid={`kpi-${(l as string).toLowerCase().replace(/[^a-z]+/g, "-")}`}><p className="font-mono text-2xl text-white">{v}</p><p className="mt-1 text-[10px] uppercase tracking-wider text-[#777]">{l}</p></div>
        ))}
      </div>
      <div className="border border-line bg-panel p-4">
        <p className="mb-3 text-xs uppercase tracking-wider text-[#A3A3A3]">Sales — last 30 days</p>
        <div className="h-64"><ResponsiveContainer><AreaChart data={s.chart}><CartesianGrid stroke="#222" /><XAxis dataKey="day" stroke="#666" fontSize={10} /><YAxis stroke="#666" fontSize={10} /><Tooltip formatter={(v: number) => inr(v)} contentStyle={{ background: "#111", border: "1px solid #333" }} /><Area dataKey="revenue" stroke="#D4AF37" fill="#D4AF37" fillOpacity={0.15} /></AreaChart></ResponsiveContainer></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="border border-line bg-panel p-4"><p className="mb-3 text-xs uppercase tracking-wider text-[#A3A3A3]">Top-selling products</p>{s.top_products.length ? s.top_products.map((t) => <div key={t.name} className="flex justify-between py-1.5 text-sm"><span>{t.name}</span><span className="font-mono text-gold">{t.qty} · {inr(t.revenue)}</span></div>) : <p className="text-sm text-[#777]">No sales yet.</p>}</div>
        <div className="border border-line bg-panel p-4"><p className="mb-3 text-xs uppercase tracking-wider text-[#A3A3A3]">Recent orders</p>{s.recent.map((o) => <div key={o.order_number} className="flex justify-between py-1.5 text-sm"><span className="font-mono text-gold">{o.order_number}</span><span>{o.status}</span><span className="font-mono">{inr(o.total)}</span></div>)}</div>
      </div>
    </div>
  );
}

const csv = (a: string[]) => a.join(", ");
const parseCsv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function ProductEditor({ p, onClose }: { p: Partial<Product>; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: cats = [] } = useAdmin<Category[]>("cats", "/categories");
  const { data: sups = [] } = useAdmin<{ id: string; name: string }[]>("suppliers", "/admin/suppliers");
  const [f, setF] = useState({ ...p, images_txt: (p.images ?? []).join("\n"), sizes_txt: csv(p.sizes ?? []), colors_txt: (p.colors ?? []).map((c) => `${c.name}:${c.hex}`).join(", "), highlights_txt: (p.highlights ?? []).join("\n"), tags_txt: csv(p.tags ?? []) });
  const save = useMutation({
    mutationFn: () => {
      const body = { id: f.id ?? "", name: f.name, slug: f.slug ?? "", category: f.category, subcategory: f.subcategory ?? "", brand: f.brand || "ShopyTide", description: f.description ?? "",
        highlights: f.highlights_txt.split("\n").filter(Boolean), price: Number(f.price), mrp: Number(f.mrp), sku: f.sku, images: f.images_txt.split("\n").map((x) => x.trim()).filter(Boolean),
        sizes: parseCsv(f.sizes_txt), colors: parseCsv(f.colors_txt).map((c) => { const [name, hex] = c.split(":"); return { name, hex: hex || "#888888" }; }), stock: Number(f.stock ?? 0),
        tags: parseCsv(f.tags_txt), gst_rate: Number(f.gst_rate ?? 12), featured: !!f.featured, new_arrival: !!f.new_arrival, best_seller: !!f.best_seller, trending: !!f.trending,
        supplier_id: f.supplier_id ?? "", supplier_sku: f.supplier_sku ?? "", supplier_price: Number(f.supplier_price ?? 0), seo_title: f.seo_title ?? "", seo_description: f.seo_description ?? "", shipping_info: f.shipping_info ?? "", weight_g: Number(f.weight_g ?? 0) };
      return f.id ? apiPut(`/admin/products/${f.id}`, body) : apiPost("/admin/products", body);
    },
    onSuccess: () => { toast.success("Product saved"); qc.invalidateQueries({ queryKey: ["admin"] }); qc.invalidateQueries({ queryKey: ["products"] }); qc.invalidateQueries({ queryKey: ["product"] }); onClose(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const field = (k: string, label: string, type = "text") => <label className="block"><span className="text-[10px] uppercase text-[#777]">{label}</span><input type={type} value={String((f as Record<string, unknown>)[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inp} data-testid={`product-field-${k}`} /></label>;
  const area = (k: string, label: string) => <label className="block sm:col-span-2"><span className="text-[10px] uppercase text-[#777]">{label}</span><textarea rows={3} value={String((f as Record<string, unknown>)[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inp} data-testid={`product-field-${k}`} /></label>;
  const margin = Number(f.price ?? 0) - Number(f.supplier_price ?? 0);
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="product-editor">
      {field("name", "Name")}{field("sku", "SKU")}
      <label className="block"><span className="text-[10px] uppercase text-[#777]">Category</span><select value={f.category ?? ""} onChange={(e) => setF({ ...f, category: e.target.value })} className={inp} data-testid="product-field-category"><option value="">Select</option>{cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
      {field("subcategory", "Subcategory")}{field("price", "Selling price ₹", "number")}{field("mrp", "Original price (MRP) ₹", "number")}{field("stock", "Inventory qty", "number")}{field("gst_rate", "GST %", "number")}
      {area("description", "Description")}{area("highlights_txt", "Highlights (one per line)")}{area("images_txt", "Image URLs (one per line)")}
      {field("sizes_txt", "Sizes (comma separated)")}{field("colors_txt", "Colours (Name:#hex, …)")}{field("tags_txt", "Tags")}{field("brand", "Brand")}
      <label className="block"><span className="text-[10px] uppercase text-[#777]">Supplier</span><select value={f.supplier_id ?? ""} onChange={(e) => setF({ ...f, supplier_id: e.target.value })} className={inp} data-testid="product-field-supplier"><option value="">None</option>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {field("supplier_sku", "Supplier SKU")}{field("supplier_price", "Supplier purchase price ₹", "number")}
      <p className="self-end pb-2 text-sm text-[#A3A3A3]">Margin: <span className="font-mono text-gold">{inr(margin)}</span></p>
      {field("seo_title", "SEO title")}{field("seo_description", "SEO description")}
      <div className="flex flex-wrap gap-4 sm:col-span-2">{(["featured", "new_arrival", "best_seller", "trending"] as const).map((k) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} className="accent-[#D4AF37]" data-testid={`product-flag-${k}`} />{k.replace("_", " ")}</label>)}</div>
      <div className="flex gap-2 sm:col-span-2"><button type="button" className={btn} disabled={save.isPending} onClick={() => save.mutate()} data-testid="product-save">Save product</button><button type="button" onClick={onClose} className="px-4 text-xs text-[#A3A3A3]">Cancel</button></div>
    </div>
  );
}

export function AdminProducts() {
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [edit, setEdit] = useState<Partial<Product> | null>(null);
  const qc = useQueryClient();
  const { data } = useAdmin<{ items: Product[]; total: number }>("products", `/admin/products?q=${encodeURIComponent(q)}&archived=${archived}`);
  const bulk = useMutation({ mutationFn: (b: { action: string; value?: number }) => apiPost("/admin/products/bulk", { ids: sel, ...b }), onSuccess: () => { toast.success("Updated"); setSel([]); qc.invalidateQueries({ queryKey: ["admin"] }); qc.invalidateQueries({ queryKey: ["products"] }); } });
  return (
    <div className="space-y-4" data-testid="admin-products">
      <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto font-serif text-3xl">Products <span className="text-base text-[#777]">({data?.total ?? 0})</span></h1>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name / SKU" className={cn(inp, "w-56")} data-testid="admin-products-search" />
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} className="accent-[#D4AF37]" /> Archived</label>
        <button type="button" className={btn} onClick={() => setEdit({ category: "men", gst_rate: 12, stock: 10 })} data-testid="admin-add-product">Add product</button></div>
      {sel.length > 0 && <div className="flex flex-wrap gap-2 text-xs" data-testid="bulk-actions">{sel.length} selected: {[["feature", "Feature"], ["unfeature", "Unfeature"], ["best", "Mark best seller"], ["new", "Mark new"], [archived ? "restore" : "archive", archived ? "Restore" : "Archive"]].map(([a, l]) => <button key={a} type="button" onClick={() => bulk.mutate({ action: a })} className="border border-[#444] px-2 py-1 hover:border-gold" data-testid={`bulk-${a}`}>{l}</button>)}
        <button type="button" onClick={() => { const v = prompt("Set stock quantity for selected products"); if (v) bulk.mutate({ action: "stock", value: Number(v) }); }} className="border border-[#444] px-2 py-1" data-testid="bulk-stock">Set stock</button></div>}
      <div className="overflow-x-auto border border-line"><table className="w-full"><thead><tr><th className={th}></th><th className={th}>Product</th><th className={th}>SKU</th><th className={th}>Price</th><th className={th}>Stock</th><th className={th}>Flags</th><th className={th}></th></tr></thead>
        <tbody>{(data?.items ?? []).map((p) => (
          <tr key={p.id} data-testid={`admin-product-row-${p.slug}`}>
            <td className={td}><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} className="accent-[#D4AF37]" /></td>
            <td className={td}><div className="flex items-center gap-2"><img src={p.images[0]} alt="" className="size-10 object-cover" /><span>{p.name}{p.is_demo && <span className="ml-2 text-[9px] uppercase text-amber-400">demo</span>}</span></div></td>
            <td className={cn(td, "font-mono text-xs")}>{p.sku}</td><td className={cn(td, "font-mono")}>{inr(p.price)}</td>
            <td className={cn(td, "font-mono", p.stock < 5 && "text-red-400")}>{p.stock}</td>
            <td className={cn(td, "text-[10px] uppercase text-gold")}>{[p.featured && "F", p.new_arrival && "N", p.best_seller && "B", p.trending && "T"].filter(Boolean).join(" ")}</td>
            <td className={td}><button type="button" onClick={() => setEdit(p)} className="text-xs text-gold" data-testid={`admin-edit-${p.slug}`}>Edit</button>{!archived && <button type="button" onClick={() => apiDelete(`/admin/products/${p.id}`).then(() => qc.invalidateQueries({ queryKey: ["admin"] }))} className="ml-3 text-xs text-red-400">Archive</button>}</td>
          </tr>))}</tbody></table></div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto border-line bg-panel sm:max-w-3xl"><DialogTitle className="font-serif text-2xl">{edit?.id ? "Edit product" : "New product"}</DialogTitle>{edit && <ProductEditor p={edit} onClose={() => setEdit(null)} />}</DialogContent></Dialog>
    </div>
  );
}

export function AdminCategories() {
  const qc = useQueryClient();
  const { data: cats = [] } = useAdmin<Category[]>("cats", "/categories");
  const [edit, setEdit] = useState<Category | null>(null);
  const save = useMutation({ mutationFn: (c: Category) => apiPut(`/admin/categories/${c.slug}`, c), onSuccess: () => { toast.success("Category saved"); setEdit(null); qc.invalidateQueries({ queryKey: ["categories"] }); qc.invalidateQueries({ queryKey: ["admin"] }); } });
  return (
    <div data-testid="admin-categories"><h1 className="mb-4 font-serif text-3xl">Categories</h1>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{cats.map((c) => (
        <div key={c.slug} className="flex gap-3 border border-line bg-panel p-3"><img src={c.image} alt="" className="size-20 object-cover" />
          {edit?.slug === c.slug ? (
            <div className="flex-1 space-y-2"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inp} /><input value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} className={inp} /><input value={edit.image} onChange={(e) => setEdit({ ...edit, image: e.target.value })} className={inp} placeholder="Image URL" /><input value={edit.subcategories.join(", ")} onChange={(e) => setEdit({ ...edit, subcategories: parseCsv(e.target.value) })} className={inp} placeholder="Subcategories" /><button type="button" className={btn} onClick={() => save.mutate(edit)} data-testid={`category-save-${c.slug}`}>Save</button></div>
          ) : (<div className="flex-1"><p className="font-medium">{c.name}</p><p className="text-xs text-[#A3A3A3]">{c.subcategories.join(", ")}</p><button type="button" onClick={() => setEdit(c)} className="mt-2 text-xs text-gold" data-testid={`category-edit-${c.slug}`}>Edit</button></div>)}
        </div>))}</div>
    </div>
  );
}

function OrderAdmin({ o, onDone }: { o: Order; onDone: () => void }) {
  const [status, setStatus] = useState(o.status);
  const [note, setNote] = useState("");
  const [tr, setTr] = useState({ partner: o.tracking?.partner ?? "", tracking_id: o.tracking?.tracking_id ?? "", url: o.tracking?.url ?? "" });
  const [sup, setSup] = useState<Record<string, string>>({ supplier_name: "", supplier_order_id: "", status: "", tracking_id: "", notes: "", ...(o.supplier ?? {}) });
  const { data: sups = [] } = useAdmin<{ id: string; name: string }[]>("suppliers", "/admin/suppliers");
  const upd = useMutation({ mutationFn: () => apiPatch(`/admin/orders/${o.order_number}`, { status, note, tracking: tr, supplier: sup }), onSuccess: () => { toast.success("Order updated"); onDone(); }, onError: (e) => toast.error(errMsg(e)) });
  const refund = useMutation({ mutationFn: () => apiPost(`/admin/orders/${o.order_number}/refund`, { note: "Admin refund" }), onSuccess: () => { toast.success("Refund recorded"); onDone(); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="space-y-5 text-sm" data-testid="admin-order-detail">
      <div><p className="font-mono text-gold">#{o.order_number}</p><p className="text-xs text-[#777]">{fmtDate(o.created_at)} · {o.email} · {o.phone} · {o.payment_method.toUpperCase()} ({o.payment_status})</p></div>
      <p className="text-[#ccc]">{o.address.full_name}, {o.address.house}, {o.address.street}, {o.address.city}, {o.address.state} {o.address.pincode}</p>
      <ul className="divide-y divide-line border-y border-line">{o.items.map((i) => <li key={i.product_id + i.size} className="flex justify-between py-2"><span>{i.name} <span className="text-xs text-[#777]">{i.size} {i.color} ×{i.quantity} · {i.sku}</span></span><span className="font-mono">{inr(i.line_total)}</span></li>)}</ul>
      <p className="font-mono">Total {inr(o.total)} · GST incl. {inr(o.tax_included)}</p>
      {o.return_reason && <p className="text-amber-400">Return reason: {o.return_reason}</p>}
      {(o.notifications ?? []).length > 0 && <p className="text-xs text-[#A3A3A3]" data-testid="admin-order-emails">Emails: {(o.notifications ?? []).map((n) => `${n.kind} ${n.status}`).join(" · ")}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={inp} data-testid="admin-order-status">{ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Status note (shown to customer)" className={inp} />
        <input value={tr.partner} onChange={(e) => setTr({ ...tr, partner: e.target.value })} placeholder="Shipping partner" className={inp} data-testid="admin-order-partner" />
        <input value={tr.tracking_id} onChange={(e) => setTr({ ...tr, tracking_id: e.target.value })} placeholder="Tracking ID" className={inp} data-testid="admin-order-tracking-id" />
        <input value={tr.url} onChange={(e) => setTr({ ...tr, url: e.target.value })} placeholder="Tracking URL" className={cn(inp, "sm:col-span-2")} />
      </div>
      <div className="space-y-2 border border-line p-3"><p className="text-xs uppercase tracking-wider text-[#A3A3A3]">Supplier fulfilment</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <select value={sup.supplier_id ?? ""} onChange={(e) => setSup({ ...sup, supplier_id: e.target.value, supplier_name: sups.find((s) => s.id === e.target.value)?.name ?? "" })} className={inp} data-testid="admin-order-supplier"><option value="">Assign supplier</option>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input value={sup.supplier_order_id} onChange={(e) => setSup({ ...sup, supplier_order_id: e.target.value })} placeholder="Supplier order ID" className={inp} />
          <input value={sup.status} onChange={(e) => setSup({ ...sup, status: e.target.value })} placeholder="Supplier status" className={inp} />
          <input value={sup.tracking_id} onChange={(e) => setSup({ ...sup, tracking_id: e.target.value })} placeholder="Supplier tracking no." className={inp} />
        </div></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => upd.mutate()} disabled={upd.isPending} data-testid="admin-order-save">Save changes</button>
        {["Cancelled", "Return Approved", "Returned", "Refund Initiated", "Delivered"].includes(o.status) && o.refund?.status !== "processed" && (o.payment_status === "paid" || o.status !== "Cancelled") &&
          <button type="button" onClick={() => confirm(`Refund ${inr(o.total)} for ${o.order_number}?`) && refund.mutate()} className="border border-red-500/60 px-4 py-2 text-xs uppercase text-red-400" data-testid="admin-order-refund">Process refund</button>}
      </div>
    </div>
  );
}

export function AdminOrders({ preset = [] as string[], title = "Orders" }: { preset?: string[]; title?: string }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<Order | null>(null);
  const qc = useQueryClient();
  const { data = [] } = useAdmin<Order[]>("orders", `/admin/orders?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`);
  const rows = preset.length && !status ? data.filter((o) => preset.includes(o.status)) : data;
  return (
    <div className="space-y-4" data-testid={`admin-${title.toLowerCase()}`}>
      <div className="flex flex-wrap items-center gap-3"><h1 className="mr-auto font-serif text-3xl">{title}</h1>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order no, email, phone, name" className={cn(inp, "w-64")} data-testid="admin-orders-search" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={cn(inp, "w-48")} data-testid="admin-orders-status-filter"><option value="">All statuses</option>{ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
      <div className="overflow-x-auto border border-line"><table className="w-full"><thead><tr>{["Order", "Date", "Customer", "Payment", "Status", "Total", "Tracking"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((o) => (
          <tr key={o.order_number} onClick={() => setOpen(o)} className="cursor-pointer hover:bg-white/5" data-testid={`admin-order-row-${o.order_number}`}>
            <td className={cn(td, "font-mono text-gold")}>{o.order_number}</td><td className={td}>{fmtDate(o.created_at)}</td><td className={td}>{o.address.full_name}<span className="block text-xs text-[#777]">{o.email}</span></td>
            <td className={td}>{o.payment_method.toUpperCase()}<span className="block text-xs text-[#777]">{o.payment_status}</span></td><td className={td}>{o.status}</td><td className={cn(td, "font-mono")}>{inr(o.total)}</td><td className={cn(td, "text-xs")}>{o.tracking?.tracking_id ?? "—"}</td>
          </tr>))}
          {rows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-sm text-[#777]">No orders.</td></tr>}</tbody></table></div>
      <Sheet open={!!open} onOpenChange={(v) => !v && setOpen(null)}><SheetContent className="w-full overflow-y-auto border-line bg-[#111] p-6 sm:max-w-xl"><SheetTitle className="font-serif text-2xl">Order details</SheetTitle>{open && <OrderAdmin key={open.order_number} o={open} onDone={() => { qc.invalidateQueries({ queryKey: ["admin"] }); setOpen(null); }} />}</SheetContent></Sheet>
    </div>
  );
}

export const AdminRefunds = () => <AdminOrders title="Refunds" preset={["Cancelled", "Return Requested", "Return Approved", "Returned", "Refund Initiated", "Refunded"]} />;

export function AdminShipments() {
  return (<div className="space-y-10"><AdminOrders title="Shipments" preset={["Confirmed", "Processing", "Packed", "Shipped", "Out for Delivery"]} /><SettingsEditor sections={["shipping", "cod"]} title="Shipping & COD rules" /></div>);
}

interface Customer { user_id: string; email: string; name: string; phone: string; role: string; status: string; orders: number; spent: number; created_at: string }
interface Ticket { ticket_id: string; name: string; email: string; category: string; message: string; order_number: string; status: string; created_at: string }

export function AdminCustomers() {
  const [q, setQ] = useState("");
  const qc = useQueryClient();
  const { data = [] } = useAdmin<Customer[]>("customers", `/admin/customers?q=${encodeURIComponent(q)}`);
  const { data: tickets = [] } = useAdmin<Ticket[]>("tickets", "/admin/tickets");
  const [hist, setHist] = useState<string | null>(null);
  const { data: orders = [] } = useAdmin<Order[]>("cust-orders", `/admin/customers/${hist}/orders`);
  const patch = (uid: string, body: object) => apiPatch(`/admin/customers/${uid}`, body).then(() => { toast.success("Updated"); qc.invalidateQueries({ queryKey: ["admin"] }); }).catch((e) => toast.error(errMsg(e)));
  return (
    <div className="space-y-8" data-testid="admin-customers">
      <div className="flex items-center gap-3"><h1 className="mr-auto font-serif text-3xl">Customers</h1><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className={cn(inp, "w-56")} data-testid="admin-customers-search" /></div>
      <div className="overflow-x-auto border border-line"><table className="w-full"><thead><tr>{["Name", "Email", "Phone", "Orders", "Spent", "Role", "Status", ""].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{data.map((c) => (<tr key={c.user_id}><td className={td}>{c.name}</td><td className={td}>{c.email}</td><td className={td}>{c.phone}</td><td className={td}><button type="button" className="text-gold" onClick={() => setHist(c.user_id)}>{c.orders}</button></td><td className={cn(td, "font-mono")}>{inr(c.spent)}</td>
          <td className={td}><select value={c.role} onChange={(e) => patch(c.user_id, { role: e.target.value })} className="bg-transparent text-xs"><option value="customer">customer</option><option value="admin">admin</option></select></td>
          <td className={td}>{c.status}</td><td className={td}><button type="button" className="text-xs text-red-400" onClick={() => patch(c.user_id, { status: c.status === "blocked" ? "active" : "blocked" })}>{c.status === "blocked" ? "Unblock" : "Block"}</button></td></tr>))}</tbody></table></div>
      {hist && <div className="border border-line p-4"><p className="mb-2 text-xs uppercase text-[#A3A3A3]">Order history</p>{orders.map((o) => <p key={o.order_number} className="text-sm"><span className="font-mono text-gold">{o.order_number}</span> · {o.status} · {inr(o.total)}</p>)}{!orders.length && <p className="text-sm text-[#777]">No orders.</p>}</div>}
      <div><h2 className="mb-3 font-serif text-2xl">Support tickets</h2>
        <div className="overflow-x-auto border border-line"><table className="w-full"><thead><tr>{["Ticket", "Customer", "Category", "Message", "Status"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>{tickets.map((t) => <tr key={t.ticket_id} data-testid={`ticket-row-${t.ticket_id}`}><td className={cn(td, "font-mono text-gold")}>{t.ticket_id}</td><td className={td}>{t.name}<span className="block text-xs text-[#777]">{t.email}</span></td><td className={td}>{t.category}{t.order_number && <span className="block text-xs">{t.order_number}</span>}</td><td className={cn(td, "max-w-sm text-xs text-[#ccc]")}>{t.message}</td>
            <td className={td}><select value={t.status} onChange={(e) => apiPatch(`/admin/tickets/${t.ticket_id}`, { status: e.target.value }).then(() => qc.invalidateQueries({ queryKey: ["admin"] }))} className="bg-transparent text-xs">{["Open", "In Progress", "Resolved", "Closed"].map((s) => <option key={s}>{s}</option>)}</select></td></tr>)}</tbody></table></div></div>
    </div>
  );
}

interface Payment { order_number: string; gateway: string; payment_id: string; amount: number; status: string; refund_status?: string; reason?: string; created_at: string }
interface Gateways { razorpay: { configured: boolean; mode: string; webhook_secret_set: boolean }; paytm: { configured: boolean; mode: string } }

export function AdminPayments() {
  const [status, setStatus] = useState("");
  const { data = [] } = useAdmin<Payment[]>("payments", `/admin/payments?status=${status}`);
  const { data: g } = useAdmin<Gateways>("gateways", "/admin/gateways");
  return (
    <div className="space-y-6" data-testid="admin-payments">
      <h1 className="font-serif text-3xl">Payments</h1>
      <div className="grid gap-3 md:grid-cols-3">
        {g && [["Razorpay", g.razorpay.configured, g.razorpay.mode, g.razorpay.webhook_secret_set ? "Webhook secret set" : "Webhook secret missing"], ["Paytm", g.paytm.configured, g.paytm.mode, ""]].map(([n, ok, mode, extra]) => (
          <div key={n as string} className="border border-line bg-panel p-4" data-testid={`gateway-${(n as string).toLowerCase()}`}><p className="font-medium">{n as string}</p><p className={cn("text-sm", ok ? "text-emerald-400" : "text-amber-400")}>{ok ? `Configured · ${String(mode).toUpperCase()} mode` : "Not configured — add credentials"}</p><p className="text-xs text-[#777]">{extra as string}</p></div>
        ))}
        <div className="border border-line bg-panel p-4 text-xs text-[#A3A3A3]">Gateway secrets live only on the server (environment secrets) and are never shown here. Enable/disable gateways and COD in Settings.</div>
      </div>
      <select value={status} onChange={(e) => setStatus(e.target.value)} className={cn(inp, "w-48")} data-testid="admin-payments-filter"><option value="">All transactions</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="cod_pending">COD pending</option></select>
      <div className="overflow-x-auto border border-line"><table className="w-full"><thead><tr>{["Order", "Gateway", "Payment ID", "Amount", "Status", "Refund", "Date"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{data.map((p, i) => <tr key={i}><td className={cn(td, "font-mono text-gold")}>{p.order_number}</td><td className={td}>{p.gateway}</td><td className={cn(td, "font-mono text-xs")}>{p.payment_id || "—"}</td><td className={cn(td, "font-mono")}>{inr(p.amount)}</td><td className={cn(td, p.status === "failed" && "text-red-400")}>{p.status}{p.reason && <span className="block text-xs text-[#777]">{p.reason}</span>}</td><td className={td}>{p.refund_status || "—"}</td><td className={td}>{fmtDate(p.created_at)}</td></tr>)}
          {!data.length && <tr><td colSpan={7} className="p-8 text-center text-sm text-[#777]">No transactions.</td></tr>}</tbody></table></div>
    </div>
  );
}

interface Coupon { code: string; description: string; type: string; value: number; min_cart: number; max_discount: number; usage_limit: number; used_count: number; expires_at: string | null; free_shipping: boolean; active: boolean }

export function AdminCoupons() {
  const qc = useQueryClient();
  const { data = [] } = useAdmin<Coupon[]>("coupons", "/admin/coupons");
  const blank: Coupon = { code: "", description: "", type: "percent", value: 10, min_cart: 0, max_discount: 0, usage_limit: 0, used_count: 0, expires_at: null, free_shipping: false, active: true };
  const [f, setF] = useState<Coupon | null>(null);
  const [isNew, setIsNew] = useState(false);
  const save = useMutation({ mutationFn: () => { const b = { ...f, expires_at: f?.expires_at || null }; return isNew ? apiPost("/admin/coupons", b) : apiPut(`/admin/coupons/${f?.code}`, b); }, onSuccess: () => { toast.success("Coupon saved"); setF(null); qc.invalidateQueries({ queryKey: ["admin"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const num = (k: keyof Coupon, l: string) => <label className="block"><span className="text-[10px] uppercase text-[#777]">{l}</span><input type="number" value={Number(f?.[k] ?? 0)} onChange={(e) => f && setF({ ...f, [k]: Number(e.target.value) })} className={inp} data-testid={`coupon-field-${k}`} /></label>;
  return (
    <div className="space-y-4" data-testid="admin-coupons">
      <div className="flex items-center"><h1 className="mr-auto font-serif text-3xl">Coupons</h1><button type="button" className={btn} onClick={() => { setF(blank); setIsNew(true); }} data-testid="admin-add-coupon">New coupon</button></div>
      {f && (
        <div className="grid gap-3 border border-gold/40 p-4 sm:grid-cols-3" data-testid="coupon-form">
          <label className="block"><span className="text-[10px] uppercase text-[#777]">Code</span><input value={f.code} disabled={!isNew} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} className={inp} data-testid="coupon-field-code" /></label>
          <label className="block"><span className="text-[10px] uppercase text-[#777]">Type</span><select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className={inp} data-testid="coupon-field-type"><option value="percent">Percentage</option><option value="fixed">Fixed ₹</option><option value="free_shipping">Free shipping</option></select></label>
          {num("value", "Value")}{num("min_cart", "Minimum cart ₹")}{num("max_discount", "Max discount ₹ (0 = none)")}{num("usage_limit", "Usage limit (0 = ∞)")}
          <label className="block"><span className="text-[10px] uppercase text-[#777]">Expires</span><input type="date" value={(f.expires_at ?? "").slice(0, 10)} onChange={(e) => setF({ ...f, expires_at: e.target.value ? `${e.target.value}T23:59:59Z` : null })} className={inp} /></label>
          <label className="block sm:col-span-2"><span className="text-[10px] uppercase text-[#777]">Description</span><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={inp} /></label>
          <div className="flex items-center gap-4 text-sm"><label className="flex gap-2"><input type="checkbox" checked={f.free_shipping} onChange={(e) => setF({ ...f, free_shipping: e.target.checked })} className="accent-[#D4AF37]" />Also free shipping</label><label className="flex gap-2"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} className="accent-[#D4AF37]" />Active</label></div>
          <div className="flex gap-2 sm:col-span-3"><button type="button" className={btn} onClick={() => save.mutate()} data-testid="coupon-save">Save</button><button type="button" onClick={() => setF(null)} className="px-3 text-xs text-[#A3A3A3]">Cancel</button></div>
        </div>
      )}
      <div className="overflow-x-auto border border-line"><table className="w-full"><thead><tr>{["Code", "Type", "Value", "Min cart", "Used", "Expires", "Active", ""].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{data.map((c) => <tr key={c.code} data-testid={`coupon-row-${c.code}`}><td className={cn(td, "font-mono text-gold")}>{c.code}</td><td className={td}>{c.type}</td><td className={td}>{c.type === "percent" ? `${c.value}%` : inr(c.value)}</td><td className={td}>{inr(c.min_cart)}</td><td className={td}>{c.used_count}{c.usage_limit ? `/${c.usage_limit}` : ""}</td><td className={td}>{c.expires_at ? fmtDate(c.expires_at) : "—"}</td><td className={td}>{c.active ? "Yes" : "No"}</td>
          <td className={td}><button type="button" className="text-xs text-gold" onClick={() => { setF(c); setIsNew(false); }}>Edit</button><button type="button" className="ml-3 text-xs text-red-400" onClick={() => confirm(`Delete ${c.code}?`) && apiDelete(`/admin/coupons/${c.code}`).then(() => qc.invalidateQueries({ queryKey: ["admin"] }))}>Delete</button></td></tr>)}</tbody></table></div>
    </div>
  );
}

interface Supplier { id: string; name: string; contact_person: string; email: string; phone: string; address: string; notes: string; active: boolean; products: number }

export function AdminSuppliers() {
  const qc = useQueryClient();
  const { data = [] } = useAdmin<Supplier[]>("suppliers", "/admin/suppliers");
  const [f, setF] = useState<Partial<Supplier> | null>(null);
  const save = useMutation({ mutationFn: () => (f?.id ? apiPut(`/admin/suppliers/${f.id}`, f) : apiPost("/admin/suppliers", f)), onSuccess: () => { toast.success("Supplier saved"); setF(null); qc.invalidateQueries({ queryKey: ["admin"] }); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="space-y-4" data-testid="admin-suppliers">
      <div className="flex items-center"><h1 className="mr-auto font-serif text-3xl">Suppliers</h1><button type="button" className={btn} onClick={() => setF({ active: true })} data-testid="admin-add-supplier">Add supplier</button></div>
      <p className="text-xs text-[#A3A3A3]">Map products to suppliers in Products → Edit (supplier, supplier SKU, purchase price). Assign suppliers and record supplier tracking on each order. Automatic supplier APIs can be connected later.</p>
      {f && <div className="grid gap-3 border border-gold/40 p-4 sm:grid-cols-3" data-testid="supplier-form">{(["name", "contact_person", "email", "phone", "address", "notes"] as const).map((k) => <input key={k} placeholder={k.replace("_", " ")} value={String(f[k] ?? "")} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inp} data-testid={`supplier-field-${k}`} />)}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} className="accent-[#D4AF37]" />Active</label><button type="button" className={btn} onClick={() => save.mutate()} data-testid="supplier-save">Save</button></div>}
      <div className="overflow-x-auto border border-line"><table className="w-full"><thead><tr>{["Supplier", "Contact", "Email / phone", "Products", "Status", ""].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{data.map((s) => <tr key={s.id}><td className={td}>{s.name}</td><td className={td}>{s.contact_person}</td><td className={td}>{s.email} {s.phone}</td><td className={td}>{s.products}</td><td className={td}>{s.active ? "Active" : "Inactive"}</td><td className={td}><button type="button" className="text-xs text-gold" onClick={() => setF(s)}>Edit</button></td></tr>)}</tbody></table></div>
    </div>
  );
}

export function AdminReports() {
  const dl = (k: string) => apiDownload(`/admin/reports/${k}.csv`, `shopytide-${k}.csv`).then(() => toast.success("Download started")).catch((e) => toast.error(errMsg(e)));
  const { data: subs = [] } = useAdmin<{ email: string }[]>("newsletter", "/admin/newsletter");
  return (
    <div className="space-y-6" data-testid="admin-reports"><h1 className="font-serif text-3xl">Reports</h1>
      <div className="grid gap-3 md:grid-cols-3">{[["orders", "Sales & order report"], ["products", "Product & margin report"], ["customers", "Customer report"], ["payments", "Payment report"], ["refunds", "Refund report"]].map(([k, l]) => (
        <button key={k} type="button" onClick={() => dl(k)} className="border border-line bg-panel p-5 text-left hover:border-gold" data-testid={`report-${k}`}><p className="font-medium">{l}</p><p className="text-xs text-gold">Export CSV ↓</p></button>))}</div>
      <p className="text-sm text-[#A3A3A3]">Newsletter subscribers: <b className="text-white">{subs.length}</b></p>
    </div>
  );
}

/** Generic editor over settings sections — strings, numbers, booleans and string lists render as fields. */
export function SettingsEditor({ sections, title }: { sections: (keyof SiteSettings)[]; title: string }) {
  const qc = useQueryClient();
  const { data } = useAdmin<SiteSettings>("settings", "/admin/settings");
  const [draft, setDraft] = useState<Partial<SiteSettings> | null>(null);
  const cur = useMemo(() => draft ?? (data ? Object.fromEntries(sections.map((s) => [s, data[s]])) as Partial<SiteSettings> : null), [draft, data, sections]);
  const save = useMutation({ mutationFn: () => apiPut("/admin/settings", cur), onSuccess: () => { toast.success("Saved"); setDraft(null); qc.invalidateQueries({ queryKey: ["admin"] }); qc.invalidateQueries({ queryKey: ["site"] }); qc.invalidateQueries({ queryKey: ["policy"] }); qc.invalidateQueries({ queryKey: ["payments-config"] }); }, onError: (e) => toast.error(errMsg(e)) });
  if (!cur) return <div className="h-64 animate-pulse bg-panel" />;
  const setVal = (sec: string, key: string | null, v: unknown) => setDraft({ ...cur, [sec]: key === null ? v : { ...(cur as Record<string, Record<string, unknown>>)[sec], [key]: v } });
  const render = (sec: string, key: string | null, v: unknown) => {
    const id = `setting-${sec}${key ? `-${key}` : ""}`;
    const label = <span className="text-[10px] uppercase tracking-wider text-[#777]">{(key ?? sec).replace(/_/g, " ")}</span>;
    if (typeof v === "boolean") return <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v} onChange={(e) => setVal(sec, key, e.target.checked)} className="accent-[#D4AF37]" data-testid={id} />{(key ?? sec).replace(/_/g, " ")}</label>;
    if (typeof v === "number") return <label key={id} className="block">{label}<input type="number" value={v} onChange={(e) => setVal(sec, key, Number(e.target.value))} className={inp} data-testid={id} /></label>;
    if (Array.isArray(v) && sec === "faqs") return <label key={id} className="block sm:col-span-2">{label}<textarea rows={8} value={(v as { q: string; a: string }[]).map((f) => `${f.q} | ${f.a}`).join("\n")} onChange={(e) => setVal(sec, key, e.target.value.split("\n").filter((l) => l.includes("|")).map((l) => ({ q: l.split("|")[0].trim(), a: l.split("|").slice(1).join("|").trim() })))} className={inp} data-testid={id} /><span className="text-[10px] text-[#666]">One per line: Question | Answer</span></label>;
    if (Array.isArray(v)) return <label key={id} className="block sm:col-span-2">{label}<textarea rows={4} value={(v as string[]).join("\n")} onChange={(e) => setVal(sec, key, e.target.value.split("\n").map((x) => x.trim()).filter(Boolean))} className={inp} data-testid={id} /><span className="text-[10px] text-[#666]">One per line</span></label>;
    if (typeof v === "string") return <label key={id} className={cn("block", (v.length > 60 || sec === "policies") && "sm:col-span-2")}>{label}{sec === "policies" ? <textarea rows={10} value={v} onChange={(e) => setVal(sec, key, e.target.value)} className={inp} data-testid={id} /> : <input value={v} onChange={(e) => setVal(sec, key, e.target.value)} className={inp} data-testid={id} />}</label>;
    return null;
  };
  return (
    <div className="space-y-6" data-testid={`settings-editor-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      <div className="flex items-center"><h1 className="mr-auto font-serif text-3xl">{title}</h1><button type="button" className={btn} disabled={!draft || save.isPending} onClick={() => save.mutate()} data-testid="settings-save">Save changes</button></div>
      {sections.map((sec) => {
        const v = (cur as Record<string, unknown>)[sec];
        const entries = sec === "policies" ? ["about", "privacy-policy", "terms-and-conditions", "shipping-policy", "return-refund-policy", "cancellation-policy", "payment-policy", "disclaimer"].map((k) => [k, (v as Record<string, string>)?.[k] ?? ""] as [string, unknown]) : null;
        return (
          <section key={sec} className="border border-line bg-panel p-5">
            <h2 className="mb-4 text-xs font-bold uppercase tracking-[0.2em] text-gold">{sec.replace(/_/g, " ")}</h2>
            {sec === "policies" && <p className="mb-3 text-xs text-[#777]">Leave empty to use the default template (filled from your Business details). Use “## Heading” and “- bullet” lines.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {entries ? entries.map(([k, val]) => render(sec, k, val)) : v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([k, val]) => render(sec, k, val)) : render(sec, null, v)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export const AdminContent = () => <SettingsEditor title="Website Content" sections={["announcements", "hero", "offer", "newsletter", "social", "faqs", "policies"]} />;
export const AdminSettings = () => <SettingsEditor title="Store Settings" sections={["business", "payments", "cod", "shipping", "whatsapp_number", "tracking"]} />;
