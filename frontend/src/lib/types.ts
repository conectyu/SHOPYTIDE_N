// Hand-written mirrors of backend/models/shop.py — keep in sync.
export interface Color { name: string; hex: string }

export interface Product {
  id: string; name: string; slug: string; category: string; subcategory: string; brand: string;
  description: string; highlights: string[]; price: number; mrp: number; discount_pct: number; sku: string;
  images: string[]; sizes: string[]; colors: Color[]; stock: number; weight_g: number; dimensions: string;
  shipping_info: string; tags: string[]; seo_title: string; seo_description: string; gst_rate: number;
  featured: boolean; new_arrival: boolean; best_seller: boolean; trending: boolean; archived: boolean;
  popularity: number; rating_avg: number; rating_count: number; supplier_id: string; supplier_sku: string;
  supplier_price: number; is_demo: boolean; created_at?: string | null;
}

export interface Facets {
  sizes: string[]; colors: Color[]; brands: string[]; subcategories: string[]; price_max: number;
}

export interface ProductList { items: Product[]; total: number; page: number; pages: number; facets: Facets }

export interface Category { slug: string; name: string; description: string; image: string; subcategories: string[]; sort: number }

export interface Review {
  id: string; product_id: string; product_name: string; product_slug: string; author: string; rating: number;
  title: string; body: string; verified: boolean; created_at: string;
}

export interface ProductDetail { product: Product; similar: Product[]; together: Product[]; reviews: Review[] }

export interface CartItem { product_id: string; quantity: number; size: string; color: string }

export interface QuoteLine extends CartItem {
  slug: string; name: string; image: string; sku: string; unit_price: number; mrp: number; line_total: number;
  gst_rate: number; stock?: number;
}

export interface Quote {
  lines: QuoteLine[]; errors: string[]; subtotal: number; discount: number; coupon_code: string; coupon_message: string;
  shipping: number; cod_fee: number; tax_included: number; total: number; cod_available: boolean; cod_reason: string;
  free_shipping_threshold: number;
}

export interface Address {
  id: string; full_name: string; phone: string; house: string; street: string; landmark: string; city: string;
  state: string; pincode: string; country: string; is_default: boolean;
}

export interface HistoryEntry { status: string; note: string; at: string }

export interface Order {
  order_number: string; access_key: string; status: string; payment_method: string; payment_status: string;
  email: string; address: Address; items: QuoteLine[]; subtotal: number; discount: number; coupon_code: string;
  shipping: number; shipping_method: string; cod_fee: number; tax_included: number; total: number;
  history: HistoryEntry[]; tracking: { partner?: string; tracking_id?: string; url?: string };
  estimated_delivery: string; return_reason: string; refund: { status?: string; amount?: number };
  created_at: string;
  // admin-only extras
  phone?: string; user_id?: string | null; supplier?: Record<string, string>;
  notifications?: { kind: string; status: string; at: string }[];
}

export interface TrackResult {
  order_number: string; status: string; history: HistoryEntry[]; tracking: Order["tracking"]; estimated_delivery: string;
  payment_status: string; payment_method: string; total: number; created_at: string;
  items: { name: string; quantity: number; image: string }[];
}

export interface Faq { q: string; a: string }

export interface SiteSettings {
  announcements: string[];
  social: Record<string, string>;
  whatsapp_number: string;
  business: Record<string, string>;
  shipping: { flat_rate: number; free_threshold: number; express_rate: number; express_enabled: boolean; min_days: number;
    max_days: number; express_min_days: number; express_max_days: number; blocked_pincodes: string[]; partners: string[] };
  cod: { enabled: boolean; fee: number; max_order_value: number; min_order_value: number; blocked_pincodes: string[] };
  payments: { razorpay_enabled: boolean; paytm_enabled: boolean; mode: string };
  offer: { active: boolean; eyebrow: string; title: string; subtitle: string; code: string; ends_at: string; link: string };
  hero: { headline: string; subtext: string };
  newsletter: { headline: string; subtext: string };
  tracking: Record<string, string>;
  faqs: Faq[];
  policies: Record<string, string>;
}

export interface GatewayState { enabled: boolean; configured: boolean; mode: string }
export interface PaymentsConfig { razorpay: GatewayState; paytm: GatewayState; cod: { enabled: boolean; fee: number; max_order_value: number } }

export interface Me {
  user_id: string; email: string; name: string; phone: string; addresses: Address[]; role: "admin" | "customer";
  cart: CartItem[]; wishlist: string[];
}

export interface Suggest { products: { name: string; slug: string; price: number; image: string; category: string }[]; categories: { name: string; slug: string }[] }

export interface PinResult { serviceable: boolean; cod?: boolean; min_days?: number; max_days?: number; message: string }

export const ORDER_STATUSES = ["Pending", "Payment Pending", "Confirmed", "Processing", "Packed", "Shipped",
  "Out for Delivery", "Delivered", "Cancelled", "Return Requested", "Return Approved", "Returned", "Refund Initiated", "Refunded"];
