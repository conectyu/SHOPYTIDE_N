"""Dev helper: ensure Clerk test users exist, write session tokens to /app/tests/test-results/tokens.json and sign-in tickets."""
import json, os, sys, urllib.parse, urllib.request, asyncio
sys.path.insert(0, "/app/backend")
from dotenv import load_dotenv; load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]
def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method,
                                 headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))
out = {}
for role in ("admin", "customer"):
    email = f"{role}+clerk_test@example.com"
    found = bapi("/users?email_address=" + urllib.parse.quote(email), None, "GET")
    u = found[0] if found else bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True})
    s = bapi("/sessions", {"user_id": u["id"]})
    out[role] = {"id": u["id"], "email": email, "token": bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3000})["jwt"],
                 "ticket": bapi("/sign_in_tokens", {"user_id": u["id"], "expires_in_seconds": 1800})["token"]}
os.makedirs("/app/tests/test-results", exist_ok=True)
json.dump(out, open("/app/tests/test-results/tokens.json", "w"))
from lib.db import db
async def m():
    for role, v in out.items():
        await db.users.update_one({"user_id": v["id"]}, {"$set": {"role": role, "env": "preview", "email": v["email"], "status": "active"},
                                  "$setOnInsert": {"name": role.title() + " Tester", "phone": "", "addresses": [], "cart": [], "wishlist": []}}, upsert=True)
asyncio.run(m()); print("ok")
