import { apiPost } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { Razorpay?: any; Paytm?: any }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the payment window. Check your connection and retry."));
    document.body.appendChild(s);
  });
}

interface RazorpayStart { gateway: "razorpay"; key_id: string; order_id: string; amount: number; currency: string; name: string; prefill: Record<string, string> }
interface PaytmStart { gateway: "paytm"; order_id: string; amount: string; mid: string; txn_token: string; script_url: string }

/**
 * Opens the gateway for an existing order. Resolves "paid" only after the backend verified the payment;
 * "dismissed"/"failed" leave the order in Payment Pending so the customer can retry.
 */
export async function payOrder(orderNumber: string, key: string): Promise<"paid" | "dismissed" | "failed" | "redirect"> {
  const start = await apiPost<RazorpayStart | PaytmStart>(`/orders/${orderNumber}/pay`, { key });
  if (start.gateway === "razorpay") {
    await loadScript("https://checkout.razorpay.com/v1/checkout.js");
    return new Promise((resolve) => {
      const rz = new window.Razorpay({
        key: start.key_id, amount: start.amount, currency: start.currency, order_id: start.order_id, name: "ShopyTide",
        description: `Order ${orderNumber}`, prefill: start.prefill, theme: { color: "#D4AF37" },
        handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            await apiPost(`/orders/${orderNumber}/razorpay/verify`, { key, ...resp });
            resolve("paid");
          } catch {
            resolve("failed");
          }
        },
        modal: { ondismiss: () => resolve("dismissed") },
      });
      rz.on("payment.failed", (r: { error?: { description?: string } }) => {
        apiPost(`/orders/${orderNumber}/payment-failed`, { key, gateway: "razorpay", reason: r.error?.description ?? "" }).catch(() => {});
      });
      rz.open();
    });
  }
  await loadScript(start.script_url);
  await new Promise<void>((res) => {
    if (window.Paytm?.CheckoutJS) return res();
    window.addEventListener("load", () => res(), { once: true });
    setTimeout(res, 1500);
  });
  const config = {
    root: "", flow: "DEFAULT",
    data: { orderId: start.order_id, token: start.txn_token, tokenType: "TXN_TOKEN", amount: start.amount },
    handler: { notifyMerchant: () => {} },
  };
  await window.Paytm.CheckoutJS.init(config);
  window.Paytm.CheckoutJS.invoke(); // Paytm posts to the backend callback, which redirects to the confirmation page
  return "redirect";
}
