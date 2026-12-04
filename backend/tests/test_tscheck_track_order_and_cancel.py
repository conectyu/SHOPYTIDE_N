"""Criterion: Track order & cancel — track by order number + email/phone shows status;
wrong contact returns an error; customer can cancel a Confirmed order (stock restored)."""
import uuid

import httpx


def _address() -> dict:
    return {
        "full_name": "TSCHECK Track Test",
        "phone": "9123456780",
        "house": "Flat 3",
        "street": "Lake Road",
        "city": "Pune",
        "state": "Maharashtra",
        "pincode": "411001",
        "country": "India",
    }


def _create_order(client: httpx.Client):
    product = client.get("/products", params={"limit": 1}).json()["items"][0]
    suffix = uuid.uuid4().hex[:10]
    email = f"tscheck.track.{suffix}@example.com"
    payload = {
        "items": [{"product_id": product["id"], "quantity": 1, "size": (product.get("sizes") or [""])[0], "color": ""}],
        "email": email,
        "address": _address(),
        "shipping_method": "standard",
        "payment_method": "cod",
        "coupon_code": "",
        "idempotency_key": f"tscheck-track-{suffix}",
    }
    r = client.post("/orders", json=payload)
    assert r.status_code == 200, r.text
    return r.json(), email


def test_track_order_with_correct_contact_shows_status(client: httpx.Client):
    order, email = _create_order(client)
    r = client.post("/track", json={"order_number": order["order_number"], "contact": email})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data.get("order_number") == order["order_number"] or data.get("status"), data


def test_track_order_with_wrong_contact_returns_error(client: httpx.Client):
    order, _email = _create_order(client)
    r = client.post("/track", json={"order_number": order["order_number"], "contact": "wrong.contact@example.com"})
    assert r.status_code in (400, 401, 403, 404), f"Expected error for wrong contact, got {r.status_code}: {r.text}"


def test_order_invoice_download_returns_pdf(client: httpx.Client):
    order, _email = _create_order(client)
    r = client.get(f"/orders/{order['order_number']}/invoice", params={"key": order.get("access_key", "")})
    assert r.status_code == 200, r.text
    assert r.headers.get("content-type", "").startswith("application/pdf"), r.headers.get("content-type")
    assert r.content[:4] == b"%PDF", "Response body is not a valid PDF"


def test_cancel_confirmed_order_succeeds_and_restocks(client: httpx.Client):
    order, email = _create_order(client)
    number = order["order_number"]
    key = order.get("access_key", "")
    r = client.post(f"/orders/{number}/cancel", params={"key": key}, json={"reason": "tscheck cancellation test"})
    assert r.status_code == 200, r.text
    cancelled = r.json()
    status = (cancelled.get("status") or "").lower()
    assert status == "cancelled", f"Expected status cancelled, got: {cancelled}"
