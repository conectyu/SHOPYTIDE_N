"""Public catalogue, site content, newsletter, support, reviews and the signed-in customer's account."""
import math
import re
import secrets
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request

from lib import notify

from lib.auth import current_member
from lib.db import db
from lib.shop import get_settings, now, price_cart, valid_phone, valid_pin, POLICY_SLUGS
from models.shop import (Address, Category, ListIn, NewsletterIn, Product, ProductList, ProfileIn, QuoteIn,
                         ReviewIn, SupportIn, WishlistIn)

router = APIRouter()
GROUPS = {"essentials": ["beauty", "home-living", "travel", "lifestyle"], "gadgets": ["gadgets"],
          "accessories": ["accessories", "watches", "bags"]}
SORTS = {"newest": [("created_at", -1)], "price_asc": [("price", 1)], "price_desc": [("price", -1)],
         "discount": [("discount_pct", -1)], "popularity": [("popularity", -1)],
         "recommended": [("featured", -1), ("popularity", -1)]}


@router.get("/categories", response_model=list[Category])
async def categories():
    return await db.categories.find({}, {"_id": 0}).sort("sort", 1).to_list(50)


@router.get("/products", response_model=ProductList)
async def products(category: str = "", group: str = "", sub: str = "", q: str = "", flag: str = "", brand: str = "",
                   size: str = "", color: str = "", min_price: float = 0, max_price: float = 0, in_stock: bool = False,
                   min_discount: int = 0, sort: str = "recommended", page: int = 1, limit: int = 24, ids: str = ""):
    base: dict = {"archived": {"$ne": True}}
    if ids:
        base["id"] = {"$in": ids.split(",")[:50]}
    if group in GROUPS:
        base["category"] = {"$in": GROUPS[group]}
    if category:
        base["category"] = category
    if q:
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        base["$or"] = [{"name": rx}, {"category": rx}, {"subcategory": rx}, {"tags": rx}, {"description": rx}]
    flags = {"new": "new_arrival", "best": "best_seller", "trending": "trending", "featured": "featured"}
    if flag in flags:
        base[flags[flag]] = True
    if flag == "sale":
        base["discount_pct"] = {"$gte": 30}
    facet_docs = await db.products.find(base, {"_id": 0, "sizes": 1, "colors": 1, "price": 1, "brand": 1, "subcategory": 1}).to_list(2000)
    query = dict(base)
    if sub:
        query["subcategory"] = {"$in": sub.split(",")}
    if brand:
        query["brand"] = {"$in": brand.split(",")}
    if size:
        query["sizes"] = {"$in": size.split(",")}
    if color:
        query["colors.name"] = {"$in": color.split(",")}
    if min_price or max_price:
        query["price"] = {"$gte": min_price, **({"$lte": max_price} if max_price else {})}
    if in_stock:
        query["stock"] = {"$gt": 0}
    if min_discount:
        query["discount_pct"] = {"$gte": min_discount}
    limit = max(1, min(limit, 60))
    total = await db.products.count_documents(query)
    docs = await db.products.find(query, {"_id": 0}).sort(SORTS.get(sort, SORTS["recommended"]) + [("id", 1)]) \
        .skip((max(page, 1) - 1) * limit).limit(limit).to_list(limit)
    colors: dict[str, str] = {}
    for d in facet_docs:
        for c in d.get("colors", []):
            colors.setdefault(c["name"], c["hex"])
    facets = {
        "sizes": sorted({s for d in facet_docs for s in d.get("sizes", [])}, key=lambda x: (len(x) > 3, x)),
        "colors": [{"name": k, "hex": v} for k, v in sorted(colors.items())],
        "brands": sorted({d.get("brand", "") for d in facet_docs}),
        "subcategories": sorted({d.get("subcategory", "") for d in facet_docs}),
        "price_max": max([d["price"] for d in facet_docs], default=0),
    }
    return {"items": docs, "total": total, "page": page, "pages": max(1, math.ceil(total / limit)), "facets": facets}


@router.get("/products/{slug}")
async def product_detail(slug: str):
    p = await db.products.find_one({"slug": slug, "archived": {"$ne": True}}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Product not found")
    similar = await db.products.find({"category": p["category"], "id": {"$ne": p["id"]}, "archived": {"$ne": True}},
                                     {"_id": 0}).sort("popularity", -1).limit(8).to_list(8)
    together = await db.products.find({"category": {"$ne": p["category"]}, "best_seller": True, "archived": {"$ne": True}},
                                      {"_id": 0}).limit(3).to_list(3)
    reviews = await db.reviews.find({"product_id": p["id"], "status": "published"}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return {"product": Product(**p).model_dump(), "similar": similar, "together": together, "reviews": reviews}


@router.get("/search/suggest")
async def suggest(q: str = ""):
    if len(q.strip()) < 2:
        return {"products": [], "categories": []}
    rx = {"$regex": re.escape(q.strip()), "$options": "i"}
    prods = await db.products.find({"archived": {"$ne": True}, "$or": [{"name": rx}, {"tags": rx}, {"subcategory": rx}]},
                                   {"_id": 0, "name": 1, "slug": 1, "price": 1, "images": 1, "category": 1}).limit(6).to_list(6)
    cats = await db.categories.find({"$or": [{"name": rx}, {"subcategories": rx}]}, {"_id": 0, "name": 1, "slug": 1}).to_list(4)
    return {"products": [{**p, "image": p["images"][0]} for p in prods], "categories": cats}


@router.get("/site")
async def site():
    s = await get_settings()
    return {k: v for k, v in s.items() if k not in ("id",)}


@router.get("/policies/{slug}")
async def policy(slug: str):
    if slug not in POLICY_SLUGS:
        raise HTTPException(404, "Not found")
    s = await get_settings()
    from lib.policies import default_policy
    return {"slug": slug, "content": s["policies"].get(slug) or default_policy(slug, s)}


@router.get("/pincode/{pin}")
async def pincode(pin: str):
    if not valid_pin(pin):
        raise HTTPException(400, "Enter a valid 6-digit Indian PIN code.")
    s = await get_settings()
    sh, cod = s["shipping"], s["cod"]
    if pin in sh.get("blocked_pincodes", []):
        return {"serviceable": False, "message": "Sorry, we do not deliver to this PIN code yet."}
    return {"serviceable": True, "cod": cod["enabled"] and pin not in cod.get("blocked_pincodes", []),
            "min_days": sh["min_days"], "max_days": sh["max_days"],
            "message": f"Delivery in {sh['min_days']}–{sh['max_days']} business days"}


@router.post("/cart/quote")
async def quote(body: QuoteIn):
    return await price_cart([i.model_dump() for i in body.items], body.coupon_code, body.pincode,
                            body.payment_method, body.shipping_method)


@router.post("/newsletter")
async def newsletter(body: NewsletterIn):
    if not body.consent:
        raise HTTPException(400, "Please agree to receive emails from ShopyTide.")
    email = body.email.lower()
    res = await db.newsletter.update_one({"email": email}, {"$setOnInsert": {"email": email, "consent": True, "created_at": now()}}, upsert=True)
    return {"ok": True, "already": res.upserted_id is None}


@router.post("/support")
async def support(body: SupportIn, request: Request):
    if body.phone and not valid_phone(body.phone):
        raise HTTPException(400, "Enter a valid 10-digit Indian mobile number.")
    ticket = {"ticket_id": "TKT-" + secrets.token_hex(3).upper(), **body.model_dump(), "status": "Open",
              "created_at": now(), "notes": []}
    await db.tickets.insert_one(dict(ticket))
    notify.owner_new_ticket(ticket, notify.site_url(request))
    return {"ticket_id": ticket["ticket_id"], "status": "Open"}


@router.get("/support/{ticket_id}")
async def support_status(ticket_id: str, email: str):
    t = await db.tickets.find_one({"ticket_id": ticket_id.upper(), "email": email.lower()}, {"_id": 0, "ticket_id": 1, "status": 1, "category": 1, "created_at": 1})
    if not t:
        raise HTTPException(404, "Ticket not found")
    return t


# ---------- signed-in customer ----------
def _public_member(m: dict) -> dict:
    return {k: m.get(k) for k in ("user_id", "email", "name", "phone", "addresses", "role", "cart", "wishlist")}


@router.get("/me")
async def me(member: dict = Depends(current_member)):
    return _public_member(member)


@router.put("/me")
async def update_me(body: ProfileIn, member: dict = Depends(current_member)):
    if body.phone and not valid_phone(body.phone):
        raise HTTPException(400, "Enter a valid 10-digit Indian mobile number.")
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"name": body.name, "phone": body.phone}})
    return {"ok": True}


@router.put("/me/addresses")
async def save_addresses(body: list[Address], member: dict = Depends(current_member)):
    out = []
    for a in body[:10]:
        if not valid_pin(a.pincode) or not valid_phone(a.phone):
            raise HTTPException(400, "Each address needs a valid PIN code and mobile number.")
        out.append({**a.model_dump(), "id": a.id or str(uuid.uuid4())})
    if out and not any(a["is_default"] for a in out):
        out[0]["is_default"] = True
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"addresses": out}})
    return out


@router.put("/me/cart")
async def save_cart(body: ListIn, member: dict = Depends(current_member)):
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"cart": [i.model_dump() for i in body.items]}})
    return {"ok": True}


@router.put("/me/wishlist")
async def save_wishlist(body: WishlistIn, member: dict = Depends(current_member)):
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"wishlist": list(dict.fromkeys(body.product_ids))[:200]}})
    return {"ok": True}


@router.get("/me/reviews")
async def my_reviews(member: dict = Depends(current_member)):
    return await db.reviews.find({"user_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)


@router.post("/products/{product_id}/reviews")
async def add_review(product_id: str, body: ReviewIn, member: dict = Depends(current_member)):
    p = await db.products.find_one({"id": product_id}, {"_id": 0, "id": 1, "name": 1, "slug": 1})
    if not p:
        raise HTTPException(404, "Product not found")
    bought = await db.orders.find_one({"user_id": member["user_id"], "items.product_id": product_id, "status": "Delivered"})
    if not bought:
        raise HTTPException(403, "Only customers who received this product can review it.")
    review = {"id": str(uuid.uuid4()), "product_id": product_id, "product_name": p["name"], "product_slug": p["slug"],
              "user_id": member["user_id"], "author": member.get("name") or "Customer", "rating": body.rating,
              "title": body.title, "body": body.body, "verified": True, "status": "published", "created_at": now()}
    await db.reviews.update_one({"product_id": product_id, "user_id": member["user_id"]}, {"$set": review}, upsert=True)
    agg = await db.reviews.aggregate([{"$match": {"product_id": product_id, "status": "published"}},
                                      {"$group": {"_id": None, "avg": {"$avg": "$rating"}, "n": {"$sum": 1}}}]).to_list(1)
    if agg:
        await db.products.update_one({"id": product_id}, {"$set": {"rating_avg": round(agg[0]["avg"], 1), "rating_count": agg[0]["n"]}})
    review.pop("_id", None)
    return review
