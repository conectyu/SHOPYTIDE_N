# ShopyTide — living spec
Premium Indian fashion & lifestyle e-commerce + dropshipping store. Python Flask backend (NO database — data in Google Sheets), Vite React TS frontend (dark black/gold theme).

## Auth & roles
Emergent-managed Clerk (email+password, Google). Roles in db.users (`admin`/`customer`), first admin from ADMIN_EMAIL (verified email).
Frontend sends `Authorization: Bearer <Clerk token>` (lib/api.ts setTokenGetter). Admin routes /api/admin/* require admin. Guest checkout allowed.

## Data (Mongo collections)
products (96 demo items, is_demo=true, string uuid id, slug, category/subcategory, price/mrp/discount_pct, sizes, colors[{name,hex}], stock, gst_rate, flags featured/new_arrival/best_seller/trending, supplier_id/supplier_sku/supplier_price),
categories (12: men, women, accessories, jewellery, footwear, watches, bags, beauty, home-living, gadgets, travel, lifestyle),
users, orders (order_number, access_key for guest access, idempotency_key unique, items snapshot, totals, status history, tracking, supplier, refund, payment_attempts),
payments, coupons (TIDE10 10% min ₹1499 max ₹500; WELCOME200 ₹200 off min ₹1999; FREESHIP), suppliers (1 demo), reviews (only by customers with a Delivered order), tickets, newsletter, webhook_events, settings (single doc id=site: announcements, hero, offer(ends_at countdown), shipping, cod, payments toggles, business placeholders, faqs, policies overrides, social, whatsapp, tracking IDs).

## Pricing (server-side only, lib/shop.py price_cart)
Prices GST-inclusive (per-product gst_rate, tax shown as "includes GST"). Shipping ₹79, free ≥ ₹999 after discount; express ₹149. COD fee ₹49, COD max ₹5000, blocked pincodes configurable.

## Payments
COD fully working. Razorpay (orders API + signature verify + payment fetch + webhook HMAC + refunds) and Paytm (initiateTransaction + checksum + callback + v3 status + refund) implemented in lib/gateways.py but NOT CONFIGURED (env vars missing) → options disabled at checkout, backend returns 400/503. Env: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, PAYTM_MID, PAYTM_MERCHANT_KEY, PAYTM_WEBSITE, PAYTM_CALLBACK_URL, PAYTM_ENVIRONMENT.
Webhook: POST /api/payments/razorpay/webhook. Paytm callback: POST /api/payments/paytm/callback.

## Key flows
Browse/search/filter (/shop, /men… /category/:slug, /search?q=) → PDP (size/colour/qty, pincode check) → bag (localStorage, synced to user when signed in) → /cart coupon → /checkout 5 steps → order → /order-confirmation?order=&key= → /track-order (order no + email/phone).
Customer: cancel until Packed (restocks), return request when Delivered, invoice PDF. Admin: /admin dashboard, products CRUD/bulk, categories, orders status/tracking/supplier/refund, customers+tickets, payments, refunds, coupons, suppliers, shipments, CSV reports, content & settings editors.

## Emails (Emergent managed email, live)
backend/emailer.py + email_guard.py + lib/notify.py. Order confirmation sent on COD order creation and on first verified online payment;
status emails on admin change to Shipped / Out for Delivery / Delivered (includes courier + tracking ID). Fire-and-forget, idempotent keys,
result logged in order.notifications (shown in admin order detail). From name "ShopyTide", reply-to shopytide2025@gmail.com.
Owner alerts: new order (COD on create / online on first verified payment) and new support ticket emailed to ADMIN_EMAIL (lib/notify.py owner_new_order / owner_new_ticket).
Bag reminder: frontend BagReminder in Shell.tsx — if bag has items and last visit (localStorage st_last_seen) > 30 min ago, shows dismissible bottom banner (hidden on /cart, /checkout, /admin; dismiss per session).

## Storage: Google Sheets (no database)
All data lives in the owner's spreadsheet "ShopyTide Store" (https://docs.google.com/spreadsheets/d/1qB4Aag7ttul4SuINdeQcd3AfcpGldZ-tMcckFBuh_yE/edit),
reached via the Emergent Google Sheets connector (GOOGLE_SHEETS_CONNECTION_ID, SHEETS_SPREADSHEET_ID in backend/.env; token via EMERGENT_LLM_KEY).
lib/sheetdb.py = Mongo-style async API (find/sort/skip/limit, find_one, insert_one, update_one/many with $set/$inc/$push/$setOnInsert, upsert,
delete_one, count_documents, $match/$group aggregate) over tabs: Products, Categories, Orders, Payments, Coupons, Support Tickets, Newsletter,
Customers, Suppliers, Reviews, Settings, Webhook Events. Row 1 = headers; lists " | "-separated, colours "Name:#hex | …", nested data JSON,
unknown fields in "extra". One batchGet loads every tab, cached 30 s (owner's direct sheet edits appear within 30 s); writes go straight to the row.
Uniqueness (order_number, idempotency_key, slug, code…) enforced in-process. seed.py removed; Mongo no longer used.
Test tokens helper: python backend/tests/make_test_tokens.py -> /app/tests/test-results/tokens.json (session tokens + sign-in tickets).

## Backend framework: Flask
server.py builds `flask_app = Flask(...)`; `app = WsgiToAsgi(flask_app)` only so the platform's process manager (uvicorn server:app) can serve it
(plain WSGI: gunicorn server:flask_app). lib/web.py = small routing layer on Flask: Router(prefix, dependencies) with get/post/put/patch/delete,
Depends() for auth guards, Pydantic body validation (422 {"detail": [...]}) , typed path/query params, response_model filtering, HTTPException -> {"detail"}.
All code is synchronous (httpx.Client, threading.RLock in sheetdb, emails sent in background threads). FastAPI/Starlette/motor removed from requirements.
