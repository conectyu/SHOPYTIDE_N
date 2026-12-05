"""Google Sheets–backed document store with a small Mongo-like async API.

Each collection is one tab of the ShopyTide spreadsheet; row 1 holds the column names.
All tabs are read with one batchGet and cached in memory (refreshed every CACHE_TTL
seconds so edits made directly in the sheet show up); every write is written straight
back to its row before the call returns. No database is involved.
"""
import asyncio
import json
import logging
import os
import re
import time
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from urllib.parse import quote

import httpx

logger = logging.getLogger(__name__)


class DuplicateKeyError(Exception):
    """A unique field (order number, idempotency key, slug…) already exists."""
CONNECTORS_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
SHEETS = "https://sheets.googleapis.com/v4/spreadsheets"
CACHE_TTL = 30

# Column order per tab. Types: s text, n number, i integer, b TRUE/FALSE, d date-time,
# l list (" | " separated), c colours ("Name:#hex | …"), j JSON. Unknown fields go to "extra".
SCHEMA: dict[str, list[tuple[str, str]]] = {
    "products": [("id", "s"), ("name", "s"), ("slug", "s"), ("category", "s"), ("subcategory", "s"), ("brand", "s"), ("price", "n"), ("mrp", "n"),
                 ("discount_pct", "n"), ("sku", "s"), ("stock", "i"), ("sizes", "l"), ("colors", "c"), ("images", "l"), ("description", "s"),
                 ("highlights", "l"), ("tags", "l"), ("gst_rate", "n"), ("featured", "b"), ("new_arrival", "b"), ("best_seller", "b"), ("trending", "b"),
                 ("archived", "b"), ("popularity", "n"), ("rating_avg", "n"), ("rating_count", "i"), ("weight_g", "n"), ("dimensions", "s"),
                 ("shipping_info", "s"), ("seo_title", "s"), ("seo_description", "s"), ("supplier_id", "s"), ("supplier_sku", "s"),
                 ("supplier_price", "n"), ("is_demo", "b"), ("created_at", "d")],
    "categories": [("slug", "s"), ("name", "s"), ("description", "s"), ("image", "s"), ("subcategories", "l"), ("sort", "i")],
    "orders": [("order_number", "s"), ("created_at", "d"), ("status", "s"), ("payment_method", "s"), ("payment_status", "s"), ("total", "n"),
               ("email", "s"), ("phone", "s"), ("subtotal", "n"), ("discount", "n"), ("coupon_code", "s"), ("shipping", "n"), ("shipping_method", "s"),
               ("cod_fee", "n"), ("tax_included", "n"), ("estimated_delivery", "s"), ("address", "j"), ("items", "j"), ("tracking", "j"),
               ("supplier", "j"), ("refund", "j"), ("return_reason", "s"), ("history", "j"), ("user_id", "s"), ("access_key", "s"),
               ("idempotency_key", "s"), ("payment_attempts", "j"), ("notifications", "j")],
    "payments": [("order_number", "s"), ("created_at", "d"), ("gateway", "s"), ("amount", "n"), ("status", "s"), ("payment_id", "s"),
                 ("transaction_id", "s"), ("refund_status", "s"), ("refund_amount", "n"), ("reason", "s")],
    "coupons": [("code", "s"), ("type", "s"), ("value", "n"), ("min_cart", "n"), ("max_discount", "n"), ("usage_limit", "i"), ("used_count", "i"),
                ("expires_at", "s"), ("free_shipping", "b"), ("active", "b"), ("description", "s")],
    "tickets": [("ticket_id", "s"), ("created_at", "d"), ("status", "s"), ("category", "s"), ("name", "s"), ("email", "s"), ("phone", "s"),
                ("order_number", "s"), ("message", "s"), ("notes", "j")],
    "newsletter": [("email", "s"), ("consent", "b"), ("created_at", "d")],
    "users": [("user_id", "s"), ("email", "s"), ("name", "s"), ("phone", "s"), ("role", "s"), ("status", "s"), ("env", "s"), ("created_at", "d"),
              ("addresses", "j"), ("cart", "j"), ("wishlist", "l")],
    "suppliers": [("id", "s"), ("name", "s"), ("contact_person", "s"), ("email", "s"), ("phone", "s"), ("address", "s"), ("notes", "s"),
                  ("active", "b"), ("created_at", "d")],
    "reviews": [("id", "s"), ("product_id", "s"), ("product_name", "s"), ("product_slug", "s"), ("user_id", "s"), ("author", "s"), ("rating", "i"),
                ("title", "s"), ("body", "s"), ("verified", "b"), ("status", "s"), ("created_at", "d")],
    "settings": [("id", "s"), ("announcements", "j"), ("hero", "j"), ("offer", "j"), ("newsletter", "j"), ("social", "j"), ("whatsapp_number", "s"),
                 ("business", "j"), ("shipping", "j"), ("cod", "j"), ("payments", "j"), ("tracking", "j"), ("faqs", "j"), ("policies", "j")],
    "webhook_events": [("id", "s"), ("gateway", "s"), ("event", "s"), ("created_at", "d")],
}
TAB_NAMES = {"products": "Products", "categories": "Categories", "orders": "Orders", "payments": "Payments", "coupons": "Coupons",
             "tickets": "Support Tickets", "newsletter": "Newsletter", "users": "Customers", "suppliers": "Suppliers", "reviews": "Reviews",
             "settings": "Settings", "webhook_events": "Webhook Events"}
UNIQUE = {"products": ["id", "slug"], "categories": ["slug"], "orders": ["order_number", "idempotency_key"], "coupons": ["code"],
          "tickets": ["ticket_id"], "newsletter": ["email"], "users": ["user_id"], "suppliers": ["id"], "reviews": ["id"],
          "settings": ["id"], "webhook_events": ["id"]}


def headers(coll: str) -> list[str]:
    return [f for f, _ in SCHEMA[coll]] + ["extra"]


# ---------- cell <-> value ----------
def to_cell(v, t: str):
    if v is None:
        return ""
    if t == "b":
        return "TRUE" if v else "FALSE"
    if t in ("n", "i"):
        return v if isinstance(v, (int, float)) else str(v)
    if t == "d":
        if isinstance(v, datetime):
            return (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).isoformat()
        return str(v)
    if t == "l":
        return " | ".join(str(x) for x in v) if isinstance(v, list) else str(v)
    if t == "c":
        return " | ".join(f"{c.get('name', '')}:{c.get('hex', '')}" for c in v) if isinstance(v, list) else str(v)
    if t == "j":
        return json.dumps(v, default=str, ensure_ascii=False)
    s = str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@") else s  # keep text as text (no formula injection)


def from_cell(raw, t: str):
    if raw is None or raw == "":
        return [] if t in ("l", "c") else False if t == "b" else "" if t == "s" else None
    s = str(raw).strip() if not isinstance(raw, (int, float, bool)) else raw
    try:
        if t == "b":
            return s if isinstance(s, bool) else str(s).upper() in ("TRUE", "YES", "1", "Y")
        if t == "n":
            f = float(str(s).replace(",", "").replace("₹", ""))
            return int(f) if f.is_integer() else f
        if t == "i":
            return int(float(str(s).replace(",", "")))
        if t == "d":
            d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
            return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
        if t == "l":
            return [x.strip() for x in re.split(r"\s*\|\s*|\n", str(s)) if x.strip()]
        if t == "c":
            out = []
            for part in re.split(r"\s*\|\s*", str(s)):
                if part.strip():
                    name, _, hx = part.partition(":")
                    out.append({"name": name.strip(), "hex": hx.strip() or "#888888"})
            return out
        if t == "j":
            return json.loads(s)
    except (ValueError, TypeError):
        logger.warning("Bad %s cell value %r", t, raw)
        return None
    return str(s)


# ---------- query engine ----------
def _values(doc, path: str):
    cur = [doc]
    for part in path.split("."):
        nxt = []
        for c in cur:
            if isinstance(c, dict) and part in c:
                nxt.append(c[part])
            elif isinstance(c, list):
                nxt.extend(x[part] for x in c if isinstance(x, dict) and part in x)
        cur = nxt
    return cur


def _cmp(a, b, op):
    try:
        if isinstance(a, datetime) and isinstance(b, datetime):
            a, b = (a if a.tzinfo else a.replace(tzinfo=timezone.utc)), (b if b.tzinfo else b.replace(tzinfo=timezone.utc))
        return {"$gt": a > b, "$gte": a >= b, "$lt": a < b, "$lte": a <= b}[op]
    except TypeError:
        return False


def _eq(v, target):
    return v == target or (isinstance(v, list) and target in v)


def _match_val(vals, cond) -> bool:
    if isinstance(cond, dict) and any(k.startswith("$") for k in cond):
        for op, arg in cond.items():
            if op == "$options":
                continue
            if op == "$in":
                ok = any(_eq(v, a) for v in vals for a in arg) or (None in arg and not vals)
            elif op == "$nin":
                ok = not any(_eq(v, a) for v in vals for a in arg)
            elif op == "$ne":
                ok = not any(_eq(v, arg) for v in vals)
            elif op == "$exists":
                ok = bool(vals) == bool(arg)
            elif op == "$regex":
                rx = re.compile(arg, re.I if "i" in cond.get("$options", "") else 0)
                ok = any(rx.search(x) for v in vals for x in (v if isinstance(v, list) else [v]) if isinstance(x, str))
            elif op in ("$gt", "$gte", "$lt", "$lte"):
                ok = any(_cmp(v, arg, op) for v in vals if v is not None)
            else:
                raise NotImplementedError(op)
            if not ok:
                return False
        return True
    if cond is None:
        return not vals or all(v is None for v in vals)
    return any(_eq(v, cond) for v in vals)


def match(doc: dict, q: dict | None) -> bool:
    for k, cond in (q or {}).items():
        if k == "$or":
            if not any(match(doc, sub) for sub in cond):
                return False
        elif k == "$and":
            if not all(match(doc, sub) for sub in cond):
                return False
        elif not _match_val(_values(doc, k), cond):
            return False
    return True


def project(doc: dict, proj: dict | None) -> dict:
    d = {k: deepcopy(v) for k, v in doc.items() if not k.startswith("__")}
    if not proj:
        return d
    inc = [k for k, v in proj.items() if v and k != "_id"]
    if inc:
        return {k: d[k] for k in inc if k in d}
    return {k: v for k, v in d.items() if proj.get(k, 1)}


def _set_path(doc, path, value):
    parts = path.split(".")
    for p in parts[:-1]:
        doc = doc.setdefault(p, {})
    doc[parts[-1]] = value


def _get_path(doc, path):
    for p in path.split("."):
        doc = doc.get(p) if isinstance(doc, dict) else None
    return doc


def apply_update(doc: dict, upd: dict, inserting=False):
    for op, fields in upd.items():
        for k, v in fields.items():
            if op == "$set":
                _set_path(doc, k, deepcopy(v))
            elif op == "$setOnInsert":
                if inserting:
                    _set_path(doc, k, deepcopy(v))
            elif op == "$inc":
                _set_path(doc, k, (_get_path(doc, k) or 0) + v)
            elif op == "$push":
                cur = _get_path(doc, k) or []
                _set_path(doc, k, cur + (deepcopy(v["$each"]) if isinstance(v, dict) and "$each" in v else [deepcopy(v)]))
            elif op == "$unset":
                doc.pop(k, None)
            else:
                raise NotImplementedError(op)


class _Result:
    def __init__(self, matched=0, modified=0, upserted_id=None, deleted=0, inserted_id=None):
        self.matched_count, self.modified_count, self.upserted_id = matched, modified, upserted_id
        self.deleted_count, self.inserted_id = deleted, inserted_id


class Cursor:
    def __init__(self, coll: "Collection", q, proj):
        self.coll, self.q, self.proj, self._sort, self._skip, self._limit = coll, q, proj, [], 0, 0

    def sort(self, key, direction=1):
        self._sort = key if isinstance(key, list) else [(key, direction)]
        return self

    def skip(self, n):
        self._skip = n
        return self

    def limit(self, n):
        self._limit = n
        return self

    async def _run(self):
        docs = [d for d in await self.coll._docs() if match(d, self.q)]
        for key, direction in reversed(self._sort):
            docs.sort(key=lambda d: (_get_path(d, key) is None, _sortable(_get_path(d, key))), reverse=direction < 0)
        docs = docs[self._skip:]
        if self._limit:
            docs = docs[: self._limit]
        return [project(d, self.proj) for d in docs]

    async def to_list(self, length=None):
        out = await self._run()
        return out[:length] if length else out

    def __aiter__(self):
        async def gen():
            for d in await self._run():
                yield d
        return gen()


def _sortable(v):
    if isinstance(v, datetime):
        return v.timestamp()
    if isinstance(v, bool):
        return int(v)
    return v if isinstance(v, (int, float)) else (str(v).lower() if v is not None else "")


class _Agg:
    def __init__(self, coll, pipeline):
        self.coll, self.pipeline = coll, pipeline

    async def to_list(self, length=None):
        docs = await self.coll.find({}).to_list()
        for stage in self.pipeline:
            if "$match" in stage:
                docs = [d for d in docs if match(d, stage["$match"])]
            elif "$group" in stage:
                spec = stage["$group"]
                key_expr = spec["_id"]
                groups: dict = {}
                for d in docs:
                    key = _get_path(d, key_expr[1:]) if isinstance(key_expr, str) else key_expr
                    groups.setdefault(key, []).append(d)
                docs = []
                for key, members in groups.items():
                    row = {"_id": key}
                    for out, acc in spec.items():
                        if out == "_id":
                            continue
                        (op, expr), = acc.items()
                        vals = [(expr if not isinstance(expr, str) else _get_path(m, expr[1:])) for m in members]
                        vals = [v for v in vals if isinstance(v, (int, float))]
                        row[out] = sum(vals) if op == "$sum" else (sum(vals) / len(vals) if vals else 0)
                    docs.append(row)
        return docs[:length] if length else docs


class Collection:
    def __init__(self, store: "SheetStore", name: str):
        self.store, self.name = store, name

    async def _docs(self):
        await self.store.refresh()
        return self.store.data.get(self.name, [])

    def find(self, q=None, proj=None):
        return Cursor(self, q or {}, proj)

    async def find_one(self, q=None, proj=None, sort=None):
        c = self.find(q, proj)
        if sort:
            c.sort(sort)
        r = await c.limit(1).to_list(1)
        return r[0] if r else None

    async def count_documents(self, q=None):
        return sum(1 for d in await self._docs() if match(d, q or {}))

    def aggregate(self, pipeline):
        return _Agg(self, pipeline)

    def _check_unique(self, doc, ignore=None):
        for f in UNIQUE.get(self.name, []):
            v = doc.get(f)
            if v in (None, ""):
                continue
            if any(o is not ignore and o.get(f) == v for o in self.store.data.get(self.name, [])):
                raise DuplicateKeyError(f"{self.name}.{f} duplicate {v!r}")

    async def insert_one(self, doc: dict):
        async with self.store.lock:
            await self.store.refresh(locked=True)
            new = {k: deepcopy(v) for k, v in doc.items() if k != "_id"}
            self._check_unique(new)
            await self.store.write_new(self.name, new)
        return _Result(inserted_id=new.get("id") or str(uuid.uuid4()))

    async def update_one(self, q, upd, upsert=False):
        return await self._update(q, upd, upsert, many=False)

    async def update_many(self, q, upd):
        return await self._update(q, upd, False, many=True)

    async def _update(self, q, upd, upsert, many):
        async with self.store.lock:
            await self.store.refresh(locked=True)
            docs = [d for d in self.store.data.get(self.name, []) if match(d, q)]
            if not many:
                docs = docs[:1]
            if not docs and upsert:
                new = {k: deepcopy(v) for k, v in q.items() if not k.startswith("$") and not isinstance(v, dict)}
                apply_update(new, upd, inserting=True)
                self._check_unique(new)
                await self.store.write_new(self.name, new)
                return _Result(0, 0, upserted_id=new.get("id") or "upserted")
            changed = []
            for d in docs:
                before = json.dumps(project(d, None), default=str, sort_keys=True)
                trial = deepcopy(d)
                apply_update(trial, upd)
                if json.dumps(project(trial, None), default=str, sort_keys=True) != before:
                    self._check_unique(trial, ignore=d)
                    d.clear()
                    d.update(trial)
                    changed.append(d)
            if changed:
                await self.store.write_rows(self.name, changed)
            return _Result(len(docs), len(changed))

    async def delete_one(self, q):
        async with self.store.lock:
            await self.store.refresh(locked=True)
            for d in self.store.data.get(self.name, []):
                if match(d, q):
                    await self.store.clear_row(self.name, d)
                    self.store.data[self.name].remove(d)
                    return _Result(deleted=1)
        return _Result(deleted=0)

    async def create_indexes(self, *_a, **_k):  # no-op: uniqueness is enforced in insert/update
        return []


class SheetStore:
    def __init__(self):
        self.data: dict[str, list[dict]] = {}
        self.next_row: dict[str, int] = {}
        self.cols: dict[str, list[str]] = {}
        self.loaded_at = 0.0
        self.lock = asyncio.Lock()
        self._refresh_lock = asyncio.Lock()
        self._token: tuple[str, float] = ("", 0.0)

    # ----- config / auth -----
    @property
    def sheet_id(self) -> str:
        sid = os.environ.get("SHEETS_SPREADSHEET_ID", "")
        if not sid:
            raise RuntimeError("SHEETS_SPREADSHEET_ID is not set")
        return sid

    async def _bearer(self, fresh=False) -> str:
        tok, exp = self._token
        if tok and not fresh and time.time() < exp - 60:
            return tok
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post(CONNECTORS_BASE.rstrip("/") + "/connectors/v2/access-token",
                             headers={"Authorization": f"Bearer {os.environ['EMERGENT_LLM_KEY']}"},
                             json={"connection_id": os.environ["GOOGLE_SHEETS_CONNECTION_ID"]})
        body = r.json()
        if r.status_code != 200:
            raise RuntimeError(f"Google Sheets connection error: {body.get('code')}: {body.get('message')}")
        try:
            exp = datetime.fromisoformat(body["expires_at"].replace("Z", "+00:00")).timestamp()
        except (KeyError, AttributeError, ValueError):
            exp = time.time() + 300
        self._token = (body["access_token"], exp)
        return body["access_token"]

    async def api(self, method: str, path: str, **kw) -> dict:
        for fresh in (False, True):
            tok = await self._bearer(fresh)
            async with httpx.AsyncClient(timeout=30) as c:
                r = await c.request(method, f"{SHEETS}/{self.sheet_id}{path}", headers={"Authorization": f"Bearer {tok}"}, **kw)
            if r.status_code == 429:
                await asyncio.sleep(2)
                continue
            if r.status_code != 401:
                break
        if r.status_code >= 400:
            logger.error("Sheets %s %s -> %s %s", method, path, r.status_code, r.text[:300])
            raise RuntimeError(f"Google Sheets request failed ({r.status_code})")
        return r.json() if r.content else {}

    # ----- load -----
    async def refresh(self, locked=False, force=False):
        if not force and time.time() - self.loaded_at < CACHE_TTL:
            return
        async with self._refresh_lock:
            if not force and time.time() - self.loaded_at < CACHE_TTL:
                return
            if locked:
                await self._load()
            else:
                async with self.lock:
                    await self._load()

    async def _load(self):
        ranges = "&".join("ranges=" + quote(f"'{TAB_NAMES[c]}'!A1:AZ5000") for c in SCHEMA)
        res = await self.api("GET", f"/values:batchGet?{ranges}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING")
        data, nxt, cols = {}, {}, {}
        for coll, vr in zip(SCHEMA, res.get("valueRanges", [])):
            rows = vr.get("values", [])
            head = [str(h).strip() for h in (rows[0] if rows else headers(coll))]
            types = dict(SCHEMA[coll])
            docs = []
            for i, row in enumerate(rows[1:], start=2):
                if not any(str(x).strip() for x in row):
                    continue
                d: dict = {}
                for h, raw in zip(head, row + [""] * (len(head) - len(row))):
                    if not h:
                        continue
                    if h == "extra":
                        if raw:
                            try:
                                d.update(json.loads(raw))
                            except ValueError:
                                pass
                        continue
                    d[h] = from_cell(raw, types.get(h, "s"))
                d["__row"] = i
                docs.append(d)
            data[coll], nxt[coll], cols[coll] = docs, max(len(rows) + 1, 2), head
        self.data, self.next_row, self.cols, self.loaded_at = data, nxt, cols, time.time()

    # ----- write -----
    def _row_values(self, coll: str, doc: dict) -> list:
        types = dict(SCHEMA[coll])
        head = self.cols.get(coll) or headers(coll)
        known = set(head)
        extra = {k: v for k, v in doc.items() if k not in known and not k.startswith("__") and k != "_id"}
        out = []
        for h in head:
            if h == "extra":
                out.append(json.dumps(extra, default=str, ensure_ascii=False) if extra else "")
            else:
                out.append(to_cell(doc.get(h), types.get(h, "s")) if h else "")
        return out

    async def write_rows(self, coll: str, docs: list[dict]):
        tab = TAB_NAMES[coll]
        body = {"valueInputOption": "RAW", "data": [{"range": f"'{tab}'!A{d['__row']}", "values": [self._row_values(coll, d)]} for d in docs]}
        await self.api("POST", "/values:batchUpdate", json=body)

    async def write_new(self, coll: str, doc: dict):
        doc["__row"] = self.next_row.get(coll, 2)
        await self.write_rows(coll, [doc])
        self.next_row[coll] = doc["__row"] + 1
        self.data.setdefault(coll, []).append(doc)

    async def clear_row(self, coll: str, doc: dict):
        rng = quote(f"'{TAB_NAMES[coll]}'!A{doc['__row']}:AZ{doc['__row']}")
        await self.api("POST", f"/values/{rng}:clear")


class SheetDB:
    def __init__(self):
        self.store = SheetStore()
        self._colls: dict[str, Collection] = {}

    def __getattr__(self, name) -> Collection:
        if name.startswith("_") or name == "store":
            raise AttributeError(name)
        if name not in SCHEMA:
            raise AttributeError(f"Unknown collection {name}")
        return self._colls.setdefault(name, Collection(self.store, name))

    def __getitem__(self, name) -> Collection:
        return self.__getattr__(name)
