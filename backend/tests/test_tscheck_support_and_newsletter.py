"""Criterion: Support, newsletter — contact form creates a ticket with ID TKT-XXXXXX;
newsletter requires consent (handled client-side, so backend only receives email)."""
import uuid

import httpx


def test_support_contact_creates_ticket(client: httpx.Client):
    suffix = uuid.uuid4().hex[:10]
    payload = {
        "name": f"TSCHECK Support {suffix}",
        "email": f"tscheck.support.{suffix}@example.com",
        "phone": "9876500000",
        "order_number": "",
        "category": "general",
        "message": "TSCHECK automated test message for support ticket creation flow.",
    }
    r = client.post("/support", json=payload)
    assert r.status_code == 200, r.text
    data = r.json()
    ticket_id = data.get("ticket_id") or data.get("id") or ""
    assert ticket_id.upper().startswith("TKT-"), f"Expected ticket id like TKT-XXXXXX, got: {data}"


def test_newsletter_signup_accepts_valid_email(client: httpx.Client):
    suffix = uuid.uuid4().hex[:10]
    r = client.post("/newsletter", json={"email": f"tscheck.news.{suffix}@example.com", "consent": True})
    assert r.status_code in (200, 201), r.text


def test_newsletter_signup_requires_consent(client: httpx.Client):
    suffix = uuid.uuid4().hex[:10]
    r = client.post("/newsletter", json={"email": f"tscheck.news.noconsent.{suffix}@example.com"})
    assert r.status_code == 422, f"Expected validation error without consent, got {r.status_code}: {r.text}"
