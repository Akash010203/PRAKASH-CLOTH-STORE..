import os
import time
from datetime import datetime
from dotenv import load_dotenv
from catalog_defaults import DEFAULT_STORE_SETTINGS, DEFAULT_SEED_PRODUCTS

load_dotenv()

_mongo_client = None
_mongo_db = None
_mongo_retry_after = 0.0


def is_mongo_configured() -> bool:
    uri = (os.getenv("MONGODB_URI") or "").strip()
    return bool(uri and "<db_password>" not in uri and "<password>" not in uri)


def get_mongo_db():
    global _mongo_client, _mongo_db, _mongo_retry_after
    if not is_mongo_configured():
        return None
    if time.time() < _mongo_retry_after:
        return None
    if _mongo_db is None:
        try:
            from pymongo import MongoClient
            uri = os.getenv("MONGODB_URI", "").strip()
            db_name = (os.getenv("MONGODB_DB_NAME") or "prakash_cloth_store").strip()
            _mongo_client = MongoClient(
                uri,
                serverSelectionTimeoutMS=2000,
                connectTimeoutMS=2000,
                socketTimeoutMS=2000,
            )
            _mongo_db = _mongo_client[db_name]
            _mongo_db["products"].create_index("id", unique=True)
            seed_mongo_if_empty(_mongo_db)
        except Exception:
            _mongo_client = None
            _mongo_db = None
            _mongo_retry_after = time.time() + 120.0
            return None
    return _mongo_db


DEFAULT_SETTINGS_DOC = {"_id": "default", **DEFAULT_STORE_SETTINGS}
MONGO_SEED_PRODUCTS = DEFAULT_SEED_PRODUCTS


def seed_mongo_if_empty(db):
    if db["store_settings"].count_documents({"_id": "default"}) == 0:
        db["store_settings"].insert_one(dict(DEFAULT_SETTINGS_DOC))
    if db["products"].count_documents({}) == 0:
        now = datetime.utcnow()
        docs = []
        for pid, title, dept, sub, price, mrp, desc, stock, cols, imgs, is_new, is_feat in MONGO_SEED_PRODUCTS:
            docs.append({
                "id": pid,
                "title": title,
                "department": dept,
                "subcategory": sub,
                "price": price,
                "mrp": mrp,
                "description": desc,
                "size_stock": stock,
                "colors": cols,
                "images": imgs,
                "is_new": is_new,
                "is_featured": is_feat,
                "created_at": now,
            })
        db["products"].insert_many(docs)


def serialize_mongo_product(doc: dict) -> dict:
    size_stock = doc.get("size_stock") or {}
    return {
        "id": doc["id"],
        "title": doc["title"],
        "department": doc["department"],
        "subcategory": doc["subcategory"],
        "price": int(doc["price"]),
        "mrp": int(doc.get("mrp") or 0),
        "description": doc.get("description") or "",
        "size_stock": size_stock,
        "total_stock": sum(int(v) for v in size_stock.values()),
        "colors": doc.get("colors") or [],
        "images": doc.get("images") or [],
        "is_new": bool(doc.get("is_new", True)),
        "is_featured": bool(doc.get("is_featured", False)),
    }
