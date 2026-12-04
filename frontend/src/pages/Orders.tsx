import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { apiDownload, apiGet, apiPost, errMsg } from "@/lib/api";
import { fmtDate, inr, useSeo } from "@/lib/format";
import { payOrder } from "@/lib/pay";
import type { HistoryEntry, Order, TrackResult } from "@/lib/types";
import { cn } from "@/lib/utils";

const FLOW = ["Confirmed", "Processing", "Packed", "Shipped", "Out for Delivery", "Delivered"];

export function Timeline({ status, history }: { status: string; history: HistoryEntry[] }) {
  const idx = FLOW.indexOf(status);
  const off = !FLOW.includes(status);
  return (
    <div data-testid="order-timeline">
      {!off && (
        <div className="mb-6 flex items-center">
          {FLOW.map((s, i) => (
            <div key={s} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center gap-1.5">
                <span className={cn("size-3 rounded-full", i <= idx ? "bg-gold" : "bg-[#333]")} />
                <span className={cn("hidden text-[10px] uppercase tracking-wider sm:block", i <= idx ? "text-gold" : "text-[#555]")}>{s}</span>
              </div>
              {i < FLOW.length - 1 && <span className={cn("mx-1 h-px flex-1", i < idx ? "bg-gold" : "bg-[#333]")} />}
            </div>
          ))}
        </div>
      )}
      <ul className="space-y-3 border-l border-line pl-4">
        {[...history].reverse().map((h, i) => (
          <li key={i} className="text-sm"><span className="font-medium text-white">{h.status}</span> <span className="text-xs text-[#777]">· {fmtDate(h.at)}</span>{h.note && <p className="text-xs text-[#A3A3A3]">{h.note}</p>}</li>
        ))}
      </ul>
    </div>
  );
}

export function OrderView({ o, keyParam = "", onChange }: { o: Order; keyParam?: string; onChange?: () => void }) {
  const [reason, setReason] = useState("");
  const cancel = useMutation({ mutationFn: () => apiPost<Order>(`/orders/${o.order_number}/cancel?key=${keyParam}`, { reason }), onSuccess: () => { toast.success("Order cancelled"); onChange?.(); }, onError: (e) => toast.error(errMsg(e)) });
  const ret = useMutation({ mutationFn: () => apiPost<Order>(`/orders/${o.order_number}/return`, { reason }), onSuccess: () => { toast.success("Return requested"); onChange?.(); }, onError: (e) => toast.error(errMsg(e)) });
  const canCancel = ["Pending", "Payment Pending", "Confirmed", "Processing"].includes(o.status);
  return (
    <div className="space-y-6" data-testid={`order-view-${o.order_number}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-gold" data-testid="order-number">#{o.order_number}</p>
          <p className="text-xs text-[#777]">Placed {fmtDate(o.created_at)} · {o.payment_method.toUpperCase()} · <span data-testid="order-payment-status">{o.payment_status.replace("_", " ")}</span></p>
        </div>
        <span className="border border-gold/50 px-3 py-1 text-xs uppercase tracking-wider text-gold" data-testid="order-status">{o.status}</span>
      </div>
      <Timeline status={o.status} history={o.history} />
      {o.tracking?.tracking_id && <p className="text-sm" data-testid="order-tracking">Shipped via <b>{o.tracking.partner}</b> · Tracking ID <span className="font-mono text-gold">{o.tracking.tracking_id}</span>{o.tracking.url && <> · <a href={o.tracking.url} target="_blank" rel="noreferrer" className="text-gold underline">Track</a></>}</p>}
      {o.estimated_delivery && !["Delivered", "Cancelled"].includes(o.status) && <p className="text-sm text-[#A3A3A3]">Estimated delivery: <span className="text-white">{o.estimated_delivery}</span></p>}
      <ul className="divide-y divide-line border-y border-line">
        {o.items.map((l) => <li key={l.product_id + l.size + l.color} className="flex items-center gap-3 py-3 text-sm"><img src={l.image} alt="" className="h-16 w-12 object-cover" /><Link to={`/product/${l.slug}`} className="flex-1 hover:text-gold">{l.name}<span className="block text-xs text-[#A3A3A3]">{[l.size, l.color, `Qty ${l.quantity}`].filter(Boolean).join(" · ")}</span></Link><span className="font-mono">{inr(l.line_total)}</span></li>)}
      </ul>
      <div className="grid gap-6 text-sm sm:grid-cols-2">
        <div><p className="text-[11px] uppercase tracking-wider text-[#777]">Delivery address</p><p className="mt-1 text-[#ccc]">{o.address.full_name}<br />{o.address.house}, {o.address.street}<br />{o.address.city}, {o.address.state} {o.address.pincode}</p></div>
        <div className="space-y-1">
          {[["Subtotal", o.subtotal], ["Discount", -o.discount], ["Shipping", o.shipping], ["COD fee", o.cod_fee]].filter(([, v]) => v !== 0 || true).map(([l, v]) => <div key={l as string} className="flex justify-between"><span className="text-[#A3A3A3]">{l}</span><span className="font-mono">{inr(v as number)}</span></div>)}
          <div className="flex justify-between border-t border-line pt-1 font-semibold"><span>Total</span><span className="font-mono text-gold" data-testid="order-total">{inr(o.total)}</span></div>
          <p className="text-[11px] text-[#777]">Includes GST {inr(o.tax_included)}</p>
        </div>
      </div>
      {o.refund?.status && <p className="text-sm text-emerald-400" data-testid="order-refund">Refund {o.refund.status} · {inr(o.refund.amount ?? 0)}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => apiDownload(`/orders/${o.order_number}/invoice?key=${keyParam}`, `invoice-${o.order_number}.pdf`).catch((e) => toast.error(errMsg(e)))} className="flex items-center gap-2 border border-[#444] px-4 py-2 text-xs uppercase tracking-wider hover:border-gold" data-testid="download-invoice"><Download className="size-4" /> Invoice</button>
        {(canCancel || (o.status === "Delivered" && !keyParam)) && (
          <>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={canCancel ? "Reason (optional)" : "Why are you returning?"} className="min-w-48 flex-1 border border-[#333] bg-transparent px-3 py-2 text-sm" data-testid="order-reason-input" />
            {canCancel ? <button type="button" disabled={cancel.isPending} onClick={() => cancel.mutate()} className="border border-red-500/60 px-4 py-2 text-xs uppercase tracking-wider text-red-400 hover:bg-red-500/10" data-testid="cancel-order-button">Cancel order</button>
              : <button type="button" disabled={ret.isPending} onClick={() => ret.mutate()} className="border border-gold px-4 py-2 text-xs uppercase tracking-wider text-gold" data-testid="return-order-button">Request return</button>}
          </>
        )}
      </div>
    </div>
  );
}

export default function OrderConfirmation() {
  useSeo("Order Confirmation", "Your ShopyTide order.");
  const [sp] = useSearchParams();
  const number = sp.get("order") ?? "";
  const key = sp.get("key") ?? "";
  const payment = sp.get("payment");
  const qc = useQueryClient();
  const [retrying, setRetrying] = useState(false);
  const { data: o, isLoading, isError, refetch } = useQuery({ queryKey: ["order", number], queryFn: () => apiGet<Order>(`/orders/${number}?key=${key}`), enabled: !!number });
  if (!number) return <div className="py-32 text-center"><p className="font-serif text-3xl">No order to show</p><Link to="/track-order" className="mt-4 inline-block text-gold underline">Track an order</Link></div>;
  if (isLoading) return <div className="mx-auto my-20 h-96 max-w-3xl animate-pulse bg-panel" />;
  if (isError || !o) return <div className="py-32 text-center" data-testid="order-not-found"><p className="font-serif text-3xl">Order not found</p></div>;
  const pending = o.status === "Payment Pending";
  const retry = async () => {
    setRetrying(true);
    try {
      const r = await payOrder(o.order_number, key);
      if (r === "paid") toast.success("Payment confirmed"); else if (r !== "redirect") toast.error("Payment was not completed");
      await refetch(); qc.invalidateQueries({ queryKey: ["me"] });
    } catch (e) { toast.error(errMsg(e)); } finally { setRetrying(false); }
  };
  return (
    <div className="mx-auto max-w-3xl px-5 py-14" data-testid="order-confirmation-page">
      <div className="mb-10 text-center">
        {pending ? (payment === "failed" || payment === "dismissed" ? <XCircle className="mx-auto size-14 text-red-400" /> : <Clock className="mx-auto size-14 text-amber-400" />) : <CheckCircle2 className="mx-auto size-14 text-gold" />}
        <h1 className="mt-4 font-serif text-4xl" data-testid="confirmation-heading">{pending ? (payment === "failed" || payment === "dismissed" ? "Payment not completed" : "Awaiting payment") : o.status === "Cancelled" ? "Order cancelled" : "Thank you for your order!"}</h1>
        <p className="mt-2 text-sm text-[#A3A3A3]">{pending ? "Your order is saved. Complete the payment to confirm it — you will never be charged twice." : o.payment_method === "cod" ? "Your Cash on Delivery order is confirmed. Please keep the exact amount ready at delivery." : "Your payment was verified and your order is confirmed."}</p>
        {pending && <button type="button" onClick={retry} disabled={retrying} className="mt-6 bg-gold px-8 py-3 text-xs font-semibold uppercase tracking-wider text-[#111]" data-testid="retry-payment-button">{retrying ? "Opening…" : `Retry payment · ${inr(o.total)}`}</button>}
      </div>
      <div className="border border-line bg-panel p-6"><OrderView o={o} keyParam={key} onChange={() => refetch()} /></div>
      <p className="mt-6 text-center text-xs text-[#777]">Save your order number <b className="font-mono text-gold">{o.order_number}</b> to track it anytime on <Link to="/track-order" className="text-gold underline">Track My Order</Link>.</p>
    </div>
  );
}

export function TrackOrder() {
  useSeo("Track My Order", "Track your ShopyTide order status with your order number and email or mobile.");
  const [num, setNum] = useState("");
  const [contact, setContact] = useState("");
  const track = useMutation({ mutationFn: () => apiPost<TrackResult>("/track", { order_number: num, contact }) });
  return (
    <div className="mx-auto max-w-2xl px-5 py-16" data-testid="track-order-page">
      <h1 className="font-serif text-4xl">Track My Order</h1>
      <p className="mt-2 text-sm text-[#A3A3A3]">Enter your order number and the email or mobile number used at checkout.</p>
      <form className="mt-8 grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); if (num && contact) track.mutate(); }}>
        <input value={num} onChange={(e) => setNum(e.target.value.toUpperCase())} placeholder="Order number e.g. ST2501..." className="border border-[#333] bg-transparent px-3 py-3 font-mono text-sm" data-testid="track-order-number" />
        <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Email or mobile" className="border border-[#333] bg-transparent px-3 py-3 text-sm" data-testid="track-order-contact" />
        <button className="bg-gold px-6 text-xs font-semibold uppercase tracking-wider text-[#111]" data-testid="track-order-submit">{track.isPending ? "…" : "Track"}</button>
      </form>
      {track.isError && <p className="mt-4 text-sm text-red-400" data-testid="track-order-error">{errMsg(track.error)}</p>}
      {track.data && (
        <div className="mt-8 space-y-5 border border-line bg-panel p-6" data-testid="track-order-result">
          <div className="flex justify-between"><span className="font-mono text-gold">#{track.data.order_number}</span><span className="text-xs uppercase tracking-wider text-gold" data-testid="track-order-status">{track.data.status}</span></div>
          <Timeline status={track.data.status} history={track.data.history} />
          {track.data.tracking?.tracking_id ? <p className="text-sm">Courier: {track.data.tracking.partner} · Tracking ID <span className="font-mono">{track.data.tracking.tracking_id}</span></p> : <p className="text-xs text-[#777]">Courier details will appear here once your order ships.</p>}
          <p className="text-sm text-[#A3A3A3]">Estimated delivery: {track.data.estimated_delivery} · Total {inr(track.data.total)}</p>
        </div>
      )}
    </div>
  );
}
