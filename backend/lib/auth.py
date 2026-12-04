"""Roles on top of Clerk identity. Role list is code; each person's role lives in db.users."""
import os
from datetime import datetime, timezone
from typing import Optional

import requests
from fastapi import Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from clerk_auth import require_user
from lib.db import db

ROLES = ["admin", "customer"]
DEFAULT_ROLE = "customer"
RETIRED_ROLES: dict[str, str] = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


def _clerk_user(user_id: str) -> dict:
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    return r.json()


async def _load_member(uid: str) -> dict:
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role") or not member.get("email"):
        cu = await run_in_threadpool(_clerk_user, uid)
        admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
        verified = [e["email_address"].lower() for e in cu.get("email_addresses", [])
                    if (e.get("verification") or {}).get("status") == "verified"]
        primary = next((e["email_address"] for e in cu.get("email_addresses", [])
                        if e.get("id") == cu.get("primary_email_address_id")), verified[0] if verified else "")
        name = " ".join(x for x in [cu.get("first_name"), cu.get("last_name")] if x) or primary.split("@")[0]
        role = (member or {}).get("role") or ("admin" if any(e in admins for e in verified) else DEFAULT_ROLE)
        await db.users.update_one(
            {"user_id": uid},
            {"$set": {"email": primary, "role": role},
             "$setOnInsert": {"user_id": uid, "name": name, "phone": "", "addresses": [], "cart": [], "wishlist": [],
                              "status": "active", "created_at": datetime.now(timezone.utc)}},
            upsert=True)
        member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    if member.get("status") == "blocked":
        raise HTTPException(status_code=403, detail="Account disabled. Please contact support.")
    return {**member, "env": ENV, "role": effective_role(member.get("role"))}


async def current_member(user: dict = Depends(require_user)) -> dict:
    return await _load_member(user["user_id"])


async def optional_member(request: Request) -> Optional[dict]:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer ") or not os.environ.get("CLERK_SECRET_KEY"):
        return None
    try:
        user = require_user(request)
    except HTTPException:
        return None
    return await _load_member(user["user_id"])


async def require_admin(member: dict = Depends(current_member)) -> dict:
    if member["role"] != "admin":
        raise HTTPException(status_code=403, detail="Not allowed")
    return member
