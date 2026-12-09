"""Transactional order emails (server-side templates only; recipient = the order's own email)."""
import threading
import logging
import os
from html import escape

from lib.web import Request

from emailer import EMAIL_FROM_NAME, send_email
from lib.db import db
from lib.shop import now

logger = logging.getLogger(__name__)


def _spawn(fn, *args):
    """Send in a background thread so checkout/admin requests never wait on email."""
    threading.Thread(target=fn, args=args, daemon=True).start()
SHIPPING_STATUSES = {"Shipped", "Out for Delivery", "Delivered"}


def site_url(request: Request | None) -> str:
    """This app's own https origin (from the request host; APP_URL fallback for webhooks)."""
    if request is not None:
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
        if host and not host.startswith(("localhost", "127.", "0.0.0.0")):
            return f"https://{host}"
    return (os.environ.get("APP_URL") or "https://shopytide.com").rstrip("/")


def _inr(v: float) -> str:
    return f"&#8377;{v:,.2f}"


def _wrap(title: str, inner: str, base: str) -> str:
    return (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;padding:24px 0">'
        '<tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#111111">'
        '<tr><td style="background:#111111;padding:22px 28px;color:#D4AF37;font-family:Georgia,serif;font-size:22px;letter-spacing:5px;font-weight:bold">SHOPYTIDE'
        '<div style="font-family:Arial,sans-serif;font-size:9px;letter-spacing:3px;color:#a3a3a3;font-weight:normal;margin-top:4px">RIDE THE WAVE OF STYLE</div></td></tr>'
        f'<tr><td style="padding:28px"><h1 style="font-family:Georgia,serif;font-size:24px;margin:0 0 16px">{escape(title)}</h1>{inner}</td></tr>'
        f'<tr><td style="padding:18px 28px;background:#fafafa;font-size:11px;color:#888888;border-top:1px solid #eeeeee">Sent by {escape(EMAIL_FROM_NAME)} about your order. '
        f'We never ask for your password, OTP or card details by email. Need help? <a href="{base}/contact" style="color:#8A6D1E">Contact support</a>.</td></tr>'
        '</table></td></tr></table>')


def _items(order: dict) -> str:
    rows = "".join(
        f'<tr><td style="padding:8px 0;border-bottom:1px solid #eeeeee;font-size:14px">{escape(i["name"])}'
        f'<div style="font-size:12px;color:#777777">{escape(" · ".join(x for x in [i.get("size", ""), i.get("color", ""), "Qty " + str(i["quantity"])] if x))}</div></td>'
        f'<td align="right" style="padding:8px 0;border-bottom:1px solid #eeeeee;font-size:14px">{_inr(i["line_total"])}</td></tr>'
        for i in order["items"])
    tot = [("Subtotal", order["subtotal"]), ("Discount", -order["discount"]), ("Shipping", order["shipping"]), ("COD fee", order["cod_fee"])]
    rows += "".join(f'<tr><td style="padding:4px 0;font-size:13px;color:#555555">{k}</td><td align="right" style="font-size:13px;color:#555555">{_inr(v)}</td></tr>' for k, v in tot if v)
    rows += f'<tr><td style="padding:8px 0;font-weight:bold">Total</td><td align="right" style="font-weight:bold">{_inr(order["total"])}</td></tr>'
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table><p style="font-size:11px;color:#888888">Prices include GST of {_inr(order["tax_included"])}.</p>'


def _button(base: str, label: str) -> str:
    return (f'<p style="margin:24px 0"><a href="{base}/track-order" style="background:#D4AF37;color:#111111;padding:12px 22px;'
            f'text-decoration:none;font-weight:bold;font-size:13px;letter-spacing:1px">{escape(label)}</a></p>')


def _send(order: dict, kind: str, subject: str, html: str, idem: str):
    try:
        eid = send_email(to=[order["email"]], subject=subject, html=html, idempotency_key=idem)
        db.orders.update_one({"order_number": order["order_number"]}, {"$push": {"notifications": {"kind": kind, "status": "sent", "email_id": eid, "at": now()}}})
    except Exception as e:  # never break checkout/admin flows because an email failed
        logger.warning("Order email %s for %s failed: %s", kind, order["order_number"], getattr(e, "detail", e))
        db.orders.update_one({"order_number": order["order_number"]}, {"$push": {"notifications": {"kind": kind, "status": "failed", "error": str(getattr(e, "detail", e))[:200], "at": now()}}})


def order_confirmed(order: dict, base: str):
    a = order["address"]
    pay = "Cash on Delivery — please keep the amount ready at delivery." if order["payment_method"] == "cod" else f"Paid online via {order['payment_method'].title()}."
    inner = (f'<p style="font-size:14px;line-height:1.6">Hi {escape(a["full_name"])}, thank you for shopping with ShopyTide! '
             f'Your order <strong>#{escape(order["order_number"])}</strong> is confirmed.</p>'
             f'<p style="font-size:13px;color:#555555">{escape(pay)}<br>Estimated delivery: <strong>{escape(order.get("estimated_delivery", ""))}</strong></p>'
             f'{_items(order)}'
             f'<p style="font-size:13px;line-height:1.6"><strong>Delivering to</strong><br>{escape(a["full_name"])}, {escape(a["house"])}, {escape(a["street"])}<br>'
             f'{escape(a["city"])}, {escape(a["state"])} {escape(a["pincode"])}</p>'
             f'{_button(base, "TRACK YOUR ORDER")}<p style="font-size:12px;color:#777777">Use your order number and this email address on the Track My Order page.</p>')
    owner_new_order(order, base)
    _spawn(_send, order, "confirmation", f"Your ShopyTide order #{order['order_number']} is confirmed",
                              _wrap("Order confirmed", inner, base), f"order-confirm-{order['order_number']}")


def status_update(order: dict, status: str, base: str):
    if status not in SHIPPING_STATUSES:
        return
    tr = order.get("tracking") or {}
    msg = {"Shipped": "Good news — your order is on its way!", "Out for Delivery": "Your order is out for delivery today.",
           "Delivered": "Your order has been delivered. We hope you love it!"}[status]
    track = (f'<p style="font-size:14px">Courier: <strong>{escape(tr.get("partner", ""))}</strong><br>Tracking ID: <strong>{escape(tr.get("tracking_id", ""))}</strong></p>'
             if tr.get("tracking_id") else "")
    inner = (f'<p style="font-size:14px;line-height:1.6">Hi {escape(order["address"]["full_name"])}, {msg}</p>'
             f'<p style="font-size:14px">Order <strong>#{escape(order["order_number"])}</strong> — status: <strong>{escape(status)}</strong></p>{track}'
             + (f'<p style="font-size:13px;color:#555555">Estimated delivery: {escape(order.get("estimated_delivery", ""))}</p>' if status != "Delivered" else "")
             + _button(base, "VIEW ORDER STATUS"))
    _spawn(_send, order, f"status-{status}", f"Your ShopyTide order #{order['order_number']} is {status.lower()}",
                              _wrap(status, inner, base), f"order-status-{order['order_number']}-{status.replace(' ', '-')}")


def _owner_emails() -> list[str]:
    return [e.strip() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()][:5]


def _send_owner(kind: str, ref: str, subject: str, html: str):
    to = _owner_emails()
    if not to:
        return
    try:
        send_email(to=to, subject=subject, html=html, idempotency_key=f"owner-{kind}-{ref}")
    except Exception as e:
        logger.warning("Owner alert %s %s failed: %s", kind, ref, getattr(e, "detail", e))


def owner_new_order(order: dict, base: str):
    a = order["address"]
    inner = (f'<p style="font-size:14px">A new order just arrived on ShopyTide.</p>'
             f'<p style="font-size:14px">Order <strong>#{escape(order["order_number"])}</strong> · {escape(order["payment_method"].upper())} '
             f'({escape(order["payment_status"].replace("_", " "))})<br>Customer: {escape(a["full_name"])} · {escape(order["email"])} · {escape(order.get("phone", ""))}<br>'
             f'Ship to: {escape(a["city"])}, {escape(a["state"])} {escape(a["pincode"])}</p>{_items(order)}'
             f'<p style="margin:24px 0"><a href="{base}/admin/orders" style="background:#111111;color:#D4AF37;padding:12px 22px;text-decoration:none;font-weight:bold;font-size:13px">OPEN ORDERS IN ADMIN</a></p>')
    _spawn(_send_owner, "order", order["order_number"], f"New order #{order['order_number']} · {_plain_inr(order['total'])}",
                                    _wrap("New order received", inner, base))


def owner_new_ticket(ticket: dict, base: str):
    inner = (f'<p style="font-size:14px">A customer raised a support ticket.</p>'
             f'<p style="font-size:14px">Ticket <strong>{escape(ticket["ticket_id"])}</strong> · {escape(ticket["category"])}<br>'
             f'From: {escape(ticket["name"])} · {escape(ticket["email"])}{(" · " + escape(ticket["phone"])) if ticket.get("phone") else ""}'
             f'{("<br>Order: " + escape(ticket["order_number"])) if ticket.get("order_number") else ""}</p>'
             f'<p style="font-size:14px;line-height:1.6;background:#f6f6f6;padding:12px;white-space:pre-wrap">{escape(ticket["message"])}</p>'
             f'<p style="margin:24px 0"><a href="{base}/admin/customers" style="background:#111111;color:#D4AF37;padding:12px 22px;text-decoration:none;font-weight:bold;font-size:13px">VIEW TICKETS IN ADMIN</a></p>')
    _spawn(_send_owner, "ticket", ticket["ticket_id"], f"New support ticket {ticket['ticket_id']} · {ticket['category']}",
                                    _wrap("New support ticket", inner, base))


def _plain_inr(v: float) -> str:
    return f"Rs {v:,.2f}"
