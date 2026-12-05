"""Settings + server-side pricing. Every amount the customer pays is computed here."""
import re
from copy import deepcopy
from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException

from lib.db import db

ORDER_STATUSES = ["Pending", "Payment Pending", "Confirmed", "Processing", "Packed", "Shipped",
                  "Out for Delivery", "Delivered", "Cancelled", "Return Requested", "Return Approved",
                  "Returned", "Refund Initiated", "Refunded"]
CANCELLABLE = {"Pending", "Payment Pending", "Confirmed", "Processing"}

POLICY_SLUGS = ["about", "privacy-policy", "terms-and-conditions", "shipping-policy", "return-refund-policy",
                "cancellation-policy", "payment-policy", "disclaimer"]

DEFAULT_SETTINGS: dict = {
    "id": "site",
    "announcements": ["Welcome to ShopyTide — Ride the Wave of Style!", "Discover the latest trends, added every week",
                      "Special offers on selected collections", "Free shipping on orders above ₹999"],
    "social": {"instagram": "", "facebook": "", "youtube": "", "x": "", "pinterest": ""},
    "whatsapp_number": "",
    "business": {"name": "ShopyTide", "legal_name": "[Registered business name]", "email": "[support email]",
                 "phone": "[support phone]", "address": "[Registered business address]", "gstin": "[GSTIN]",
                 "grievance_officer": "[Grievance officer name & contact]"},
    "shipping": {"flat_rate": 79, "free_threshold": 999, "express_rate": 149, "express_enabled": True,
                 "min_days": 4, "max_days": 8, "express_min_days": 2, "express_max_days": 4,
                 "blocked_pincodes": [], "partners": ["Shiprocket", "Delhivery"]},
    "cod": {"enabled": True, "fee": 49, "max_order_value": 5000, "min_order_value": 0, "blocked_pincodes": []},
    "payments": {"razorpay_enabled": True, "paytm_enabled": True, "mode": "test"},
    "offer": {"active": True, "eyebrow": "Limited-time offer", "title": "The Monsoon Edit Sale",
              "subtitle": "Use code TIDE10 for 10% off on orders above ₹1,499.", "code": "TIDE10",
              "ends_at": "", "link": "/sale"},
    "hero": {"headline": "RIDE THE WAVE OF STYLE!",
             "subtext": "Discover your style. Explore endless possibilities. Shop the latest trends with ShopyTide."},
    "newsletter": {"headline": "Stay Ahead of the Trends.",
                   "subtext": "New drops, style notes and members-only offers. No spam, unsubscribe anytime."},
    "tracking": {"ga4_id": "", "meta_pixel_id": "", "gsc_verification": "", "google_ads_id": ""},
    "faqs": [
        {"q": "How do I track my order?", "a": "Use the Track My Order page with your order number and the email or mobile number used at checkout. Signed-in customers can also see live status under My Orders."},
        {"q": "Which payment methods do you accept?", "a": "UPI, cards, net banking and wallets through Razorpay or Paytm (when enabled), and Cash on Delivery on eligible orders and PIN codes."},
        {"q": "How long does delivery take?", "a": "Most orders are delivered within 4–8 business days depending on your PIN code. You will see an estimate on the product page and at checkout."},
        {"q": "Can I cancel my order?", "a": "Yes — orders can be cancelled from My Orders until they are packed. Prepaid cancellations are refunded to the original payment method."},
        {"q": "How do returns work?", "a": "Eligible delivered items can be returned by raising a return request from My Orders within the return window stated in our Return & Refund Policy."},
        {"q": "Is Cash on Delivery available?", "a": "COD is available on eligible orders up to the configured order value and on serviceable PIN codes. A small COD handling fee may apply."},
    ],
    "policies": {},
}


async def get_settings() -> dict:
    doc = await db.settings.find_one({"id": "site"}, {"_id": 0}) or {}
    merged = deepcopy(DEFAULT_SETTINGS)
    for k, v in doc.items():
        if v is None or (v == "" and k in merged):  # empty sheet cell = use default
            continue
        if isinstance(v, dict) and isinstance(merged.get(k), dict):
            merged[k] = {**merged[k], **v}
        else:
            merged[k] = v
    return merged


PIN_RE = re.compile(r"^[1-9][0-9]{5}$")
PHONE_RE = re.compile(r"^(?:\+91[\-\s]?)?[6-9]\d{9}$")


def valid_pin(pin: str) -> bool:
    return bool(PIN_RE.match(pin or ""))


def valid_phone(phone: str) -> bool:
    return bool(PHONE_RE.match((phone or "").replace(" ", "")))


def now() -> datetime:
    return datetime.now(timezone.utc)


def aware(dt):
    if isinstance(dt, datetime) and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def find_coupon(code: str) -> Optional[dict]:
    if not code:
        return None
    return await db.coupons.find_one({"code": code.strip().upper()}, {"_id": 0})


async def price_cart(items: list[dict], coupon_code: str = "", pincode: str = "", payment_method: str = "",
                     shipping_method: str = "standard") -> dict:
    s = await get_settings()
    lines, errors = [], []
    subtotal, tax_full = 0.0, 0.0
    ids = list({i["product_id"] for i in items})
    products = {p["id"]: p async for p in db.products.find({"id": {"$in": ids}, "archived": {"$ne": True}}, {"_id": 0})}
    for it in items:
        p = products.get(it["product_id"])
        qty = max(1, min(int(it.get("quantity", 1)), 10))
        if not p:
            errors.append("A product in your bag is no longer available.")
            continue
        size, color = it.get("size") or "", it.get("color") or ""
        if p.get("sizes") and size not in p["sizes"]:
            errors.append(f"Select a valid size for {p['name']}.")
        if p.get("colors") and color and color not in [c["name"] for c in p["colors"]]:
            errors.append(f"Select a valid colour for {p['name']}.")
        if p.get("stock", 0) < qty:
            errors.append(f"Only {p.get('stock', 0)} left of {p['name']}.")
        line = p["price"] * qty
        rate = p.get("gst_rate", 12)
        tax_full += line * rate / (100 + rate)
        subtotal += line
        lines.append({"product_id": p["id"], "slug": p["slug"], "name": p["name"], "image": p["images"][0] if p["images"] else "",
                      "sku": p["sku"], "size": size, "color": color, "quantity": qty, "unit_price": p["price"],
                      "mrp": p["mrp"], "line_total": line, "gst_rate": rate, "supplier_id": p.get("supplier_id", ""),
                      "stock": p.get("stock", 0)})
    discount, coupon_msg, free_ship, applied = 0.0, "", False, ""
    if coupon_code:
        c = await find_coupon(coupon_code)
        expires = aware(c.get("expires_at")) if c else None
        if not c or not c.get("active", True):
            coupon_msg = "This coupon code is not valid."
        elif expires and expires < now():
            coupon_msg = "This coupon has expired."
        elif c.get("usage_limit") and c.get("used_count", 0) >= c["usage_limit"]:
            coupon_msg = "This coupon has reached its usage limit."
        elif subtotal < c.get("min_cart", 0):
            coupon_msg = f"Add items worth ₹{int(c['min_cart'] - subtotal):,} more to use {c['code']}."
        else:
            applied = c["code"]
            if c["type"] == "percent":
                discount = subtotal * c["value"] / 100
                if c.get("max_discount"):
                    discount = min(discount, c["max_discount"])
            elif c["type"] == "fixed":
                discount = min(c["value"], subtotal)
            free_ship = bool(c.get("free_shipping")) or c["type"] == "free_shipping"
            coupon_msg = f"{c['code']} applied."
    discount = round(discount, 2)
    after = subtotal - discount
    sh = s["shipping"]
    express = shipping_method == "express" and sh.get("express_enabled")
    shipping = 0.0 if not lines else (sh["express_rate"] if express else (0.0 if (after >= sh["free_threshold"] or free_ship) else sh["flat_rate"]))
    if free_ship and express:
        shipping = max(0.0, sh["express_rate"] - sh["flat_rate"])
    cod = s["cod"]
    cod_ok, cod_reason = True, ""
    if not cod.get("enabled"):
        cod_ok, cod_reason = False, "Cash on Delivery is currently unavailable."
    elif after + shipping > cod.get("max_order_value", 10**9):
        cod_ok, cod_reason = False, f"COD is available on orders up to ₹{cod['max_order_value']:,}."
    elif after < cod.get("min_order_value", 0):
        cod_ok, cod_reason = False, f"COD needs a minimum order of ₹{cod['min_order_value']:,}."
    elif pincode and pincode in cod.get("blocked_pincodes", []):
        cod_ok, cod_reason = False, "COD is not available for this PIN code."
    cod_fee = float(cod.get("fee", 0)) if payment_method == "cod" and lines else 0.0
    tax = round(tax_full * (after / subtotal), 2) if subtotal else 0.0
    total = round(after + shipping + cod_fee, 2)
    return {"lines": lines, "errors": errors, "subtotal": round(subtotal, 2), "discount": discount,
            "coupon_code": applied, "coupon_message": coupon_msg, "shipping": shipping, "cod_fee": cod_fee,
            "tax_included": tax, "total": total, "cod_available": cod_ok, "cod_reason": cod_reason,
            "free_shipping_threshold": sh["free_threshold"]}


def require(cond: bool, msg: str, code: int = 400):
    if not cond:
        raise HTTPException(status_code=code, detail=msg)
