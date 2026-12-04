import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Lock } from "lucide-react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSite } from "@/components/layout/Shell";
import { Summary, toItems, useQuote } from "@/pages/Cart";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { inr, newKey, PHONE_RE, PIN_RE, STATES, useSeo } from "@/lib/format";
import { payOrder } from "@/lib/pay";
import { useShop } from "@/lib/store";
import type { Address, Order, PaymentsConfig } from "@/lib/types";
import { cn } from "@/lib/utils";

const EMPTY: Address = { id: "", full_name: "", phone: "", house: "", street: "", landmark: "", city: "", state: "", pincode: "", country: "India", is_default: false };
const STEPS = ["Contact", "Address", "Shipping", "Payment", "Review"];

function Field({ label, id, value, onChange, error, ...rest }: { label: string; id: string; value: string; onChange: (v: string) => void; error?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] uppercase tracking-[0.15em] text-[#A3A3A3]">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className={cn("w-full border bg-transparent px-3 py-2.5 text-sm text-white outline-none focus:border-gold", error ? "border-red-500" : "border-[#333]")} data-testid={`checkout-${id}`} {...rest} />
      {error && <span className="mt-1 block text-xs text-red-400" data-testid={`checkout-${id}-error`}>{error}</span>}
    </label>
  );
}

export default function Checkout() {
  useSeo("Secure Checkout", "Complete your ShopyTide order.");
  const { bag, clearBag, me } = useShop();
  const navigate = useNavigate();
  const { data: site } = useSite();
  const { data: pay } = useQuery({ queryKey: ["payments-config"], queryFn: () => apiGet<PaymentsConfig>("/payments/config") });
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState("");
  const [addr, setAddr] = useState<Address>(EMPTY);
  const [ship, setShip] = useState("standard");
  const [method, setMethod] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const idem = useRef(newKey());
  const coupon = localStorage.getItem("st_coupon") ?? "";
  useEffect(() => {
    if (!me) return;
    setEmail((e) => e || me.email);
    const def = me.addresses.find((a) => a.is_default) ?? me.addresses[0];
    setAddr((a) => (a.full_name ? a : def ? def : { ...a, full_name: me.name, phone: me.phone }));
  }, [me]);
  const { data: q } = useQuote(bag, { coupon_code: coupon, pincode: PIN_RE.test(addr.pincode) ? addr.pincode : "", payment_method: method, shipping_method: ship });
  // Any change to what is being bought means a fresh idempotency key (a new order), never a reused one.
  const cartSig = useMemo(() => JSON.stringify([toItems(bag), coupon, ship, method, addr, email]), [bag, coupon, ship, method, addr, email]);
  useEffect(() => { idem.current = newKey(); }, [cartSig]);

  if (!bag.length) return <div className="py-32 text-center" data-testid="checkout-empty"><p className="font-serif text-3xl">Your bag is empty</p><Link to="/shop" className="mt-4 inline-block text-gold underline">Continue shopping</Link></div>;

  const set = (k: keyof Address) => (v: string) => setAddr((a) => ({ ...a, [k]: v }));
  const validate = (s: number) => {
    const e: Record<string, string> = {};
    if (s >= 0) {
      if (!/^\S+@\S+\.\S+$/.test(email)) e.email = "Enter a valid email address";
      if (addr.full_name.trim().length < 2) e.full_name = "Enter your full name";
      if (!PHONE_RE.test(addr.phone.replace(/\s/g, ""))) e.phone = "Enter a valid 10-digit Indian mobile number";
    }
    if (s >= 1) {
      if (!addr.house.trim()) e.house = "Required";
      if (addr.street.trim().length < 2) e.street = "Required";
      if (addr.city.trim().length < 2) e.city = "Required";
      if (!addr.state) e.state = "Select your state";
      if (!PIN_RE.test(addr.pincode)) e.pincode = "Enter a valid 6-digit PIN code";
    }
    if (s >= 3 && !method) e.method = "Choose a payment method";
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const next = () => { if (validate(step)) setStep((s) => Math.min(4, s + 1)); };
  const sh = site?.shipping;

  const methods = [
    { id: "razorpay", label: "Razorpay", desc: "UPI, cards, net banking & wallets", ok: pay?.razorpay.enabled && pay.razorpay.configured, mode: pay?.razorpay.mode },
    { id: "paytm", label: "Paytm", desc: "Paytm UPI, wallet, cards & net banking", ok: pay?.paytm.enabled && pay.paytm.configured, mode: pay?.paytm.mode },
    { id: "cod", label: "Cash on Delivery", desc: q && !q.cod_available ? q.cod_reason : `Pay when your order arrives${pay?.cod.fee ? ` · ${inr(pay.cod.fee)} COD fee` : ""}`, ok: pay?.cod.enabled && (q?.cod_available ?? true) },
  ];

  const place = async () => {
    if (!validate(3) || busy) return;
    setBusy(true);
    try {
      const order = await apiPost<Order>("/orders", { items: toItems(bag), email, address: { ...addr, phone: addr.phone.replace(/\s/g, "") }, shipping_method: ship, payment_method: method, coupon_code: coupon, idempotency_key: idem.current });
      clearBag();
      localStorage.removeItem("st_coupon");
      const url = `/order-confirmation?order=${order.order_number}&key=${order.access_key}`;
      if (method === "cod") return navigate(url);
      const result = await payOrder(order.order_number, order.access_key).catch((e) => { toast.error(errMsg(e)); return "failed" as const; });
      if (result !== "redirect") navigate(`${url}&payment=${result}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-10 lg:px-12" data-testid="checkout-page">
      <h1 className="mb-2 font-serif text-4xl">Checkout</h1>
      <p className="mb-8 flex items-center gap-2 text-xs text-[#A3A3A3]"><Lock className="size-3 text-gold" /> Secure checkout · Guest checkout available{!me && <> · <Link to="/sign-in" className="text-gold underline">Sign in</Link> for faster checkout</>}</p>
      <ol className="mb-8 flex gap-2 overflow-x-auto scrollbar-none" data-testid="checkout-stepper">
        {STEPS.map((s, i) => (
          <li key={s} className={cn("flex shrink-0 items-center gap-2 border px-3 py-2 text-xs uppercase tracking-wider", i === step ? "border-gold text-gold" : i < step ? "border-[#333] text-white" : "border-[#222] text-[#555]")}>
            <span className={cn("grid size-5 place-items-center rounded-full text-[10px]", i < step ? "bg-gold text-[#111]" : "border border-current")}>{i < step ? <Check className="size-3" /> : i + 1}</span>{s}
          </li>
        ))}
      </ol>
      <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {STEPS.map((s, i) => (
            <section key={s} className={cn("border bg-panel", i === step ? "border-gold/50" : "border-line")} data-testid={`checkout-step-${i}`}>
              <button type="button" disabled={i > step} onClick={() => setStep(i)} className="flex w-full items-center justify-between p-5 text-left">
                <span className="font-serif text-xl">{i + 1}. {s === "Contact" ? "Customer information" : s === "Address" ? "Delivery address" : s === "Shipping" ? "Shipping method" : s === "Payment" ? "Payment method" : "Review & place order"}</span>
                {i < step && <span className="text-xs text-gold">Edit</span>}
              </button>
              {i === step && (
                <div className="space-y-4 border-t border-line p-5">
                  {i === 0 && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Email" id="email" type="email" value={email} onChange={setEmail} error={errors.email} autoComplete="email" />
                      <Field label="Mobile number" id="phone" value={addr.phone} onChange={set("phone")} error={errors.phone} inputMode="tel" placeholder="10-digit mobile" autoComplete="tel" />
                      <div className="sm:col-span-2"><Field label="Full name" id="full_name" value={addr.full_name} onChange={set("full_name")} error={errors.full_name} autoComplete="name" /></div>
                    </div>
                  )}
                  {i === 1 && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {me && me.addresses.length > 0 && (
                        <div className="flex flex-wrap gap-2 sm:col-span-2">
                          {me.addresses.map((a) => <button key={a.id} type="button" onClick={() => setAddr(a)} className={cn("border px-3 py-2 text-left text-xs", addr.id === a.id ? "border-gold text-gold" : "border-[#333]")} data-testid={`saved-address-${a.id}`}>{a.full_name}, {a.city} {a.pincode}</button>)}
                        </div>
                      )}
                      <Field label="House / flat / apartment no." id="house" value={addr.house} onChange={set("house")} error={errors.house} />
                      <Field label="Street / area" id="street" value={addr.street} onChange={set("street")} error={errors.street} />
                      <Field label="Landmark (optional)" id="landmark" value={addr.landmark} onChange={set("landmark")} />
                      <Field label="City" id="city" value={addr.city} onChange={set("city")} error={errors.city} />
                      <label className="block">
                        <span className="mb-1 block text-[11px] uppercase tracking-[0.15em] text-[#A3A3A3]">State</span>
                        <Select value={addr.state} onValueChange={set("state")}>
                          <SelectTrigger className={cn("w-full rounded-none", errors.state ? "border-red-500" : "border-[#333]")} data-testid="checkout-state"><SelectValue>{(v) => (v as string) || "Select state"}</SelectValue></SelectTrigger>
                          <SelectContent>{STATES.map((st) => <SelectItem key={st} value={st}>{st}</SelectItem>)}</SelectContent>
                        </Select>
                        {errors.state && <span className="mt-1 block text-xs text-red-400">{errors.state}</span>}
                      </label>
                      <Field label="PIN code" id="pincode" value={addr.pincode} onChange={(v) => set("pincode")(v.replace(/\D/g, "").slice(0, 6))} error={errors.pincode} inputMode="numeric" />
                      <Field label="Country" id="country" value="India" onChange={() => {}} readOnly />
                    </div>
                  )}
                  {i === 2 && (
                    <div className="grid gap-3">
                      {[{ id: "standard", t: "Standard delivery", d: `${sh?.min_days ?? 4}–${sh?.max_days ?? 8} business days`, p: (q?.subtotal ?? 0) - (q?.discount ?? 0) >= (sh?.free_threshold ?? 999) ? "Free" : inr(sh?.flat_rate ?? 79) },
                        ...(sh?.express_enabled ? [{ id: "express", t: "Express delivery", d: `${sh.express_min_days}–${sh.express_max_days} business days`, p: inr(sh.express_rate) }] : [])].map((o) => (
                        <button key={o.id} type="button" onClick={() => setShip(o.id)} className={cn("flex items-center justify-between border p-4 text-left", ship === o.id ? "border-gold" : "border-[#333]")} data-testid={`shipping-option-${o.id}`}>
                          <span><span className="block text-sm text-white">{o.t}</span><span className="text-xs text-[#A3A3A3]">{o.d}</span></span><span className="font-mono text-sm">{o.p}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {i === 3 && (
                    <div className="grid gap-3">
                      {methods.map((m) => (
                        <button key={m.id} type="button" disabled={!m.ok} onClick={() => setMethod(m.id)} className={cn("flex items-center justify-between border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50", method === m.id ? "border-gold" : "border-[#333]")} data-testid={`payment-option-${m.id}`}>
                          <span><span className="block text-sm text-white">{m.label}{m.ok && m.mode === "test" && <span className="ml-2 border border-amber-500/50 px-1.5 text-[10px] uppercase text-amber-400">Test mode</span>}</span>
                            <span className="text-xs text-[#A3A3A3]">{m.id !== "cod" && !m.ok ? "Not configured yet — coming soon" : m.desc}</span></span>
                          <span className={cn("size-4 rounded-full border", method === m.id ? "border-gold bg-gold" : "border-[#555]")} />
                        </button>
                      ))}
                      {errors.method && <p className="text-xs text-red-400">{errors.method}</p>}
                    </div>
                  )}
                  {i === 4 && (
                    <div className="space-y-4 text-sm" data-testid="checkout-review">
                      <ul className="divide-y divide-line">{(q?.lines ?? []).map((l) => (
                        <li key={l.product_id + l.size + l.color} className="flex items-center gap-3 py-3"><img src={l.image} alt="" className="h-16 w-12 object-cover" /><span className="flex-1">{l.name}<span className="block text-xs text-[#A3A3A3]">{[l.size, l.color, `Qty ${l.quantity}`].filter(Boolean).join(" · ")}</span></span><span className="font-mono">{inr(l.line_total)}</span></li>
                      ))}</ul>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div><p className="text-[11px] uppercase tracking-wider text-[#777]">Deliver to</p><p className="mt-1">{addr.full_name} · {addr.phone}<br />{addr.house}, {addr.street}{addr.landmark && `, ${addr.landmark}`}<br />{addr.city}, {addr.state} {addr.pincode}</p></div>
                        <div><p className="text-[11px] uppercase tracking-wider text-[#777]">Payment</p><p className="mt-1">{methods.find((m) => m.id === method)?.label}</p><p className="mt-2 text-[11px] uppercase tracking-wider text-[#777]">Email</p><p>{email}</p></div>
                      </div>
                    </div>
                  )}
                  <div className="flex justify-end">
                    {i < 4 ? <button type="button" onClick={next} className="bg-gold px-8 py-3 text-xs font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft" data-testid={`checkout-continue-${i}`}>Continue</button>
                      : <button type="button" onClick={place} disabled={busy || !!q?.errors.length} className="bg-gold px-8 py-3.5 text-xs font-semibold uppercase tracking-wider text-[#111] hover:bg-gold-soft disabled:opacity-50" data-testid="place-order-button">
                        {busy ? "Processing…" : method === "cod" ? `Place order · ${inr(q?.total ?? 0)}` : `Pay ${inr(q?.total ?? 0)}`}</button>}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
        <div className="lg:sticky lg:top-28 lg:self-start"><Summary q={q} /></div>
      </div>
    </div>
  );
}
