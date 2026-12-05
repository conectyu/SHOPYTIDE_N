"""ShopyTide backend — a Flask application.

All routes live under /api. `flask_app` is the Flask app; `app` wraps it for the platform's
ASGI process manager (uvicorn server:app), which serves WSGI apps through asgiref's adapter.
For a plain WSGI server use:  gunicorn server:flask_app
"""
import logging
import os
import threading
from pathlib import Path

from asgiref.wsgi import WsgiToAsgi
from dotenv import load_dotenv
from flask import Flask, request

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from clerk_auth import clerk_router  # noqa: E402
from lib.db import db, ensure_indexes  # noqa: E402
from lib.web import HTTPException, Response, Router, json_response  # noqa: E402
from routers import admin, catalog, orders  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

flask_app = Flask(__name__)
flask_app.json.ensure_ascii = False
api_router = Router(prefix="/api")


@api_router.get("/")
def root():
    return {"message": "ShopyTide API"}


@api_router.get("/sitemap.xml")
def sitemap():
    base = os.environ.get("APP_URL", "").rstrip("/")
    paths = ["/", "/shop", "/new-arrivals", "/trending", "/best-sellers", "/men", "/women", "/accessories", "/jewellery",
             "/footwear", "/essentials", "/gadgets", "/about", "/contact", "/faq", "/track-order"]
    paths += [f"/category/{c['slug']}" for c in db.categories.find({}, {"slug": 1})]
    paths += [f"/product/{p['slug']}" for p in db.products.find({"archived": {"$ne": True}}, {"slug": 1})]
    xml = "".join(f"<url><loc>{base}{p}</loc></url>" for p in paths)
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{xml}</urlset>',
                    media_type="application/xml")


api_router.include_router(catalog.router)
api_router.include_router(orders.router)
api_router.include_router(admin.router)
api_router.register(flask_app)
clerk_router.register(flask_app)


@flask_app.errorhandler(HTTPException)
def _http_error(e: HTTPException):
    return json_response({"detail": e.detail}, e.status_code)


@flask_app.errorhandler(404)
def _not_found(_e):
    return json_response({"detail": "Not Found"}, 404)


@flask_app.errorhandler(405)
def _method_not_allowed(_e):
    return json_response({"detail": "Method Not Allowed"}, 405)


@flask_app.errorhandler(Exception)
def _server_error(e: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.path)
    return json_response({"detail": "Internal Server Error"}, 500)


_ORIGINS = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]


@flask_app.after_request
def _cors(resp):
    origin = request.headers.get("Origin")
    if origin and ("*" in _ORIGINS or origin in _ORIGINS):
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Allow-Credentials"] = "true"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        resp.headers["Access-Control-Allow-Headers"] = request.headers.get("Access-Control-Request-Headers", "*")
        resp.headers["Vary"] = "Origin"
    return resp


# Warm the Google Sheet cache without blocking startup.
threading.Thread(target=ensure_indexes, daemon=True).start()

app = WsgiToAsgi(flask_app)
