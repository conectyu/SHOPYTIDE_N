import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { SignIn, SignUp } from "@clerk/react";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSite } from "@/components/layout/Shell";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { PHONE_RE, useSeo } from "@/lib/format";
import { useAuthEnabled } from "@/components/auth/ClerkAuthProvider";

const TITLES: Record<string, string> = { about: "About ShopyTide", "privacy-policy": "Privacy Policy", "terms-and-conditions": "Terms & Conditions", "shipping-policy": "Shipping & Delivery Policy",
  "return-refund-policy": "Return & Refund Policy", "cancellation-policy": "Cancellation Policy", "payment-policy": "Payment Policy", disclaimer: "Disclaimer" };

/** Minimal, safe markdown: ## headings, - bullets, paragraphs. Text is rendered as React text (escaped). */
export function Markdownish({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="prose-st">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (b.startsWith("## ")) return <div key={i}><h2>{lines[0].slice(3)}</h2>{lines.slice(1).length > 0 && <Markdownish text={lines.slice(1).join("\n")} />}</div>;
        if (lines.every((l) => l.startsWith("- "))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul>;
        return <p key={i}>{lines.join(" ")}</p>;
      })}
    </div>
  );
}

export function Policy() {
  const slug = useLocation().pathname.slice(1);
  const title = TITLES[slug] ?? "Policy";
  useSeo(title, `${title} for ShopyTide, an Indian online fashion and lifestyle store.`);
  const { data, isLoading } = useQuery({ queryKey: ["policy", slug], queryFn: () => apiGet<{ content: string }>(`/policies/${slug}`) });
  return (
    <div className="mx-auto max-w-3xl px-5 py-16" data-testid={`policy-page-${slug}`}>
      <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold">ShopyTide</p>
      <h1 className="mt-2 font-serif text-4xl sm:text-5xl">{title}</h1>
      <div className="mt-8">{isLoading ? <div className="h-96 animate-pulse bg-panel" /> : <Markdownish text={data?.content ?? ""} />}</div>
    </div>
  );
}

export function Faq() {
  useSeo("FAQs", "Answers to common questions about orders, payments, delivery and returns at ShopyTide.");
  const { data } = useSite();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mx-auto max-w-3xl px-5 py-16" data-testid="faq-page">
      <h1 className="font-serif text-5xl">Frequently Asked Questions</h1>
      <div className="mt-10 divide-y divide-line border-y border-line">
        {(data?.faqs ?? []).map((f, i) => (
          <div key={i}>
            <button type="button" onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between py-5 text-left font-medium text-white hover:text-gold" data-testid={`faq-item-${i}`}>{f.q}<span className="text-gold">{open === i ? "−" : "+"}</span></button>
            {open === i && <p className="pb-5 text-sm leading-relaxed text-[#ccc]">{f.a}</p>}
          </div>
        ))}
      </div>
      <p className="mt-8 text-sm text-[#A3A3A3]">Still need help? <Link to="/contact" className="text-gold underline">Contact support</Link></p>
    </div>
  );
}

const CATS = ["Order-related", "Payment-related", "Delivery-related", "Return/refund", "Product-related", "Other"];

export function Contact() {
  useSeo("Contact Us & Customer Support", "Raise a support ticket with ShopyTide for orders, payments, delivery or returns.");
  const { data: site } = useSite();
  const [f, setF] = useState({ name: "", email: "", phone: "", order_number: "", category: "", message: "" });
  const send = useMutation({ mutationFn: () => apiPost<{ ticket_id: string }>("/support", f), onError: (e) => toast.error(errMsg(e)) });
  const [tk, setTk] = useState({ id: "", email: "" });
  const status = useMutation({ mutationFn: () => apiGet<{ ticket_id: string; status: string }>(`/support/${tk.id}?email=${encodeURIComponent(tk.email)}`) });
  const input = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className="mb-1 block text-[11px] uppercase tracking-[0.15em] text-[#A3A3A3]">{label}</span>
      <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="w-full border border-[#333] bg-transparent px-3 py-2.5 text-sm outline-none focus:border-gold" data-testid={`support-${k}`} {...props} /></label>
  );
  const b = site?.business ?? {};
  const wa = (site?.whatsapp_number ?? "").replace(/\D/g, "");
  return (
    <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-16 lg:grid-cols-[1fr_360px]" data-testid="contact-page">
      <div>
        <h1 className="font-serif text-5xl">Customer Support</h1>
        <p className="mt-2 text-sm text-[#A3A3A3]">Tell us how we can help. You'll get a ticket ID to follow up.</p>
        {send.data ? (
          <div className="mt-8 border border-gold/50 bg-panel p-6" data-testid="support-success"><p className="font-serif text-2xl">Ticket created</p><p className="mt-2 text-sm">Your ticket ID is <b className="font-mono text-gold" data-testid="support-ticket-id">{send.data.ticket_id}</b>. Our team will get back to you by email.</p></div>
        ) : (
          <form className="mt-8 grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
            e.preventDefault();
            if (f.phone && !PHONE_RE.test(f.phone)) return toast.error("Enter a valid 10-digit mobile number");
            if (!f.category) return toast.error("Choose a query category");
            if (f.message.trim().length < 10) return toast.error("Please describe your query (10+ characters)");
            send.mutate();
          }}>
            {input("name", "Name", { required: true })}{input("email", "Email", { type: "email", required: true })}
            {input("phone", "Mobile (optional)", { inputMode: "tel" })}{input("order_number", "Order ID (optional)")}
            <label className="block sm:col-span-2"><span className="mb-1 block text-[11px] uppercase tracking-[0.15em] text-[#A3A3A3]">Query category</span>
              <Select value={f.category} onValueChange={(v: string) => setF({ ...f, category: v })}>
                <SelectTrigger className="w-full rounded-none border-[#333]" data-testid="support-category"><SelectValue>{(v) => (v as string) || "Select a category"}</SelectValue></SelectTrigger>
                <SelectContent>{CATS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-[11px] uppercase tracking-[0.15em] text-[#A3A3A3]">Message</span>
              <textarea value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} rows={5} className="w-full border border-[#333] bg-transparent px-3 py-2.5 text-sm outline-none focus:border-gold" data-testid="support-message" /></label>
            <button disabled={send.isPending} className="bg-gold py-3.5 text-xs font-semibold uppercase tracking-wider text-[#111] sm:col-span-2" data-testid="support-submit">{send.isPending ? "Sending…" : "Submit ticket"}</button>
          </form>
        )}
      </div>
      <aside className="space-y-6">
        <div className="space-y-3 border border-line bg-panel p-6 text-sm">
          <h2 className="font-serif text-xl">Reach us</h2>
          <p className="flex items-center gap-2 text-[#ccc]"><Mail className="size-4 text-gold" /> {b.email}</p>
          <p className="flex items-center gap-2 text-[#ccc]"><Phone className="size-4 text-gold" /> {b.phone}</p>
          <p className="text-[#A3A3A3]">{b.address}</p>
          {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-emerald-400" data-testid="contact-whatsapp"><MessageCircle className="size-4" /> Chat on WhatsApp</a>}
        </div>
        <form className="space-y-3 border border-line p-6" onSubmit={(e) => { e.preventDefault(); status.mutate(); }}>
          <h2 className="font-serif text-xl">Check ticket status</h2>
          <input value={tk.id} onChange={(e) => setTk({ ...tk, id: e.target.value })} placeholder="TKT-XXXXXX" className="w-full border border-[#333] bg-transparent px-3 py-2 font-mono text-sm" data-testid="ticket-status-id" />
          <input value={tk.email} onChange={(e) => setTk({ ...tk, email: e.target.value })} placeholder="Email used" className="w-full border border-[#333] bg-transparent px-3 py-2 text-sm" data-testid="ticket-status-email" />
          <button className="w-full border border-gold py-2 text-xs uppercase text-gold" data-testid="ticket-status-submit">Check</button>
          {status.data && <p className="text-sm" data-testid="ticket-status-result">Status: <b className="text-gold">{status.data.status}</b></p>}
          {status.isError && <p className="text-sm text-red-400">Ticket not found.</p>}
        </form>
      </aside>
    </div>
  );
}

export function SignInPage() {
  const authEnabled = useAuthEnabled();
  useSeo("Sign in", "Sign in to your ShopyTide account.");
  return <div className="flex min-h-[70vh] items-center justify-center px-4 py-12" data-testid="sign-in-page">{authEnabled ? <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /> : <p className="max-w-md text-center text-[#A3A3A3]">Account sign-in is currently unavailable. You can still browse and place orders as a guest.</p>}</div>;
}
export function SignUpPage() {
  const authEnabled = useAuthEnabled();
  useSeo("Create account", "Create your ShopyTide account.");
  return <div className="flex min-h-[70vh] items-center justify-center px-4 py-12" data-testid="sign-up-page">{authEnabled ? <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /> : <p className="max-w-md text-center text-[#A3A3A3]">Account creation is currently unavailable. You can still browse and place orders as a guest.</p>}</div>;
}
export function NotFound() {
  useSeo("Page not found", "This page does not exist.");
  return <div className="py-32 text-center" data-testid="not-found-page"><p className="font-serif text-6xl text-gold">404</p><p className="mt-3 text-[#A3A3A3]">This page drifted away with the tide.</p><Link to="/" className="mt-6 inline-block bg-gold px-6 py-3 text-xs font-semibold uppercase text-[#111]">Back home</Link></div>;
}
