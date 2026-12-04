"""Criterion: Razorpay/Paytm not configured — payment gateways config exposes them as disabled,
and placing an order with payment_method=razorpay/paytm is rejected with 400."""
import uuid

import httpx


def _address() -> dict:
    return {
        "full_name": "TSCHECK Gateway Test",
        "phone": "9876543210",
        "house": "Flat 1",
        "street": "Main Street",
        "city": "Mumbai",
        "state": "Maharashtra",
        "pincode": "400001",
        "country": "India",
    }


def test_payments_config_shows_razorpay_and_paytm_disabled(client: httpx.Client):
    r = client.get("/payments/config")
    assert r.status_code == 200, r.text
    data = r.json()
    for gw in ("razorpay", "paytm"):
        gw_cfg = data.get(gw)
        assert gw_cfg is not None, f"Missing {gw} key in payments config: {data}"
        # "enabled" means the feature exists in code; "configured" reflects whether the
        # env vars (keys/secrets) are actually present — that's what must be False here.
        configured = gw_cfg.get("configured") if isinstance(gw_cfg, dict) else gw_cfg
        assert configured in (False, None, 0), f"{gw} unexpectedly configured: {data}"


def test_create_order_with_razorpay_returns_400(client: httpx.Client):
    product = client.get("/products", params={"limit": 1}).json()["items"][0]
    suffix = uuid.uuid4().hex[:10]
    payload = {
        "items": [{"product_id": product["id"], "quantity": 1, "size": (product.get("sizes") or [""])[0], "color": ""}],
        "email": f"tscheck.gw.{suffix}@example.com",
        "address": _address(),
        "shipping_method": "standard",
        "payment_method": "razorpay",
        "coupon_code": "",
        "idempotency_key": f"tscheck-gw-{suffix}",
    }
    r = client.post("/orders", json=payload)
    assert r.status_code == 400, f"Expected 400 for unconfigured razorpay, got {r.status_code}: {r.text}"
    assert "razorpay" in r.text.lower() or "not configured" in r.text.lower(), r.text


def test_create_order_with_paytm_returns_400(client: httpx.Client):
    product = client.get("/products", params={"limit": 1}).json()["items"][0]
    suffix = uuid.uuid4().hex[:10]
    payload = {
        "items": [{"product_id": product["id"], "quantity": 1, "size": (product.get("sizes") or [""])[0], "color": ""}],
        "email": f"tscheck.gw.{suffix}@example.com",
        "address": _address(),
        "shipping_method": "standard",
        "payment_method": "paytm",
        "coupon_code": "",
        "idempotency_key": f"tscheck-gw-paytm-{suffix}",
    }
    r = client.post("/orders", json=payload)
    assert r.status_code == 400, f"Expected 400 for unconfigured paytm, got {r.status_code}: {r.text}"
