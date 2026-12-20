import json
import os
import time
from typing import Optional
import httpx
from dotenv import load_dotenv
from catalog_defaults import DEFAULT_STORE_SETTINGS, DEFAULT_SEED_PRODUCTS

load_dotenv()

_http_client = httpx.Client(timeout=8.0)
_sb_ready_cache: dict[str, object] = {"ready": None, "ts": 0.0}


def is_supabase_api_configured() -> bool:
    url = (os.getenv("SUPABASE_URL") or "").strip()
    key = (os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_PUBLISHABLE_KEY") or "").strip()
    return bool(url.startswith("https://") and key and "your_key" not in key and "your-project" not in url)


def _headers(prefer: Optional[str] = None) -> dict:
    key = (os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_PUBLISHABLE_KEY") or "").strip()
    h = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }
    if prefer:
        h["Prefer"] = prefer
    return h


def _rest_url(table: str) -> str:
    base = (os.getenv("SUPABASE_URL") or "").strip().rstrip("/")
    return f"{base}/rest/v1/{table}"


def sb_tables_ready(force: bool = False) -> bool:
    if not is_supabase_api_configured():
        return False
    now = time.time()
    cached = _sb_ready_cache.get("ready")
    if not force and cached is not None and (now - float(_sb_ready_cache.get("ts", 0.0))) < 5.0:
        return bool(cached)
    try:
        r = _http_client.get(_rest_url("products"), headers=_headers(), params={"select": "id", "limit": "1"}, timeout=4.0)
        ready = r.status_code == 200
        _sb_ready_cache["ready"] = ready
        _sb_ready_cache["ts"] = now
        return ready
    except Exception:
        _sb_ready_cache["ready"] = False
        _sb_ready_cache["ts"] = now
        return False


def sb_select(table: str, params: Optional[dict] = None) -> Optional[list]:
    if not is_supabase_api_configured():
        return None
    try:
        r = _http_client.get(_rest_url(table), headers=_headers(), params=params or {}, timeout=8.0)
        if r.status_code == 200:
            return r.json()
        return None
    except Exception:
        return None


def sb_insert(table: str, row: dict | list[dict]) -> Optional[dict | list[dict]]:
    if not is_supabase_api_configured():
        return None
    try:
        r = _http_client.post(_rest_url(table), headers=_headers("return=representation"), json=row, timeout=10.0)
        if r.status_code in (200, 201):
            data = r.json()
            if isinstance(row, list):
                return data
            return data[0] if isinstance(data, list) and data else data
        return None
    except Exception:
        return None


def sb_upsert(table: str, row: dict, on_conflict: str = "id") -> Optional[dict]:
    if not is_supabase_api_configured():
        return None
    try:
        r = _http_client.post(
            _rest_url(table),
            headers=_headers("resolution=merge-duplicates,return=representation"),
            params={"on_conflict": on_conflict},
            json=row,
            timeout=8.0,
        )
        if r.status_code in (200, 201):
            data = r.json()
            return data[0] if isinstance(data, list) and data else data
        return None
    except Exception:
        return None


def sb_update(table: str, match: dict, fields: dict) -> Optional[dict]:
    if not is_supabase_api_configured():
        return None
    try:
        params = {k: f"eq.{v}" for k, v in match.items()}
        r = _http_client.patch(_rest_url(table), headers=_headers("return=representation"), params=params, json=fields, timeout=8.0)
        if r.status_code in (200, 204):
            data = r.json() if r.content else []
            if isinstance(data, list):
                return data[0] if data else None
            return data
        return None
    except Exception:
        return None


def sb_delete(table: str, match: dict) -> bool:
    if not is_supabase_api_configured():
        return False
    try:
        params = {k: f"eq.{v}" for k, v in match.items()}
        r = _http_client.delete(_rest_url(table), headers=_headers("return=representation"), params=params, timeout=8.0)
        if r.status_code in (200, 204):
            data = r.json() if r.content else []
            return bool(data) if isinstance(data, list) else True
        return False
    except Exception:
        return False


def ensure_supabase_seeded() -> None:
    if not sb_tables_ready():
        return
    settings_rows = sb_select("store_settings", {"select": "id", "id": "eq.1", "limit": "1"})
    if settings_rows is not None and len(settings_rows) == 0:
        sb_upsert("store_settings", dict(DEFAULT_STORE_SETTINGS), on_conflict="id")

    prod_rows = sb_select("products", {"select": "id", "limit": "1"})
    if prod_rows is not None and len(prod_rows) == 0:
        batch = [
            {
                "id": pid,
                "title": title,
                "department": dept,
                "subcategory": sub,
                "price": price,
                "mrp": mrp,
                "description": desc,
                "size_stock": json.dumps(ss),
                "colors": json.dumps(cols),
                "images": json.dumps(imgs),
                "is_new": is_new,
                "is_featured": is_feat,
            }
            for pid, title, dept, sub, price, mrp, desc, ss, cols, imgs, is_new, is_feat in DEFAULT_SEED_PRODUCTS
        ]
        sb_insert("products", batch)


def serialize_supabase_product(row: dict) -> dict:
    raw_stock = row.get("size_stock")
    size_stock = json.loads(raw_stock) if isinstance(raw_stock, str) else (raw_stock or {})
    raw_colors = row.get("colors")
    colors = json.loads(raw_colors) if isinstance(raw_colors, str) else (raw_colors or [])
    raw_images = row.get("images")
    images = json.loads(raw_images) if isinstance(raw_images, str) else (raw_images or [])
    return {
        "id": row["id"],
        "title": row["title"],
        "department": row["department"],
        "subcategory": row["subcategory"],
        "price": int(row["price"]),
        "mrp": int(row.get("mrp") or 0),
        "description": row.get("description") or "",
        "size_stock": size_stock,
        "total_stock": sum(int(v) for v in size_stock.values()),
        "colors": colors,
        "images": images,
        "is_new": bool(row.get("is_new", True)),
        "is_featured": bool(row.get("is_featured", False)),
    }
