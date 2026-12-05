"""Shared data handle — the store lives in the owner's Google Sheet (no database).

`db.<collection>` exposes a small Mongo-style async API (find/find_one/insert_one/update_one/…)
implemented in lib/sheetdb.py on top of the Google Sheets API via the Emergent connector.
"""
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

from lib.sheetdb import SheetDB  # noqa: E402

db = SheetDB()


class _NoClient:
    def close(self):
        pass


client = _NoClient()


async def ensure_indexes() -> None:
    """Warm the sheet cache at startup (uniqueness is enforced by the sheet store itself)."""
    try:
        await db.store.refresh(force=True)
    except Exception as exc:  # never block boot; requests retry the load
        import logging
        logging.getLogger(__name__).error("Initial Google Sheet load failed: %s", exc)
