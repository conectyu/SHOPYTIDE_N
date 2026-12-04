"""Criterion: Auth & admin protection — /api/admin/* returns 401 without a token.
403-for-customer-role is covered by the browser/admin-session checks (requires a live Clerk
customer token which pytest cannot mint); this file asserts the unauthenticated-rejection
contract that unlocks everything else."""
import httpx


def test_admin_orders_requires_auth(client: httpx.Client):
    r = client.get("/admin/orders")
    assert r.status_code == 401, f"Expected 401 without token, got {r.status_code}: {r.text}"


def test_admin_stats_requires_auth(client: httpx.Client):
    r = client.get("/admin/stats")
    assert r.status_code == 401, f"Expected 401 without token, got {r.status_code}: {r.text}"


def test_admin_products_write_requires_auth(client: httpx.Client):
    r = client.post("/admin/products", json={"name": "tscheck-should-not-be-created"})
    assert r.status_code in (401, 405), f"Expected 401 (or 405 if route differs), got {r.status_code}: {r.text}"


def test_admin_rejects_bogus_bearer_token(client: httpx.Client):
    r = client.get("/admin/orders", headers={"Authorization": "Bearer tscheck-bogus-token"})
    assert r.status_code in (401, 403), f"Expected rejection for bogus token, got {r.status_code}: {r.text}"
