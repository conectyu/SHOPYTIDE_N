"""Criterion: Guest COD checkout end-to-end — order creation, confirmation fields, and
idempotency-key replay returning the SAME order (no duplicate created)."""
import uuid

import httpx


def _address(suffix: str) -> dict:
    return {
        "full_name": f"TSCHECK Guest {suffix}",
        "phone": "9876543210",
        "house": "Flat 12B",
        "street": "MG Road",
        "landmark": "Near Park",
        "city": "Mumbai",
        "state": "Maharashtra",
        "pincode": "400001",
        "country": "India",
    }


def _checkout_payload(client: httpx.Client, idem_key: str, suffix: str) -> dict:
    product = client.get("/products", params={"limit": 1}).json()["items"][0]
    return {
        "items": [{
            "product_id": product["id"],
            "quantity": 1,
            "size": (product.get("sizes") or [""])[0],
            "color": (product.get("colors") or [{}])[0].get("name", "") if product.get("colors") else "",
        }],
        "email": f"tscheck.guest.{suffix}@example.com",
        "address": _address(suffix),
        "shipping_method": "standard",
        "payment_method": "cod",
        "coupon_code": "",
        "idempotency_key": idem_key,
    }


def test_guest_cod_order_created_with_confirmed_status(client: httpx.Client):
    suffix = uuid.uuid4().hex[:10]
    idem_key = f"tscheck-{suffix}"
    payload = _checkout_payload(client, idem_key, suffix)
    r = client.post("/orders", json=payload)
    assert r.status_code == 200, r.text
    order = r.json()
    assert order.get("order_number"), order
    status = (order.get("status") or "").lower()
    assert status in ("confirmed", "placed", "pending"), f"Unexpected initial status: {order}"


def test_double_submit_same_idempotency_key_returns_same_order(client: httpx.Client):
    suffix = uuid.uuid4().hex[:10]
    idem_key = f"tscheck-{suffix}"
    payload = _checkout_payload(client, idem_key, suffix)

    r1 = client.post("/orders", json=payload)
    assert r1.status_code == 200, r1.text
    order1 = r1.json()

    r2 = client.post("/orders", json=payload)
    assert r2.status_code == 200, r2.text
    order2 = r2.json()

    assert order1["order_number"] == order2["order_number"], (
        f"Idempotency key replay created a different order: {order1.get('order_number')} != {order2.get('order_number')}"
    )
