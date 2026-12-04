"""Criterion: Product detail + cart — coupon TIDE10 (10%, min 1499, max 500) applies via /api/cart/quote,
invalid coupon returns an error."""
import httpx


def _get_cheap_and_expensive_product(client: httpx.Client):
    items = client.get("/products", params={"limit": 50}).json()["items"]
    return items


def test_coupon_tide10_applies_ten_percent(client: httpx.Client):
    items = _get_cheap_and_expensive_product(client)
    # find a product priced so that total with qty reaches >= 1499
    product = next(p for p in items if p["price"] >= 1499)
    payload = {
        "items": [{"product_id": product["id"], "quantity": 1, "size": (product.get("sizes") or [""])[0], "color": ""}],
        "coupon_code": "TIDE10",
        "pincode": "400001",
        "payment_method": "cod",
    }
    r = client.post("/cart/quote", json=payload)
    assert r.status_code == 200, r.text
    data = r.json()
    subtotal = data.get("subtotal") or data.get("items_total") or product["price"]
    discount = data.get("discount") or data.get("coupon_discount") or 0
    assert discount > 0, f"Expected coupon discount > 0, got {data}"
    expected = round(min(subtotal * 0.10, 500), 2)
    assert abs(discount - expected) <= 1, f"discount {discount} != expected {expected} (resp={data})"


def test_invalid_coupon_returns_error(client: httpx.Client):
    items = _get_cheap_and_expensive_product(client)
    product = items[0]
    payload = {
        "items": [{"product_id": product["id"], "quantity": 1, "size": (product.get("sizes") or [""])[0], "color": ""}],
        "coupon_code": "TSCHECK-INVALID-CODE-XYZ",
        "pincode": "400001",
        "payment_method": "cod",
    }
    r = client.post("/cart/quote", json=payload)
    # Either a 4xx, or a 200 with an explicit error/invalid flag and zero discount.
    if r.status_code == 200:
        data = r.json()
        discount = data.get("discount") or data.get("coupon_discount") or 0
        error = data.get("coupon_message") or data.get("coupon_error") or data.get("error")
        assert discount == 0 and (error not in (None, "")), f"Invalid coupon not rejected: {data}"
    else:
        assert r.status_code in (400, 404, 422), r.text
