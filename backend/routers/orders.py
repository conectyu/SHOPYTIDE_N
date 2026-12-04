"""Checkout, orders, payments (Razorpay / Paytm / COD), tracking, cancellations, returns, invoices."""
import io
import json
import os
import secrets
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, StreamingResponse

from lib import gateways as gw
from lib import notify
from lib.auth import current_member, optional_member
from lib.db import db
from lib.shop import CANCELLABLE, get_settings, now, price_cart, require, valid_phone, valid_pin
from models.shop import (CheckoutIn, OrderKey, OrderOut, PaymentFailIn, RazorpayVerifyIn, ReasonIn, TrackIn)

router = APIRouter()
log_fields = {"_id": 0}


def _hist(status: str, note: str = "") -> dict:
    return {"status": status, "note": note, "at": now()}


async def _restock(order: dict):
    for it in order["items"]:
        await db.products.update_one({"id": it["product_id"]}, {"$inc": {"stock": it["quantity"]}})


async def _get_order(number: str, key: str = "", member: Optional[dict] = None) -> dict:
    o = await db.orders.find_one({"order_number": number}, log_fields)
    if not o:
        raise HTTPException(404, "Order not found")
    allowed = (key and secrets.compare_digest(key, o["access_key"])) or \
              (member and (member["role"] == "admin" or member["user_id"] == o.get("user_id")))
    if not allowed:
        raise HTTPException(404, "Order not found")
    return o


@router.get("/payments/config")
async def payments_config():
    s = await get_settings()
    p = s["payments"]
    return {"razorpay": {"enabled": p["razorpay_enabled"], "configured": gw.razorpay_configured(), "mode": gw.gateway_mode("razorpay")},
            "paytm": {"enabled": p["paytm_enabled"], "configured": gw.paytm_configured(), "mode": gw.gateway_mode("paytm")},
            "cod": {"enabled": s["cod"]["enabled"], "fee": s["cod"]["fee"], "max_order_value": s["cod"]["max_order_value"]}}


@router.post("/orders", response_model=OrderOut)
async def create_order(body: CheckoutIn, request: Request, member: Optional[dict] = Depends(optional_member)):
    existing = await db.orders.find_one({"idempotency_key": body.idempotency_key}, log_fields)
    if existing:
        return existing  # duplicate submit → same order, never a second one
    a = body.address
    require(valid_pin(a.pincode), "Enter a valid 6-digit PIN code.")
    require(valid_phone(a.phone), "Enter a valid 10-digit Indian mobile number.")
    require(body.payment_method in ("cod", "razorpay", "paytm"), "Choose a payment method.")
    cfg = await payments_config()
    if body.payment_method == "razorpay":
        require(cfg["razorpay"]["enabled"] and cfg["razorpay"]["configured"], "Razorpay is not configured yet. Please choose another method.")
    if body.payment_method == "paytm":
        require(cfg["paytm"]["enabled"] and cfg["paytm"]["configured"], "Paytm is not configured yet. Please choose another method.")
    s = await get_settings()
    require(a.pincode not in s["shipping"].get("blocked_pincodes", []), "We do not deliver to this PIN code yet.")
    q = await price_cart([i.model_dump() for i in body.items], body.coupon_code, a.pincode, body.payment_method, body.shipping_method)
    require(not q["errors"], " ".join(q["errors"]))
    require(bool(q["lines"]), "Your bag is empty.")
    if body.payment_method == "cod":
        require(q["cod_available"], q["cod_reason"] or "COD is not available for this order.")
    # reserve stock atomically; roll back on any shortfall
    reserved = []
    for ln in q["lines"]:
        r = await db.products.update_one({"id": ln["product_id"], "stock": {"$gte": ln["quantity"]}}, {"$inc": {"stock": -ln["quantity"], "popularity": ln["quantity"]}})
        if r.modified_count == 0:
            for rid, qty in reserved:
                await db.products.update_one({"id": rid}, {"$inc": {"stock": qty, "popularity": -qty}})
            raise HTTPException(409, f"{ln['name']} just went out of stock.")
        reserved.append((ln["product_id"], ln["quantity"]))
    sh = s["shipping"]
    days = sh["express_max_days"] if body.shipping_method == "express" else sh["max_days"]
    cod = body.payment_method == "cod"
    status = "Confirmed" if cod else "Payment Pending"
    order = {
        "order_number": "ST" + now().strftime("%y%m%d") + secrets.token_hex(3).upper(),
        "access_key": secrets.token_urlsafe(16), "idempotency_key": body.idempotency_key,
        "user_id": member["user_id"] if member else None, "email": body.email.lower(), "phone": a.phone[-10:],
        "address": a.model_dump(), "items": [{k: v for k, v in ln.items() if k != "stock"} for ln in q["lines"]],
        "subtotal": q["subtotal"], "discount": q["discount"], "coupon_code": q["coupon_code"], "shipping": q["shipping"],
        "shipping_method": body.shipping_method, "cod_fee": q["cod_fee"], "tax_included": q["tax_included"], "total": q["total"],
        "payment_method": body.payment_method, "payment_status": "cod_pending" if cod else "pending",
        "status": status, "history": [_hist("Pending", "Order placed"), _hist(status)] if cod else [_hist(status, "Awaiting payment")],
        "tracking": {}, "supplier": {}, "estimated_delivery": (now() + timedelta(days=days)).strftime("%d %b %Y"),
        "refund": {}, "return_reason": "", "created_at": now(),
    }
    await db.orders.insert_one(dict(order))
    if q["coupon_code"]:
        await db.coupons.update_one({"code": q["coupon_code"]}, {"$inc": {"used_count": 1}})
    if member:
        await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"cart": []}})
    if cod:
        await db.payments.insert_one({"order_number": order["order_number"], "gateway": "cod", "amount": order["total"],
                                      "status": "cod_pending", "payment_id": "", "transaction_id": "", "refund_status": "",
                                      "created_at": now()})
        notify.order_confirmed(order, notify.site_url(request))
    return order


@router.get("/orders/{number}", response_model=OrderOut)
async def get_order(number: str, key: str = "", member: Optional[dict] = Depends(optional_member)):
    return await _get_order(number, key, member)


async def _mark_paid(order: dict, gateway: str, payment_id: str, txn_id: str, amount: float, raw: dict, request: Optional[Request] = None):
    """Idempotent: only the first verified success moves the order to Confirmed."""
    res = await db.orders.update_one(
        {"order_number": order["order_number"], "payment_status": {"$ne": "paid"}},
        {"$set": {"payment_status": "paid", "status": "Confirmed", "payment_ref": {"gateway": gateway, "payment_id": payment_id, "transaction_id": txn_id}},
         "$push": {"history": _hist("Confirmed", f"Payment verified via {gateway}")}})
    await db.payments.update_one({"order_number": order["order_number"], "gateway": gateway, "payment_id": payment_id},
                                 {"$set": {"status": "paid", "amount": amount, "transaction_id": txn_id, "raw_status": raw.get("status", ""),
                                           "refund_status": "", "updated_at": now()}, "$setOnInsert": {"created_at": now()}}, upsert=True)
    if res.modified_count == 1:  # first verified success only
        notify.order_confirmed({**order, "payment_status": "paid"}, notify.site_url(request))
    return res.modified_count == 1


@router.post("/orders/{number}/pay")
async def start_payment(number: str, body: OrderKey, request: Request, member: Optional[dict] = Depends(optional_member)):
    o = await _get_order(number, body.key, member)
    require(o["payment_method"] in ("razorpay", "paytm"), "This order does not need online payment.")
    require(o["payment_status"] != "paid", "This order is already paid.", 409)
    require(o["status"] == "Payment Pending", "This order can no longer be paid.", 409)
    attempt = len(o.get("payment_attempts", [])) + 1
    if o["payment_method"] == "razorpay":
        require(gw.razorpay_configured(), "Razorpay is not configured yet.", 503)
        rz = await gw.razorpay_create_order(round(o["total"] * 100), o["order_number"], {"order_number": o["order_number"]})
        await db.orders.update_one({"order_number": number}, {"$push": {"payment_attempts": {"gateway": "razorpay", "gateway_order_id": rz["id"], "at": now()}}})
        return {"gateway": "razorpay", "key_id": os.environ["RAZORPAY_KEY_ID"], "order_id": rz["id"], "amount": rz["amount"],
                "currency": "INR", "name": "ShopyTide", "prefill": {"email": o["email"], "contact": o["phone"], "name": o["address"]["full_name"]}}
    require(gw.paytm_configured(), "Paytm is not configured yet.", 503)
    ptm_order = f"{number}-{attempt}"
    cb = os.environ.get("PAYTM_CALLBACK_URL") or f"{os.environ.get('APP_URL', '')}/api/payments/paytm/callback"
    init = await gw.paytm_initiate(ptm_order, f"{o['total']:.2f}", cb, o.get("user_id") or o["email"])
    await db.orders.update_one({"order_number": number}, {"$push": {"payment_attempts": {"gateway": "paytm", "gateway_order_id": ptm_order, "at": now()}}})
    return {"gateway": "paytm", "order_id": ptm_order, "amount": f"{o['total']:.2f}", **init}


@router.post("/orders/{number}/razorpay/verify")
async def razorpay_verify(number: str, body: RazorpayVerifyIn, request: Request, member: Optional[dict] = Depends(optional_member)):
    o = await _get_order(number, body.key, member)
    require(gw.razorpay_configured(), "Razorpay is not configured.", 503)
    known = {a["gateway_order_id"] for a in o.get("payment_attempts", []) if a["gateway"] == "razorpay"}
    require(body.razorpay_order_id in known, "Unknown payment order.")
    require(gw.razorpay_signature_ok(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature), "Payment signature is invalid.")
    pay = await gw.razorpay_fetch_payment(body.razorpay_payment_id)
    require(pay.get("order_id") == body.razorpay_order_id and int(pay.get("amount", 0)) == round(o["total"] * 100), "Payment amount mismatch.")
    require(pay.get("status") in ("captured", "authorized"), "Payment is not complete yet.")
    await _mark_paid(o, "razorpay", body.razorpay_payment_id, body.razorpay_payment_id, o["total"], pay, request)
    return {"ok": True, "status": "Confirmed"}


@router.post("/payments/razorpay/webhook")
async def razorpay_webhook(request: Request):
    raw = await request.body()
    if not gw.razorpay_webhook_ok(raw, request.headers.get("x-razorpay-signature", "")):
        raise HTTPException(400, "invalid signature")
    event = json.loads(raw)
    eid = request.headers.get("x-razorpay-event-id") or f"{event.get('event')}:{event.get('created_at')}"
    if (await db.webhook_events.update_one({"id": eid}, {"$setOnInsert": {"id": eid, "at": now()}}, upsert=True)).upserted_id is None:
        return {"ok": True, "duplicate": True}
    pay = (event.get("payload", {}).get("payment") or {}).get("entity") or {}
    o = await db.orders.find_one({"payment_attempts.gateway_order_id": pay.get("order_id")}, log_fields) if pay else None
    if o and event.get("event") in ("payment.captured", "order.paid") and int(pay.get("amount", 0)) == round(o["total"] * 100):
        await _mark_paid(o, "razorpay", pay["id"], pay["id"], o["total"], pay)
    elif o and event.get("event") == "payment.failed":
        await db.payments.insert_one({"order_number": o["order_number"], "gateway": "razorpay", "payment_id": pay.get("id", ""),
                                      "amount": o["total"], "status": "failed", "reason": pay.get("error_description", ""), "created_at": now()})
    return {"ok": True}


async def _paytm_settle(o: dict, ptm_order: str) -> str:
    st = await gw.paytm_status(ptm_order)
    res = (st.get("resultInfo") or {}).get("resultStatus", "")
    if res == "TXN_SUCCESS" and abs(float(st.get("txnAmount", 0)) - o["total"]) < 0.01:
        await _mark_paid(o, "paytm", st.get("txnId", ""), st.get("txnId", ""), o["total"], {"status": res})
        return "paid"
    if res == "TXN_FAILURE":
        await db.payments.insert_one({"order_number": o["order_number"], "gateway": "paytm", "payment_id": st.get("txnId", ""),
                                      "amount": o["total"], "status": "failed", "reason": (st.get("resultInfo") or {}).get("resultMsg", ""), "created_at": now()})
        return "failed"
    return "pending"


@router.post("/payments/paytm/callback")
async def paytm_callback(request: Request):
    form = dict(await request.form())
    checksum = form.pop("CHECKSUMHASH", "")
    ptm_order = form.get("ORDERID", "")
    number = ptm_order.rsplit("-", 1)[0]
    o = await db.orders.find_one({"order_number": number}, log_fields)
    if not o or not gw.paytm_configured() or not gw.paytm_verify(form, checksum):
        return RedirectResponse("/order-confirmation?error=payment", status_code=303)
    result = await _paytm_settle(o, ptm_order)  # callback is not the authority — confirm with status API
    return RedirectResponse(f"/order-confirmation?order={number}&key={o['access_key']}&payment={result}", status_code=303)


@router.post("/orders/{number}/paytm/status")
async def paytm_check(number: str, body: OrderKey, member: Optional[dict] = Depends(optional_member)):
    o = await _get_order(number, body.key, member)
    require(gw.paytm_configured(), "Paytm is not configured.", 503)
    attempts = [a for a in o.get("payment_attempts", []) if a["gateway"] == "paytm"]
    require(bool(attempts), "No Paytm payment was started.")
    return {"result": await _paytm_settle(o, attempts[-1]["gateway_order_id"])}


@router.post("/orders/{number}/payment-failed")
async def payment_failed(number: str, body: PaymentFailIn, member: Optional[dict] = Depends(optional_member)):
    o = await _get_order(number, body.key, member)
    await db.payments.insert_one({"order_number": o["order_number"], "gateway": body.gateway, "payment_id": "", "amount": o["total"],
                                  "status": "failed", "reason": body.reason[:200], "created_at": now()})
    return {"ok": True, "retry": o["status"] == "Payment Pending"}


@router.post("/track")
async def track(body: TrackIn):
    o = await db.orders.find_one({"order_number": body.order_number.strip().upper()}, log_fields)
    c = body.contact.strip().lower()
    if not o or (c != o["email"] and c[-10:] != o["phone"]):
        raise HTTPException(404, "We couldn't find an order with those details.")
    return {k: o.get(k) for k in ("order_number", "status", "history", "tracking", "estimated_delivery", "payment_status",
                                  "payment_method", "total", "created_at")} | {"items": [{"name": i["name"], "quantity": i["quantity"], "image": i["image"]} for i in o["items"]]}


@router.get("/me/orders", response_model=list[OrderOut])
async def my_orders(member: dict = Depends(current_member)):
    return await db.orders.find({"user_id": member["user_id"]}, log_fields).sort("created_at", -1).to_list(200)


@router.post("/orders/{number}/cancel", response_model=OrderOut)
async def cancel(number: str, body: ReasonIn, key: str = "", member: Optional[dict] = Depends(optional_member)):
    o = await _get_order(number, key, member)
    require(o["status"] in CANCELLABLE, "This order can no longer be cancelled.", 409)
    upd = {"status": "Cancelled"}
    hist = [_hist("Cancelled", body.reason or "Cancelled by customer")]
    if o["payment_status"] == "paid":
        upd.update({"status": "Refund Initiated", "refund": {"status": "pending", "amount": o["total"], "requested_at": now()}})
        hist.append(_hist("Refund Initiated", "Refund will be processed to the original payment method"))
    res = await db.orders.update_one({"order_number": number, "status": o["status"]}, {"$set": upd, "$push": {"history": {"$each": hist}}})
    if res.modified_count:
        await _restock(o)
    return await db.orders.find_one({"order_number": number}, log_fields)


@router.post("/orders/{number}/return", response_model=OrderOut)
async def request_return(number: str, body: ReasonIn, member: dict = Depends(current_member)):
    o = await _get_order(number, "", member)
    require(o["status"] == "Delivered", "Returns can be requested only for delivered orders.", 409)
    require(len(body.reason.strip()) >= 5, "Tell us briefly why you are returning this order.")
    await db.orders.update_one({"order_number": number}, {"$set": {"status": "Return Requested", "return_reason": body.reason},
                                                          "$push": {"history": _hist("Return Requested", body.reason)}})
    return await db.orders.find_one({"order_number": number}, log_fields)


@router.get("/orders/{number}/invoice")
async def invoice(number: str, key: str = "", member: Optional[dict] = Depends(optional_member)):
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    o = await _get_order(number, key, member)
    s = await get_settings()
    b = s["business"]
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    y = h - 50
    c.setFont("Helvetica-Bold", 18); c.drawString(40, y, "SHOPYTIDE"); c.setFont("Helvetica", 9)
    c.drawRightString(w - 40, y, "TAX INVOICE"); y -= 16
    for line in [b["legal_name"], b["address"], f"GSTIN: {b['gstin']}", f"Email: {b['email']}"]:
        c.drawString(40, y, line); y -= 12
    y -= 8
    c.drawString(40, y, f"Invoice for order {o['order_number']}   Date: {o['created_at'].strftime('%d %b %Y')}"); y -= 12
    ad = o["address"]
    c.drawString(40, y, f"Bill/Ship to: {ad['full_name']}, {ad['house']}, {ad['street']}, {ad['city']}, {ad['state']} {ad['pincode']}"); y -= 12
    c.drawString(40, y, f"Payment: {o['payment_method'].upper()} ({o['payment_status']})"); y -= 22
    c.setFont("Helvetica-Bold", 9)
    for x, t in [(40, "Item"), (330, "Qty"), (370, "Unit (Rs)"), (440, "GST %"), (490, "Amount (Rs)")]:
        c.drawString(x, y, t)
    y -= 14; c.setFont("Helvetica", 9)
    for it in o["items"]:
        c.drawString(40, y, f"{it['name'][:48]} {it['size']} {it['color']}".strip())
        c.drawString(330, y, str(it["quantity"])); c.drawString(370, y, f"{it['unit_price']:,.2f}")
        c.drawString(440, y, f"{it['gst_rate']:g}"); c.drawString(490, y, f"{it['line_total']:,.2f}"); y -= 13
    y -= 10
    for label, val in [("Subtotal", o["subtotal"]), ("Discount", -o["discount"]), ("Shipping", o["shipping"]), ("COD fee", o["cod_fee"]),
                       ("GST included", o["tax_included"]), ("Total payable", o["total"])]:
        c.drawString(380, y, label); c.drawRightString(w - 40, y, f"Rs {val:,.2f}"); y -= 13
    c.setFont("Helvetica-Oblique", 8)
    c.drawString(40, 40, "Prices are inclusive of GST. This is a computer-generated invoice.")
    c.showPage(); c.save(); buf.seek(0)
    return StreamingResponse(buf, media_type="application/pdf", headers={"Content-Disposition": f"inline; filename=invoice-{number}.pdf"})
