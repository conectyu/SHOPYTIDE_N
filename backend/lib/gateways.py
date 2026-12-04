"""Razorpay + Paytm gateway calls. Credentials are read from env at call time and never leave the backend."""
import hashlib
import hmac
import json
import os

import httpx
from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

RZP_API = "https://api.razorpay.com/v1"


def razorpay_configured() -> bool:
    return bool(os.environ.get("RAZORPAY_KEY_ID") and os.environ.get("RAZORPAY_KEY_SECRET"))


def paytm_configured() -> bool:
    return all(os.environ.get(k) for k in ("PAYTM_MID", "PAYTM_MERCHANT_KEY", "PAYTM_WEBSITE"))


def gateway_mode(name: str) -> str:
    if name == "razorpay":
        kid = os.environ.get("RAZORPAY_KEY_ID", "")
        return "live" if kid.startswith("rzp_live_") else "test"
    return "live" if os.environ.get("PAYTM_ENVIRONMENT", "staging").lower() in {"prod", "production", "live"} else "test"


def _rzp_auth():
    return (os.environ["RAZORPAY_KEY_ID"], os.environ["RAZORPAY_KEY_SECRET"])


def _map_err(r: httpx.Response, gateway: str):
    if r.status_code in (401, 403):
        raise HTTPException(502, f"{gateway} credentials were rejected. Please contact support.")
    if r.status_code == 429:
        raise HTTPException(503, f"{gateway} is busy. Please retry in a moment.")
    if r.status_code >= 400:
        raise HTTPException(502, f"{gateway} could not process the request.")


async def razorpay_create_order(amount_paise: int, receipt: str, notes: dict) -> dict:
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f"{RZP_API}/orders", auth=_rzp_auth(),
                         json={"amount": amount_paise, "currency": "INR", "receipt": receipt[:40], "notes": notes})
    _map_err(r, "Razorpay")
    return r.json()


async def razorpay_fetch_payment(payment_id: str) -> dict:
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(f"{RZP_API}/payments/{payment_id}", auth=_rzp_auth())
    _map_err(r, "Razorpay")
    return r.json()


async def razorpay_refund(payment_id: str, amount_paise: int, idem: str) -> dict:
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(f"{RZP_API}/payments/{payment_id}/refund", auth=_rzp_auth(),
                         headers={"X-Refund-Idempotency": idem}, json={"amount": amount_paise})
    _map_err(r, "Razorpay")
    return r.json()


def razorpay_signature_ok(order_id: str, payment_id: str, signature: str) -> bool:
    expected = hmac.new(os.environ["RAZORPAY_KEY_SECRET"].encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


def razorpay_webhook_ok(raw: bytes, signature: str) -> bool:
    secret = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
    if not secret:
        return False
    expected = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


# ---------------- Paytm ----------------
def paytm_host() -> str:
    return "https://securegw.paytm.in" if gateway_mode("paytm") == "live" else "https://securegw-stage.paytm.in"


async def _paytm_sign(body: dict) -> str:
    from paytmchecksum import PaytmChecksum
    return await run_in_threadpool(PaytmChecksum.generateSignature, json.dumps(body, separators=(",", ":")),
                                   os.environ["PAYTM_MERCHANT_KEY"])


def paytm_verify(params: dict, checksum: str) -> bool:
    from paytmchecksum import PaytmChecksum
    try:
        return bool(PaytmChecksum.verifySignature(params, os.environ["PAYTM_MERCHANT_KEY"], checksum))
    except Exception:
        return False


async def _paytm_post(path: str, body: dict) -> dict:
    sig = await _paytm_sign(body)
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(paytm_host() + path, json={"body": body, "head": {"signature": sig}})
    _map_err(r, "Paytm")
    return r.json()


async def paytm_initiate(order_id: str, amount: str, callback_url: str, cust_id: str) -> dict:
    mid = os.environ["PAYTM_MID"]
    body = {"requestType": "Payment", "mid": mid, "websiteName": os.environ["PAYTM_WEBSITE"], "orderId": order_id,
            "callbackUrl": callback_url, "txnAmount": {"value": amount, "currency": "INR"}, "userInfo": {"custId": cust_id}}
    sig = await _paytm_sign(body)
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f"{paytm_host()}/theia/api/v1/initiateTransaction?mid={mid}&orderId={order_id}",
                         json={"body": body, "head": {"signature": sig}})
    _map_err(r, "Paytm")
    token = r.json().get("body", {}).get("txnToken")
    if not token:
        raise HTTPException(502, "Paytm could not start this payment. Please retry.")
    return {"mid": mid, "txn_token": token, "host": paytm_host(),
            "script_url": f"{paytm_host()}/merchantpgpui/checkoutjs/merchants/{mid}.js"}


async def paytm_status(order_id: str) -> dict:
    data = await _paytm_post("/v3/order/status", {"mid": os.environ["PAYTM_MID"], "orderId": order_id})
    return data.get("body", {})


async def paytm_refund(order_id: str, txn_id: str, amount: str, ref_id: str) -> dict:
    data = await _paytm_post("/refund/apply", {"mid": os.environ["PAYTM_MID"], "orderId": order_id, "refId": ref_id,
                                               "txnId": txn_id, "txnType": "REFUND", "refundAmount": amount})
    return data.get("body", {})
