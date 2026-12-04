"""Admin API — every route requires the admin role."""
import csv
import io
import re
import secrets
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from lib import gateways as gw
from lib import notify
from lib.auth import IN_ENV, ROLES, effective_role, require_admin
from lib.db import db
from lib.shop import ORDER_STATUSES, get_settings, now, require
from models.shop import BulkIn, Category, CouponIn, OrderUpdateIn, Product, RefundIn, SupplierIn

router = APIRouter(prefix="/admin", dependencies=[Depends(require_admin)])
NO_ID = {"_id": 0}


@router.get("/stats")
async def stats():
    orders = await db.orders.find({}, {"_id": 0, "total": 1, "status": 1, "payment_status": 1, "created_at": 1, "items": 1}).to_list(20000)
    paid = [o for o in orders if o["payment_status"] in ("paid",) or (o["status"] == "Delivered")]
    by_day: dict[str, float] = {}
    start = now() - timedelta(days=29)
    for i in range(30):
        by_day[(start + timedelta(days=i)).strftime("%d %b")] = 0
    top: dict[str, dict] = {}
    for o in orders:
        if o["status"] in ("Cancelled",):
            continue
        d = o["created_at"].strftime("%d %b")
        if d in by_day:
            by_day[d] += o["total"]
        for it in o["items"]:
            t = top.setdefault(it["product_id"], {"name": it["name"], "qty": 0, "revenue": 0})
            t["qty"] += it["quantity"]; t["revenue"] += it["line_total"]
    count = lambda st: sum(1 for o in orders if o["status"] in st)  # noqa: E731
    recent = await db.orders.find({}, {"_id": 0, "order_number": 1, "email": 1, "total": 1, "status": 1, "payment_method": 1, "created_at": 1}).sort("created_at", -1).limit(8).to_list(8)
    return {"revenue": round(sum(o["total"] for o in paid), 2), "orders": len(orders), "customers": await db.users.count_documents({}),
            "pending": count({"Pending", "Payment Pending", "Confirmed", "Processing", "Packed"}), "delivered": count({"Delivered"}),
            "cancelled": count({"Cancelled"}), "refunds": count({"Refund Initiated", "Refunded", "Return Requested", "Return Approved", "Returned"}),
            "products": await db.products.count_documents({"archived": {"$ne": True}}),
            "low_stock": await db.products.count_documents({"archived": {"$ne": True}, "stock": {"$lt": 5}}),
            "chart": [{"day": k, "revenue": round(v, 2)} for k, v in by_day.items()],
            "top_products": sorted(top.values(), key=lambda x: -x["qty"])[:5], "recent": recent}


# ---- products ----
@router.get("/products")
async def list_products(q: str = "", archived: bool = False, page: int = 1):
    query: dict = {"archived": True} if archived else {"archived": {"$ne": True}}
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"name": rx}, {"sku": rx}, {"category": rx}]
    total = await db.products.count_documents(query)
    items = await db.products.find(query, NO_ID).sort("created_at", -1).skip((page - 1) * 50).limit(50).to_list(50)
    return {"items": items, "total": total}


def _slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


@router.post("/products")
async def create_product(p: Product):
    doc = p.model_dump()
    doc["id"] = str(uuid.uuid4())
    doc["slug"] = p.slug or _slugify(p.name)
    if await db.products.find_one({"slug": doc["slug"]}):
        doc["slug"] += "-" + secrets.token_hex(2)
    doc["discount_pct"] = round((1 - p.price / p.mrp) * 100) if p.mrp > p.price else 0
    doc["created_at"] = now(); doc["is_demo"] = False
    await db.products.insert_one(dict(doc))
    return doc


@router.put("/products/{pid}")
async def update_product(pid: str, p: Product):
    doc = p.model_dump(exclude={"id", "created_at"})
    doc["discount_pct"] = round((1 - p.price / p.mrp) * 100) if p.mrp > p.price else 0
    res = await db.products.update_one({"id": pid}, {"$set": doc})
    require(res.matched_count == 1, "Product not found", 404)
    return await db.products.find_one({"id": pid}, NO_ID)


@router.delete("/products/{pid}")
async def archive_product(pid: str):
    await db.products.update_one({"id": pid}, {"$set": {"archived": True}})
    return {"ok": True}


@router.post("/products/bulk")
async def bulk(b: BulkIn):
    ops = {"archive": {"archived": True}, "restore": {"archived": False}, "feature": {"featured": True}, "unfeature": {"featured": False},
           "best": {"best_seller": True}, "new": {"new_arrival": True}, "stock": {"stock": int(b.value or 0)}}
    require(b.action in ops, "Unknown action")
    r = await db.products.update_many({"id": {"$in": b.ids}}, {"$set": ops[b.action]})
    return {"updated": r.modified_count}


@router.put("/categories/{slug}")
async def update_category(slug: str, c: Category):
    await db.categories.update_one({"slug": slug}, {"$set": c.model_dump(exclude={"slug"})})
    return await db.categories.find_one({"slug": slug}, NO_ID)


# ---- orders ----
@router.get("/orders")
async def list_orders(q: str = "", status: str = "", payment: str = ""):
    query: dict = {}
    if status:
        query["status"] = status
    if payment:
        query["payment_method"] = payment
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"order_number": rx}, {"email": rx}, {"phone": rx}, {"address.full_name": rx}]
    return await db.orders.find(query, NO_ID).sort("created_at", -1).limit(300).to_list(300)


@router.patch("/orders/{number}")
async def update_order(number: str, b: OrderUpdateIn, request: Request):
    o = await db.orders.find_one({"order_number": number}, NO_ID)
    require(bool(o), "Order not found", 404)
    upd: dict = {}
    push = None
    if b.status and b.status != o["status"]:
        require(b.status in ORDER_STATUSES, "Invalid status")
        upd["status"] = b.status
        push = {"status": b.status, "note": b.note, "at": now()}
        if b.status == "Cancelled" and o["status"] != "Cancelled":
            for it in o["items"]:
                await db.products.update_one({"id": it["product_id"]}, {"$inc": {"stock": it["quantity"]}})
        if b.status == "Delivered" and o["payment_method"] == "cod":
            upd["payment_status"] = "paid"
            await db.payments.update_one({"order_number": number, "gateway": "cod"}, {"$set": {"status": "paid", "updated_at": now()}})
    if b.tracking is not None:
        upd["tracking"] = {k: str(v) for k, v in b.tracking.items() if k in ("partner", "tracking_id", "url")}
    if b.supplier is not None:
        upd["supplier"] = {k: str(v) for k, v in b.supplier.items() if k in ("supplier_id", "supplier_name", "supplier_order_id", "status", "tracking_id", "notes")}
    if b.estimated_delivery is not None:
        upd["estimated_delivery"] = b.estimated_delivery
    ops: dict = {"$set": upd} if upd else {}
    if push:
        ops["$push"] = {"history": push}
    if ops:
        await db.orders.update_one({"order_number": number}, ops)
    fresh = await db.orders.find_one({"order_number": number}, NO_ID)
    if push:
        notify.status_update(fresh, b.status, notify.site_url(request))
    return fresh


@router.post("/orders/{number}/refund")
async def refund(number: str, b: RefundIn):
    o = await db.orders.find_one({"order_number": number}, NO_ID)
    require(bool(o), "Order not found", 404)
    require(o.get("refund", {}).get("status") != "processed", "Refund already processed.", 409)
    amount = round(b.amount if b.amount is not None else o["total"], 2)
    require(0 < amount <= o["total"], "Invalid refund amount.")
    ref = o.get("payment_ref") or {}
    result = {"status": "processed", "amount": amount, "note": b.note, "processed_at": now(), "gateway": o["payment_method"]}
    if o["payment_status"] == "paid" and o["payment_method"] == "razorpay":
        require(gw.razorpay_configured(), "Razorpay is not configured.", 503)
        r = await gw.razorpay_refund(ref["payment_id"], round(amount * 100), f"rf-{number}")
        result.update(refund_id=r.get("id", ""), status="processed" if r.get("status") == "processed" else "pending")
    elif o["payment_status"] == "paid" and o["payment_method"] == "paytm":
        require(gw.paytm_configured(), "Paytm is not configured.", 503)
        last = [a for a in o.get("payment_attempts", []) if a["gateway"] == "paytm"][-1]
        r = await gw.paytm_refund(last["gateway_order_id"], ref.get("transaction_id", ""), f"{amount:.2f}", f"RF{number}")
        result.update(refund_id=r.get("refundId", ""), status="pending")
    else:
        result["note"] = (b.note or "") + " (manual refund — COD/offline)"
    new_status = "Refunded" if result["status"] == "processed" else "Refund Initiated"
    await db.orders.update_one({"order_number": number}, {"$set": {"refund": result, "status": new_status},
                                                          "$push": {"history": {"status": new_status, "note": f"Refund of ₹{amount:,.2f}", "at": now()}}})
    await db.payments.update_many({"order_number": number, "status": "paid"}, {"$set": {"refund_status": result["status"], "refund_amount": amount}})
    return await db.orders.find_one({"order_number": number}, NO_ID)


# ---- customers / tickets / newsletter ----
@router.get("/customers")
async def customers(q: str = ""):
    query: dict = {}
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"email": rx}, {"name": rx}, {"phone": rx}]
    query.update(IN_ENV)
    query.update(IN_ENV)
    users = await db.users.find(query, {"_id": 0, "cart": 0}).sort("created_at", -1).to_list(500)
    counts = {c["_id"]: c for c in await db.orders.aggregate([{"$group": {"_id": "$user_id", "n": {"$sum": 1}, "spent": {"$sum": "$total"}}}]).to_list(5000)}
    for u in users:
        c = counts.get(u["user_id"], {})
        u["orders"] = c.get("n", 0); u["spent"] = round(c.get("spent", 0), 2)
    return users


@router.get("/customers/{uid}/orders")
async def customer_orders(uid: str):
    return await db.orders.find({"user_id": uid}, NO_ID).sort("created_at", -1).to_list(200)


@router.patch("/customers/{uid}")
async def update_customer(uid: str, body: dict, admin: dict = Depends(require_admin)):
    upd: dict = {}
    if body.get("status") in ("active", "blocked"):
        upd["status"] = body["status"]
    if body.get("role") in ROLES:
        upd["role"] = body["role"]
    target = await db.users.find_one({"user_id": uid, **IN_ENV}, {"_id": 0})
    require(bool(target), "Not found", 404)
    demoting = effective_role(target.get("role")) == "admin" and (upd.get("role", "admin") != "admin" or upd.get("status") == "blocked")
    if demoting and await db.users.count_documents({"role": "admin", "status": {"$ne": "blocked"}, **IN_ENV}) <= 1:
        raise HTTPException(409, "Keep at least one admin")
    if upd:
        await db.users.update_one({"user_id": uid}, {"$set": upd})
    return {"ok": True}


@router.get("/tickets")
async def tickets():
    return await db.tickets.find({}, NO_ID).sort("created_at", -1).to_list(500)


@router.patch("/tickets/{tid}")
async def update_ticket(tid: str, body: dict):
    require(body.get("status") in ("Open", "In Progress", "Resolved", "Closed"), "Invalid status")
    await db.tickets.update_one({"ticket_id": tid}, {"$set": {"status": body["status"]}})
    return {"ok": True}


@router.get("/newsletter")
async def subscribers():
    return await db.newsletter.find({}, NO_ID).sort("created_at", -1).to_list(5000)


# ---- payments ----
@router.get("/payments")
async def payments(status: str = ""):
    q = {"status": status} if status else {}
    return await db.payments.find(q, NO_ID).sort("created_at", -1).to_list(500)


@router.get("/gateways")
async def gateways():
    return {"razorpay": {"configured": gw.razorpay_configured(), "mode": gw.gateway_mode("razorpay"),
                         "webhook_secret_set": bool(__import__("os").environ.get("RAZORPAY_WEBHOOK_SECRET"))},
            "paytm": {"configured": gw.paytm_configured(), "mode": gw.gateway_mode("paytm")}}


# ---- coupons ----
@router.get("/coupons")
async def coupons():
    return await db.coupons.find({}, NO_ID).sort("code", 1).to_list(500)


@router.post("/coupons")
async def create_coupon(c: CouponIn):
    doc = {**c.model_dump(), "code": c.code.upper().strip(), "used_count": 0}
    require(c.type in ("percent", "fixed", "free_shipping"), "Invalid coupon type")
    require(not await db.coupons.find_one({"code": doc["code"]}), "Coupon code already exists", 409)
    await db.coupons.insert_one(dict(doc))
    return doc


@router.put("/coupons/{code}")
async def update_coupon(code: str, c: CouponIn):
    await db.coupons.update_one({"code": code}, {"$set": c.model_dump(exclude={"code"})})
    return await db.coupons.find_one({"code": code}, NO_ID)


@router.delete("/coupons/{code}")
async def delete_coupon(code: str):
    await db.coupons.delete_one({"code": code})
    return {"ok": True}


# ---- suppliers ----
@router.get("/suppliers")
async def suppliers():
    sups = await db.suppliers.find({}, NO_ID).sort("name", 1).to_list(500)
    for s in sups:
        s["products"] = await db.products.count_documents({"supplier_id": s["id"]})
    return sups


@router.post("/suppliers")
async def create_supplier(s: SupplierIn):
    doc = {"id": str(uuid.uuid4()), **s.model_dump(), "created_at": now()}
    await db.suppliers.insert_one(dict(doc))
    return doc


@router.put("/suppliers/{sid}")
async def update_supplier(sid: str, s: SupplierIn):
    await db.suppliers.update_one({"id": sid}, {"$set": s.model_dump()})
    return await db.suppliers.find_one({"id": sid}, NO_ID)


@router.delete("/suppliers/{sid}")
async def delete_supplier(sid: str):
    await db.suppliers.delete_one({"id": sid})
    return {"ok": True}


# ---- settings / content ----
@router.get("/settings")
async def get_site_settings():
    return await get_settings()


@router.put("/settings")
async def put_settings(body: dict):
    allowed = {"announcements", "social", "whatsapp_number", "business", "shipping", "cod", "payments", "offer", "hero",
               "newsletter", "tracking", "faqs", "policies"}
    upd = {k: v for k, v in body.items() if k in allowed}
    await db.settings.update_one({"id": "site"}, {"$set": upd}, upsert=True)
    return await get_settings()


# ---- reports ----
@router.get("/reports/{kind}.csv")
async def report(kind: str):
    buf = io.StringIO()
    w = csv.writer(buf)
    if kind == "orders":
        w.writerow(["order_number", "date", "email", "phone", "status", "payment_method", "payment_status", "subtotal", "discount", "shipping", "cod_fee", "gst_included", "total"])
        async for o in db.orders.find({}, NO_ID).sort("created_at", -1):
            w.writerow([o["order_number"], o["created_at"].isoformat(), o["email"], o["phone"], o["status"], o["payment_method"], o["payment_status"],
                        o["subtotal"], o["discount"], o["shipping"], o["cod_fee"], o["tax_included"], o["total"]])
    elif kind == "products":
        w.writerow(["sku", "name", "category", "subcategory", "price", "mrp", "stock", "supplier_id", "supplier_price", "margin", "sold"])
        async for p in db.products.find({}, NO_ID):
            w.writerow([p["sku"], p["name"], p["category"], p["subcategory"], p["price"], p["mrp"], p["stock"], p.get("supplier_id", ""),
                        p.get("supplier_price", 0), round(p["price"] - p.get("supplier_price", 0), 2), p.get("popularity", 0)])
    elif kind == "customers":
        w.writerow(["email", "name", "phone", "orders", "spent", "joined"])
        for u in await customers():
            w.writerow([u.get("email"), u.get("name"), u.get("phone"), u["orders"], u["spent"], str(u.get("created_at", ""))])
    elif kind in ("payments", "refunds"):
        q = {"refund_status": {"$nin": ["", None]}} if kind == "refunds" else {}
        w.writerow(["order_number", "gateway", "payment_id", "amount", "status", "refund_status", "date"])
        async for p in db.payments.find(q, NO_ID).sort("created_at", -1):
            w.writerow([p["order_number"], p["gateway"], p.get("payment_id", ""), p["amount"], p["status"], p.get("refund_status", ""), str(p.get("created_at", ""))])
    else:
        raise HTTPException(404, "Unknown report")
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename=shopytide-{kind}.csv"})
