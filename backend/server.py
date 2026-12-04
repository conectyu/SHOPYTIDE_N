import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, APIRouter
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from lib.db import client, db, ensure_indexes  # noqa: E402
from clerk_auth import clerk_router  # noqa: E402
from routers import catalog, orders, admin  # noqa: E402


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(ensure_indexes())
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan, title="ShopyTide API")
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "ShopyTide API"}


@api_router.get("/sitemap.xml")
async def sitemap():
    from fastapi.responses import Response
    base = os.environ.get("APP_URL", "").rstrip("/")
    paths = ["/", "/shop", "/new-arrivals", "/trending", "/best-sellers", "/men", "/women", "/accessories", "/jewellery",
             "/footwear", "/essentials", "/gadgets", "/about", "/contact", "/faq", "/track-order"]
    paths += [f"/category/{c['slug']}" async for c in db.categories.find({}, {"slug": 1})]
    paths += [f"/product/{p['slug']}" async for p in db.products.find({"archived": {"$ne": True}}, {"slug": 1})]
    xml = "".join(f"<url><loc>{base}{p}</loc></url>" for p in paths)
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{xml}</urlset>',
                    media_type="application/xml")


api_router.include_router(catalog.router)
api_router.include_router(orders.router)
api_router.include_router(admin.router)
app.include_router(clerk_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Include the router in the main app (must stay last)
app.include_router(api_router)
