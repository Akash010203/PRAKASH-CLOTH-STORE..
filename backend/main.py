import hmac
import json
import os
import time
import uuid
from typing import Optional

import httpx
import jwt
from dotenv import load_dotenv
from fastapi import FastAPI, Depends, HTTPException, Header, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from datetime import datetime
from types import SimpleNamespace
from database import Base, engine, get_db, DB_BACKEND
from security import (
    check_admin_lock,
    check_rate_limit,
    clear_admin_failures,
    get_client_ip,
    is_valid_image_bytes,
    record_admin_failure,
)
from mongo_db import is_mongo_configured, get_mongo_db, serialize_mongo_product, DEFAULT_SETTINGS_DOC
from catalog_defaults import DEFAULT_STORE_SETTINGS
from supabase_client import (
    is_supabase_api_configured,
    sb_tables_ready,
    ensure_supabase_seeded,
    sb_select,
    sb_insert,
    sb_upsert,
    sb_update,
    sb_delete,
    serialize_supabase_product,
)
from cloudinary_storage import is_cloudinary_configured, upload_image_to_cloudinary
from models import Product, SaleRecord, PurchaseRecord, StoreSettings, UserSavedData, WebsiteOrder
from schemas import (
    ProductIn,
    SaleIn,
    PurchaseIn,
    SettingsIn,
    ChatRequest,
    UserSavedPayload,
    WebsiteOrderIn,
    RevenueAdjustIn,
    RevenueResetIn,
    SaleUpdateIn,
    PurchaseAdjustIn,
    PurchaseResetIn,
    PurchaseUpdateIn,
)
from rag import build_rag_system_prompt

load_dotenv()
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Prakash Cloth Store API", version="2.0.0")

raw_origins = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")
cors_origins = [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip()]
for dev_origin in ("http://localhost:3000", "http://127.0.0.1:3000"):
    if dev_origin not in cors_origins and not os.getenv("RENDER"):
        cors_origins.append(dev_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Admin-Email", "X-Admin-Password"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


def require_admin(
    request: Request,
    x_admin_email: Optional[str] = Header(default=None),
    x_admin_password: Optional[str] = Header(default=None),
):
    expected_email = (os.getenv("ADMIN_EMAIL") or "").strip().lower()
    expected_pw = os.getenv("ADMIN_PASSWORD") or ""
    if not expected_email or not expected_pw:
        raise HTTPException(
            status_code=503,
            detail="Admin access disabled until ADMIN_EMAIL and ADMIN_PASSWORD are configured",
        )
    ip = get_client_ip(request)
    locked, retry_sec = check_admin_lock(ip)
    if locked:
        raise HTTPException(
            status_code=429,
            detail="Too many failed admin attempts. Try again later.",
            headers={"Retry-After": str(retry_sec)},
        )
    given_email = (x_admin_email or "").strip().lower()
    given_pw = x_admin_password or ""
    email_ok = bool(given_email) and hmac.compare_digest(given_email.encode("utf-8"), expected_email.encode("utf-8"))
    pw_ok = bool(given_pw) and hmac.compare_digest(given_pw.encode("utf-8"), expected_pw.encode("utf-8"))
    if not (email_ok and pw_ok):
        record_admin_failure(ip)
        raise HTTPException(status_code=401, detail="Invalid admin email or password")
    clear_admin_failures(ip)


_jwks_client = None


def extract_clerk_user_id(authorization: Optional[str] = Header(default=None)) -> Optional[str]:
    """Verifies Clerk Bearer JWT with RS256 (PEM Public Key or JWKS) and returns user `sub`; returns None for Guest shoppers."""
    global _jwks_client
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    pem = os.getenv("CLERK_PEM_PUBLIC_KEY", "").replace(chr(92) + "n", chr(10)).strip()
    jwks_url = os.getenv("CLERK_JWKS_URL", "").strip()
    try:
        if pem:
            claims = jwt.decode(token, pem, algorithms=["RS256"], options={"verify_aud": False})
            return claims.get("sub")
        if jwks_url:
            if _jwks_client is None:
                _jwks_client = jwt.PyJWKClient(jwks_url)
            signing_key = _jwks_client.get_signing_key_from_jwt(token)
            claims = jwt.decode(token, signing_key.key, algorithms=["RS256"], options={"verify_aud": False})
            return claims.get("sub")
        return None
    except Exception:
        return None


def serialize_product(p: Product) -> dict:
    size_stock = json.loads(p.size_stock or "{}")
    return {
        "id": p.id,
        "title": p.title,
        "department": p.department,
        "subcategory": p.subcategory,
        "price": p.price,
        "mrp": p.mrp,
        "description": p.description,
        "size_stock": size_stock,
        "total_stock": sum(int(v) for v in size_stock.values()),
        "colors": json.loads(p.colors or "[]"),
        "images": json.loads(p.images or "[]"),
        "is_new": p.is_new,
        "is_featured": p.is_featured,
    }


@app.get("/api/health")
def health():
    sb_ready = sb_tables_ready(force=True) if is_supabase_api_configured() else False
    if sb_ready:
        db_type = "supabase"
    elif (mdb := get_mongo_db()) is not None:
        db_type = "mongodb_atlas"
    else:
        db_type = DB_BACKEND
    return {
        "status": "ok",
        "service": "Prakash Cloth Store FastAPI",
        "database": db_type,
        "supabase_configured": is_supabase_api_configured(),
        "supabase_tables_ready": sb_ready,
        "mongodb_configured": is_mongo_configured(),
        "image_storage": "cloudinary" if is_cloudinary_configured() else "local",
        "admin_configured": bool((os.getenv("ADMIN_EMAIL") or "").strip() and os.getenv("ADMIN_PASSWORD")),
    }


# ==================== PRODUCTS & SIZE-WISE STOCK ====================
@app.get("/api/products")
def list_products(db: Session = Depends(get_db)):
    if sb_tables_ready():
        ensure_supabase_seeded()
        sb_rows = sb_select("products", {"select": "*", "order": "created_at.desc"})
        if sb_rows is not None:
            return [serialize_supabase_product(r) for r in sb_rows]
    mdb = get_mongo_db()
    if mdb is not None:
        docs = list(mdb["products"].find({}).sort("created_at", -1))
        return [serialize_mongo_product(d) for d in docs]
    items = db.query(Product).order_by(Product.created_at.desc()).all()
    return [serialize_product(p) for p in items]


@app.post("/api/products", dependencies=[Depends(require_admin)])
def create_product(payload: ProductIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        row = {
            "id": f"p_{uuid.uuid4().hex[:8]}",
            "title": payload.title.strip(),
            "department": payload.department,
            "subcategory": payload.subcategory,
            "price": payload.price,
            "mrp": payload.mrp,
            "description": payload.description,
            "size_stock": json.dumps(payload.size_stock),
            "colors": json.dumps(payload.colors),
            "images": json.dumps(payload.images),
            "is_new": payload.is_new,
            "is_featured": payload.is_featured,
        }
        created = sb_insert("products", row)
        if created is not None:
            return serialize_supabase_product(created)
    mdb = get_mongo_db()
    if mdb is not None:
        doc = {
            "id": f"p_{uuid.uuid4().hex[:8]}",
            "title": payload.title.strip(),
            "department": payload.department,
            "subcategory": payload.subcategory,
            "price": payload.price,
            "mrp": payload.mrp,
            "description": payload.description,
            "size_stock": payload.size_stock,
            "colors": payload.colors,
            "images": payload.images,
            "is_new": payload.is_new,
            "is_featured": payload.is_featured,
            "created_at": datetime.utcnow(),
        }
        mdb["products"].insert_one(doc)
        return serialize_mongo_product(doc)
    prod = Product(
        id=f"p_{uuid.uuid4().hex[:8]}",
        title=payload.title.strip(),
        department=payload.department,
        subcategory=payload.subcategory,
        price=payload.price,
        mrp=payload.mrp,
        description=payload.description,
        size_stock=json.dumps(payload.size_stock),
        colors=json.dumps(payload.colors),
        images=json.dumps(payload.images),
        is_new=payload.is_new,
        is_featured=payload.is_featured,
    )
    db.add(prod)
    db.commit()
    db.refresh(prod)
    return serialize_product(prod)


@app.put("/api/products/{product_id}", dependencies=[Depends(require_admin)])
def update_product(product_id: str, payload: ProductIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        upd = {
            "title": payload.title.strip(),
            "department": payload.department,
            "subcategory": payload.subcategory,
            "price": payload.price,
            "mrp": payload.mrp,
            "description": payload.description,
            "size_stock": json.dumps(payload.size_stock),
            "colors": json.dumps(payload.colors),
            "images": json.dumps(payload.images),
            "is_new": payload.is_new,
            "is_featured": payload.is_featured,
        }
        updated = sb_update("products", {"id": product_id}, upd)
        if not updated:
            raise HTTPException(status_code=404, detail="Product not found")
        return serialize_supabase_product(updated)
    mdb = get_mongo_db()
    if mdb is not None:
        upd = {
            "title": payload.title.strip(),
            "department": payload.department,
            "subcategory": payload.subcategory,
            "price": payload.price,
            "mrp": payload.mrp,
            "description": payload.description,
            "size_stock": payload.size_stock,
            "colors": payload.colors,
            "images": payload.images,
            "is_new": payload.is_new,
            "is_featured": payload.is_featured,
        }
        res = mdb["products"].update_one({"id": product_id}, {"$set": upd})
        if res.matched_count == 0:
            raise HTTPException(status_code=404, detail="Product not found")
        return serialize_mongo_product(mdb["products"].find_one({"id": product_id}))
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    prod.title = payload.title.strip()
    prod.department = payload.department
    prod.subcategory = payload.subcategory
    prod.price = payload.price
    prod.mrp = payload.mrp
    prod.description = payload.description
    prod.size_stock = json.dumps(payload.size_stock)
    prod.colors = json.dumps(payload.colors)
    prod.images = json.dumps(payload.images)
    prod.is_new = payload.is_new
    prod.is_featured = payload.is_featured
    db.commit()
    db.refresh(prod)
    return serialize_product(prod)


@app.delete("/api/products/{product_id}", dependencies=[Depends(require_admin)])
def delete_product(product_id: str, db: Session = Depends(get_db)):
    if sb_tables_ready():
        if not sb_delete("products", {"id": product_id}):
            raise HTTPException(status_code=404, detail="Product not found")
        return {"deleted": True}
    mdb = get_mongo_db()
    if mdb is not None:
        res = mdb["products"].delete_one({"id": product_id})
        if res.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Product not found")
        return {"deleted": True}
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(prod)
    db.commit()
    return {"deleted": True}


@app.post("/api/upload", dependencies=[Depends(require_admin)])
async def upload_image(file: UploadFile = File(...)):
    content = await file.read()
    valid, ext_or_err = is_valid_image_bytes(content, file.filename or "garment.jpg")
    if not valid:
        raise HTTPException(status_code=400, detail=ext_or_err)
    if is_cloudinary_configured():
        try:
            return upload_image_to_cloudinary(content, file.filename or f"garment{ext_or_err}")
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Cloudinary upload failed: {exc}")
    fname = f"prod-{int(time.time())}-{uuid.uuid4().hex[:6]}{ext_or_err}"
    dest = os.path.join("uploads", fname)
    with open(dest, "wb") as f:
        f.write(content)
    return {"url": f"/uploads/{fname}", "storage": "local"}


# ==================== SALES & PURCHASES LEDGER ====================
@app.get("/api/sales", dependencies=[Depends(require_admin)])
def list_sales(db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("sales", {"select": "*", "order": "created_at.desc"}) or []
        return [{
            "id": r["id"],
            "product_id": r["product_id"],
            "product_title": r["product_title"],
            "size": r["size"],
            "qty": r["qty"],
            "unit_price": r["unit_price"],
            "discount_percent": r.get("discount_percent", 0) or 0,
            "total_amount": r["total_amount"],
            "customer_name": r["customer_name"],
            "channel": r.get("channel", "WhatsApp"),
            "created_at": str(r.get("created_at", "")),
        } for r in rows]
    mdb = get_mongo_db()
    if mdb is not None:
        rows = list(mdb["sales"].find({}).sort("created_at", -1))
        return [{
            "id": r.get("id", str(r["_id"])),
            "product_id": r["product_id"],
            "product_title": r["product_title"],
            "size": r["size"],
            "qty": r["qty"],
            "unit_price": r["unit_price"],
            "discount_percent": r.get("discount_percent", 0),
            "total_amount": r["total_amount"],
            "customer_name": r["customer_name"],
            "channel": r.get("channel", "WhatsApp"),
            "created_at": r["created_at"].isoformat() if hasattr(r["created_at"], "isoformat") else str(r["created_at"]),
        } for r in rows]
    rows = db.query(SaleRecord).order_by(SaleRecord.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "product_id": r.product_id,
            "product_title": r.product_title,
            "size": r.size,
            "qty": r.qty,
            "unit_price": r.unit_price,
            "discount_percent": r.discount_percent or 0,
            "total_amount": r.total_amount,
            "customer_name": r.customer_name,
            "channel": r.channel,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@app.post("/api/sales", dependencies=[Depends(require_admin)])
def record_sale(payload: SaleIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("products", {"select": "*", "id": f"eq.{payload.product_id}", "limit": "1"}) or []
        if not rows:
            raise HTTPException(status_code=404, detail="Product not found")
        prod = serialize_supabase_product(rows[0])
        size_stock = dict(prod["size_stock"])
        avail = int(size_stock.get(payload.size, 0))
        if payload.qty > avail:
            raise HTTPException(status_code=400, detail=f"Only {avail} units available in {payload.size}")
        size_stock[payload.size] = avail - payload.qty
        sb_update("products", {"id": payload.product_id}, {"size_stock": json.dumps(size_stock)})
        disc_pct = max(0, min(80, int(payload.discount_percent or 0)))
        discounted_unit = round(int(prod["price"]) * (1 - disc_pct / 100.0))
        total_amount = discounted_unit * payload.qty
        created = sb_insert("sales", {
            "product_id": prod["id"],
            "product_title": prod["title"],
            "size": payload.size,
            "qty": payload.qty,
            "unit_price": discounted_unit,
            "discount_percent": disc_pct,
            "total_amount": total_amount,
            "customer_name": payload.customer_name,
            "channel": payload.channel,
            "clerk_user_id": payload.clerk_user_id,
        })
        return {"id": created.get("id") if created else None, "remaining_size_stock": size_stock[payload.size], "total_amount": total_amount}
    mdb = get_mongo_db()
    if mdb is not None:
        prod = mdb["products"].find_one({"id": payload.product_id})
        if not prod:
            raise HTTPException(status_code=404, detail="Product not found")
        size_stock = dict(prod.get("size_stock") or {})
        avail = int(size_stock.get(payload.size, 0))
        if payload.qty > avail:
            raise HTTPException(status_code=400, detail=f"Only {avail} units available in {payload.size}")
        size_stock[payload.size] = avail - payload.qty
        mdb["products"].update_one({"id": payload.product_id}, {"$set": {"size_stock": size_stock}})
        disc_pct = max(0, min(80, int(payload.discount_percent or 0)))
        discounted_unit = round(int(prod["price"]) * (1 - disc_pct / 100.0))
        rec_id = f"s_{uuid.uuid4().hex[:8]}"
        total_amount = discounted_unit * payload.qty
        mdb["sales"].insert_one({
            "id": rec_id,
            "product_id": prod["id"],
            "product_title": prod["title"],
            "size": payload.size,
            "qty": payload.qty,
            "unit_price": discounted_unit,
            "discount_percent": disc_pct,
            "total_amount": total_amount,
            "customer_name": payload.customer_name,
            "channel": payload.channel,
            "clerk_user_id": payload.clerk_user_id,
            "created_at": datetime.utcnow(),
        })
        return {"id": rec_id, "remaining_size_stock": size_stock[payload.size], "total_amount": total_amount}
    prod = db.query(Product).filter(Product.id == payload.product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    size_stock = json.loads(prod.size_stock or "{}")
    avail = int(size_stock.get(payload.size, 0))
    if payload.qty > avail:
        raise HTTPException(status_code=400, detail=f"Only {avail} units available in {payload.size}")
    size_stock[payload.size] = avail - payload.qty
    prod.size_stock = json.dumps(size_stock)

    disc_pct = max(0, min(80, int(payload.discount_percent or 0)))
    discounted_unit = round(prod.price * (1 - disc_pct / 100.0))
    rec = SaleRecord(
        product_id=prod.id,
        product_title=prod.title,
        size=payload.size,
        qty=payload.qty,
        unit_price=discounted_unit,
        discount_percent=disc_pct,
        total_amount=discounted_unit * payload.qty,
        customer_name=payload.customer_name,
        channel=payload.channel,
        clerk_user_id=payload.clerk_user_id,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "remaining_size_stock": size_stock[payload.size], "total_amount": rec.total_amount}


@app.get("/api/purchases", dependencies=[Depends(require_admin)])
def list_purchases(db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("purchases", {"select": "*", "order": "created_at.desc"}) or []
        return [{
            "id": r["id"],
            "product_id": r["product_id"],
            "product_title": r["product_title"],
            "size": r["size"],
            "qty": r["qty"],
            "unit_cost": r["unit_cost"],
            "total_cost": r["total_cost"],
            "supplier_name": r["supplier_name"],
            "created_at": str(r.get("created_at", "")),
        } for r in rows]
    mdb = get_mongo_db()
    if mdb is not None:
        rows = list(mdb["purchases"].find({}).sort("created_at", -1))
        return [{
            "id": r.get("id", str(r["_id"])),
            "product_id": r["product_id"],
            "product_title": r["product_title"],
            "size": r["size"],
            "qty": r["qty"],
            "unit_cost": r["unit_cost"],
            "total_cost": r["total_cost"],
            "supplier_name": r["supplier_name"],
            "created_at": r["created_at"].isoformat() if hasattr(r["created_at"], "isoformat") else str(r["created_at"]),
        } for r in rows]
    rows = db.query(PurchaseRecord).order_by(PurchaseRecord.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "product_id": r.product_id,
            "product_title": r.product_title,
            "size": r.size,
            "qty": r.qty,
            "unit_cost": r.unit_cost,
            "total_cost": r.total_cost,
            "supplier_name": r.supplier_name,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@app.post("/api/purchases", dependencies=[Depends(require_admin)])
def record_purchase(payload: PurchaseIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("products", {"select": "*", "id": f"eq.{payload.product_id}", "limit": "1"}) or []
        if not rows:
            raise HTTPException(status_code=404, detail="Product not found")
        prod = serialize_supabase_product(rows[0])
        size_stock = dict(prod["size_stock"])
        size_stock[payload.size] = int(size_stock.get(payload.size, 0)) + payload.qty
        sb_update("products", {"id": payload.product_id}, {"size_stock": json.dumps(size_stock)})
        total_cost = payload.unit_cost * payload.qty
        created = sb_insert("purchases", {
            "product_id": prod["id"],
            "product_title": prod["title"],
            "size": payload.size,
            "qty": payload.qty,
            "unit_cost": payload.unit_cost,
            "total_cost": total_cost,
            "supplier_name": payload.supplier_name,
        })
        return {"id": created.get("id") if created else None, "updated_size_stock": size_stock[payload.size], "total_cost": total_cost}
    mdb = get_mongo_db()
    if mdb is not None:
        prod = mdb["products"].find_one({"id": payload.product_id})
        if not prod:
            raise HTTPException(status_code=404, detail="Product not found")
        size_stock = dict(prod.get("size_stock") or {})
        size_stock[payload.size] = int(size_stock.get(payload.size, 0)) + payload.qty
        mdb["products"].update_one({"id": payload.product_id}, {"$set": {"size_stock": size_stock}})
        rec_id = f"pu_{uuid.uuid4().hex[:8]}"
        total_cost = payload.unit_cost * payload.qty
        mdb["purchases"].insert_one({
            "id": rec_id,
            "product_id": prod["id"],
            "product_title": prod["title"],
            "size": payload.size,
            "qty": payload.qty,
            "unit_cost": payload.unit_cost,
            "total_cost": total_cost,
            "supplier_name": payload.supplier_name,
            "created_at": datetime.utcnow(),
        })
        return {"id": rec_id, "updated_size_stock": size_stock[payload.size], "total_cost": total_cost}
    prod = db.query(Product).filter(Product.id == payload.product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    size_stock = json.loads(prod.size_stock or "{}")
    size_stock[payload.size] = int(size_stock.get(payload.size, 0)) + payload.qty
    prod.size_stock = json.dumps(size_stock)

    rec = PurchaseRecord(
        product_id=prod.id,
        product_title=prod.title,
        size=payload.size,
        qty=payload.qty,
        unit_cost=payload.unit_cost,
        total_cost=payload.unit_cost * payload.qty,
        supplier_name=payload.supplier_name,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "updated_size_stock": size_stock[payload.size], "total_cost": rec.total_cost}


def _is_website_channel(channel: str) -> bool:
    ch = (channel or "").strip().lower()
    return any(tag in ch for tag in ("website", "whatsapp", "online", "web"))


def _compute_analytics_dict(products: list[dict], sales: list[dict], purchases: list[dict], pending_orders: int = 0) -> dict:
    total_units = 0
    inventory_value = 0
    for p in products:
        ss = json.loads(p["size_stock"]) if isinstance(p.get("size_stock"), str) else (p.get("size_stock") or {})
        units = sum(int(v) for v in ss.values())
        total_units += units
        inventory_value += units * int(p.get("price", 0))

    revenue = sum(int(s.get("total_amount", 0)) for s in sales)
    sales_units = sum(int(s.get("qty", 0)) for s in sales)
    web_sales = [s for s in sales if _is_website_channel(str(s.get("channel", "")))]
    web_rev = sum(int(s.get("total_amount", 0)) for s in web_sales)
    web_units = sum(int(s.get("qty", 0)) for s in web_sales)

    cost = sum(int(pu.get("total_cost", 0)) for pu in purchases)
    purch_units = sum(int(pu.get("qty", 0)) for pu in purchases)

    return {
        "total_products": len(products),
        "total_units": total_units,
        "inventory_value": inventory_value,
        "sales_revenue": revenue,
        "sales_units": sales_units,
        "sales_count": len(sales),
        "website_sales_revenue": web_rev,
        "website_sales_units": web_units,
        "website_sales_count": len(web_sales),
        "instore_sales_revenue": revenue - web_rev,
        "purchases_cost": cost,
        "purchases_units": purch_units,
        "net_cashflow": revenue - cost,
        "profit_margin_percent": round(((revenue - cost) / revenue) * 100) if revenue > 0 else 0,
        "pending_website_orders": pending_orders,
    }


@app.post("/api/sales/adjust", dependencies=[Depends(require_admin)])
def adjust_revenue(payload: RevenueAdjustIn, db: Session = Depends(get_db)):
    mode = (payload.mode or "subtract").strip().lower()
    raw_amt = int(payload.amount or 0)
    channel_req = (payload.channel or "Website").strip() or "Website"

    if mode == "set":
        if raw_amt < 0:
            raise HTTPException(status_code=400, detail="Target revenue cannot be negative")
        if sb_tables_ready():
            all_sales = sb_select("sales", {"select": "total_amount,channel"}) or []
        else:
            all_sales = [{"total_amount": r.total_amount, "channel": r.channel} for r in db.query(SaleRecord).all()]

        ch_lower = channel_req.lower()
        if ch_lower == "all":
            current_rev = sum(int(s.get("total_amount", 0)) for s in all_sales)
            write_channel = "In-Store"
        elif _is_website_channel(channel_req):
            current_rev = sum(int(s.get("total_amount", 0)) for s in all_sales if _is_website_channel(str(s.get("channel", ""))))
            write_channel = "Website"
        else:
            current_rev = sum(int(s.get("total_amount", 0)) for s in all_sales if not _is_website_channel(str(s.get("channel", ""))))
            write_channel = channel_req

        signed_amt = raw_amt - current_rev
        if signed_amt == 0:
            return {"id": None, "total_amount": 0, "delta": 0, "target": raw_amt}
        title = "Revenue Set"
        reason = (payload.reason or "").strip() or f"Set {channel_req} Revenue to INR {raw_amt}"
        channel = write_channel
    else:
        amt = abs(raw_amt)
        if amt <= 0:
            raise HTTPException(status_code=400, detail="Amount must be greater than 0")
        is_sub = mode == "subtract"
        signed_amt = -amt if is_sub else amt
        title = "Revenue Deduction" if is_sub else "Revenue Addition"
        reason = (payload.reason or "").strip() or ("Manual Revenue Deduction" if is_sub else "Manual Revenue Addition")
        channel = "In-Store" if channel_req.lower() == "all" else channel_req

    if sb_tables_ready():
        prods = sb_select("products", {"select": "id", "limit": "1"}) or []
        if not prods:
            raise HTTPException(status_code=400, detail="At least one product is required")
        created = sb_insert(
            "sales",
            {
                "product_id": prods[0]["id"],
                "product_title": title,
                "size": "Adjustment",
                "qty": 0,
                "unit_price": signed_amt,
                "discount_percent": 0,
                "total_amount": signed_amt,
                "customer_name": reason,
                "channel": channel,
            },
        )
        return {"id": created.get("id") if created else None, "total_amount": signed_amt, "delta": signed_amt}

    prod = db.query(Product).first()
    if not prod:
        raise HTTPException(status_code=400, detail="At least one product is required")
    rec = SaleRecord(
        product_id=prod.id,
        product_title=title,
        size="Adjustment",
        qty=0,
        unit_price=signed_amt,
        discount_percent=0,
        total_amount=signed_amt,
        customer_name=reason,
        channel=channel,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "total_amount": signed_amt, "delta": signed_amt}


@app.post("/api/sales/reset", dependencies=[Depends(require_admin)])
def reset_revenue(payload: RevenueResetIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("sales", {"select": "*"}) or []
        if payload.restore_stock:
            for sale in rows:
                qty = int(sale.get("qty") or 0)
                if qty > 0:
                    prods = sb_select("products", {"select": "*", "id": f"eq.{sale['product_id']}", "limit": "1"}) or []
                    if prods:
                        prod = serialize_supabase_product(prods[0])
                        ss = dict(prod["size_stock"])
                        ss[sale["size"]] = int(ss.get(sale["size"], 0)) + qty
                        sb_update("products", {"id": prod["id"]}, {"size_stock": json.dumps(ss)})
        for sale in rows:
            sb_delete("sales", {"id": sale["id"]})
        return {"cleared": len(rows)}

    rows = db.query(SaleRecord).all()
    if payload.restore_stock:
        for sale in rows:
            if int(sale.qty or 0) > 0:
                prod = db.query(Product).filter(Product.id == sale.product_id).first()
                if prod:
                    ss = json.loads(prod.size_stock or "{}")
                    ss[sale.size] = int(ss.get(sale.size, 0)) + int(sale.qty)
                    prod.size_stock = json.dumps(ss)
    count = len(rows)
    for sale in rows:
        db.delete(sale)
    db.commit()
    return {"cleared": count}


@app.put("/api/sales/{sale_id}", dependencies=[Depends(require_admin)])
def update_sale(sale_id: str, payload: SaleUpdateIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("sales", {"select": "*", "id": f"eq.{sale_id}", "limit": "1"}) or []
        if not rows:
            raise HTTPException(status_code=404, detail="Sale not found")
        sale = rows[0]
        old_qty = int(sale.get("qty") or 0)
        new_qty = old_qty if (payload.qty is None or old_qty == 0) else int(payload.qty)
        if old_qty > 0 and new_qty <= 0:
            raise HTTPException(status_code=400, detail="Quantity must be at least 1 (use Delete to remove this sale)")
        if old_qty > 0 and new_qty != old_qty:
            prods = sb_select("products", {"select": "*", "id": f"eq.{sale['product_id']}", "limit": "1"}) or []
            if prods:
                prod = serialize_supabase_product(prods[0])
                ss = dict(prod["size_stock"])
                diff = new_qty - old_qty
                avail = int(ss.get(sale["size"], 0))
                if diff > 0 and diff > avail:
                    raise HTTPException(status_code=400, detail=f"Only {avail} extra units available in {sale['size']}")
                ss[sale["size"]] = max(0, avail - diff)
                sb_update("products", {"id": prod["id"]}, {"size_stock": json.dumps(ss)})
        new_unit = int(sale.get("unit_price") or 0) if payload.unit_price is None else int(payload.unit_price)
        new_disc = int(sale.get("discount_percent") or 0) if payload.discount_percent is None else max(0, min(80, int(payload.discount_percent)))
        new_total = new_unit if old_qty == 0 else new_unit * new_qty
        patch = {
            "customer_name": sale.get("customer_name") if payload.customer_name is None else payload.customer_name.strip(),
            "channel": sale.get("channel") if payload.channel is None else (payload.channel.strip() or "In-Store"),
            "qty": new_qty,
            "unit_price": new_unit,
            "discount_percent": new_disc,
            "total_amount": new_total,
        }
        sb_update("sales", {"id": sale_id}, patch)
        return {"updated": True, "id": sale_id, **patch}

    try:
        sid = int(sale_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Sale not found")
    sale = db.query(SaleRecord).filter(SaleRecord.id == sid).first()
    if not sale:
        raise HTTPException(status_code=404, detail="Sale not found")
    old_qty = int(sale.qty or 0)
    new_qty = old_qty if (payload.qty is None or old_qty == 0) else int(payload.qty)
    if old_qty > 0 and new_qty <= 0:
        raise HTTPException(status_code=400, detail="Quantity must be at least 1 (use Delete to remove this sale)")
    if old_qty > 0 and new_qty != old_qty:
        prod = db.query(Product).filter(Product.id == sale.product_id).first()
        if prod:
            ss = json.loads(prod.size_stock or "{}")
            diff = new_qty - old_qty
            avail = int(ss.get(sale.size, 0))
            if diff > 0 and diff > avail:
                raise HTTPException(status_code=400, detail=f"Only {avail} extra units available in {sale.size}")
            ss[sale.size] = max(0, avail - diff)
            prod.size_stock = json.dumps(ss)
    if payload.customer_name is not None:
        sale.customer_name = payload.customer_name.strip()
    if payload.channel is not None:
        sale.channel = payload.channel.strip() or "In-Store"
    if payload.unit_price is not None:
        sale.unit_price = int(payload.unit_price)
    if payload.discount_percent is not None:
        sale.discount_percent = max(0, min(80, int(payload.discount_percent)))
    sale.qty = new_qty
    sale.total_amount = int(sale.unit_price) if old_qty == 0 else int(sale.unit_price) * new_qty
    db.commit()
    db.refresh(sale)
    return {"updated": True, "id": sale.id, "total_amount": sale.total_amount, "qty": sale.qty}


@app.delete("/api/sales/{sale_id}", dependencies=[Depends(require_admin)])
def delete_sale(sale_id: str, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("sales", {"select": "*", "id": f"eq.{sale_id}", "limit": "1"}) or []
        if not rows:
            raise HTTPException(status_code=404, detail="Sale not found")
        sale = rows[0]
        if int(sale.get("qty") or 0) > 0:
            prods = sb_select("products", {"select": "*", "id": f"eq.{sale['product_id']}", "limit": "1"}) or []
            if prods:
                prod = serialize_supabase_product(prods[0])
                ss = dict(prod["size_stock"])
                ss[sale["size"]] = int(ss.get(sale["size"], 0)) + int(sale["qty"])
                sb_update("products", {"id": prod["id"]}, {"size_stock": json.dumps(ss)})
        sb_delete("sales", {"id": sale_id})
        return {"deleted": True}
    try:
        sid = int(sale_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Sale not found")
    sale = db.query(SaleRecord).filter(SaleRecord.id == sid).first()
    if not sale:
        raise HTTPException(status_code=404, detail="Sale not found")
    if int(sale.qty or 0) > 0:
        prod = db.query(Product).filter(Product.id == sale.product_id).first()
        if prod:
            ss = json.loads(prod.size_stock or "{}")
            ss[sale.size] = int(ss.get(sale.size, 0)) + int(sale.qty)
            prod.size_stock = json.dumps(ss)
    db.delete(sale)
    db.commit()
    return {"deleted": True}


@app.post("/api/purchases/adjust", dependencies=[Depends(require_admin)])
def adjust_purchases_cost(payload: PurchaseAdjustIn, db: Session = Depends(get_db)):
    mode = (payload.mode or "subtract").strip().lower()
    raw_amt = int(payload.amount or 0)

    if mode == "set":
        if raw_amt < 0:
            raise HTTPException(status_code=400, detail="Target cost cannot be negative")
        if sb_tables_ready():
            all_purch = sb_select("purchases", {"select": "total_cost"}) or []
        else:
            all_purch = [{"total_cost": r.total_cost} for r in db.query(PurchaseRecord).all()]
        current_cost = sum(int(p.get("total_cost", 0)) for p in all_purch)
        signed_amt = raw_amt - current_cost
        if signed_amt == 0:
            return {"id": None, "total_cost": 0, "delta": 0, "target": raw_amt}
        title = "Purchase Cost Set"
        reason = (payload.reason or "").strip() or f"Set Purchases Cost to INR {raw_amt}"
    else:
        amt = abs(raw_amt)
        if amt <= 0:
            raise HTTPException(status_code=400, detail="Amount must be greater than 0")
        is_sub = mode == "subtract"
        signed_amt = -amt if is_sub else amt
        title = "Purchase Cost Deduction" if is_sub else "Purchase Cost Addition"
        reason = (payload.reason or "").strip() or ("Manual Cost Deduction" if is_sub else "Manual Cost Addition")

    if sb_tables_ready():
        prods = sb_select("products", {"select": "id", "limit": "1"}) or []
        if not prods:
            raise HTTPException(status_code=400, detail="At least one product is required")
        created = sb_insert(
            "purchases",
            {
                "product_id": prods[0]["id"],
                "product_title": title,
                "size": "Adjustment",
                "qty": 0,
                "unit_cost": signed_amt,
                "total_cost": signed_amt,
                "supplier_name": reason,
            },
        )
        return {"id": created.get("id") if created else None, "total_cost": signed_amt, "delta": signed_amt}

    prod = db.query(Product).first()
    if not prod:
        raise HTTPException(status_code=400, detail="At least one product is required")
    rec = PurchaseRecord(
        product_id=prod.id,
        product_title=title,
        size="Adjustment",
        qty=0,
        unit_cost=signed_amt,
        total_cost=signed_amt,
        supplier_name=reason,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "total_cost": signed_amt, "delta": signed_amt}


@app.post("/api/purchases/reset", dependencies=[Depends(require_admin)])
def reset_purchases_cost(payload: PurchaseResetIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("purchases", {"select": "*"}) or []
        if payload.restore_stock:
            for purch in rows:
                qty = int(purch.get("qty") or 0)
                if qty > 0:
                    prods = sb_select("products", {"select": "*", "id": f"eq.{purch['product_id']}", "limit": "1"}) or []
                    if prods:
                        prod = serialize_supabase_product(prods[0])
                        ss = dict(prod["size_stock"])
                        ss[purch["size"]] = max(0, int(ss.get(purch["size"], 0)) - qty)
                        sb_update("products", {"id": prod["id"]}, {"size_stock": json.dumps(ss)})
        for purch in rows:
            sb_delete("purchases", {"id": purch["id"]})
        return {"cleared": len(rows)}

    rows = db.query(PurchaseRecord).all()
    if payload.restore_stock:
        for purch in rows:
            if int(purch.qty or 0) > 0:
                prod = db.query(Product).filter(Product.id == purch.product_id).first()
                if prod:
                    ss = json.loads(prod.size_stock or "{}")
                    ss[purch.size] = max(0, int(ss.get(purch.size, 0)) - int(purch.qty))
                    prod.size_stock = json.dumps(ss)
    count = len(rows)
    for purch in rows:
        db.delete(purch)
    db.commit()
    return {"cleared": count}


@app.put("/api/purchases/{purchase_id}", dependencies=[Depends(require_admin)])
def update_purchase(purchase_id: str, payload: PurchaseUpdateIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("purchases", {"select": "*", "id": f"eq.{purchase_id}", "limit": "1"}) or []
        if not rows:
            raise HTTPException(status_code=404, detail="Purchase not found")
        purch = rows[0]
        old_qty = int(purch.get("qty") or 0)
        new_qty = old_qty if (payload.qty is None or old_qty == 0) else int(payload.qty)
        if old_qty > 0 and new_qty <= 0:
            raise HTTPException(status_code=400, detail="Quantity must be at least 1 (use Delete to remove this purchase)")
        if old_qty > 0 and new_qty != old_qty:
            prods = sb_select("products", {"select": "*", "id": f"eq.{purch['product_id']}", "limit": "1"}) or []
            if prods:
                prod = serialize_supabase_product(prods[0])
                ss = dict(prod["size_stock"])
                diff = new_qty - old_qty
                ss[purch["size"]] = max(0, int(ss.get(purch["size"], 0)) + diff)
                sb_update("products", {"id": prod["id"]}, {"size_stock": json.dumps(ss)})
        new_unit = int(purch.get("unit_cost") or 0) if payload.unit_cost is None else int(payload.unit_cost)
        new_total = new_unit if old_qty == 0 else new_unit * new_qty
        patch = {
            "supplier_name": purch.get("supplier_name") if payload.supplier_name is None else payload.supplier_name.strip(),
            "qty": new_qty,
            "unit_cost": new_unit,
            "total_cost": new_total,
        }
        sb_update("purchases", {"id": purchase_id}, patch)
        return {"updated": True, "id": purchase_id, **patch}

    try:
        pid = int(purchase_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Purchase not found")
    purch = db.query(PurchaseRecord).filter(PurchaseRecord.id == pid).first()
    if not purch:
        raise HTTPException(status_code=404, detail="Purchase not found")
    old_qty = int(purch.qty or 0)
    new_qty = old_qty if (payload.qty is None or old_qty == 0) else int(payload.qty)
    if old_qty > 0 and new_qty <= 0:
        raise HTTPException(status_code=400, detail="Quantity must be at least 1 (use Delete to remove this purchase)")
    if old_qty > 0 and new_qty != old_qty:
        prod = db.query(Product).filter(Product.id == purch.product_id).first()
        if prod:
            ss = json.loads(prod.size_stock or "{}")
            ss[purch.size] = max(0, int(ss.get(purch.size, 0)) + (new_qty - old_qty))
            prod.size_stock = json.dumps(ss)
    if payload.supplier_name is not None:
        purch.supplier_name = payload.supplier_name.strip()
    if payload.unit_cost is not None:
        purch.unit_cost = int(payload.unit_cost)
    purch.qty = new_qty
    purch.total_cost = int(purch.unit_cost) if old_qty == 0 else int(purch.unit_cost) * new_qty
    db.commit()
    db.refresh(purch)
    return {"updated": True, "id": purch.id, "total_cost": purch.total_cost, "qty": purch.qty}


@app.delete("/api/purchases/{purchase_id}", dependencies=[Depends(require_admin)])
def delete_purchase(purchase_id: str, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("purchases", {"select": "*", "id": f"eq.{purchase_id}", "limit": "1"}) or []
        if not rows:
            raise HTTPException(status_code=404, detail="Purchase not found")
        purch = rows[0]
        if int(purch.get("qty") or 0) > 0:
            prods = sb_select("products", {"select": "*", "id": f"eq.{purch['product_id']}", "limit": "1"}) or []
            if prods:
                prod = serialize_supabase_product(prods[0])
                ss = dict(prod["size_stock"])
                ss[purch["size"]] = max(0, int(ss.get(purch["size"], 0)) - int(purch["qty"]))
                sb_update("products", {"id": prod["id"]}, {"size_stock": json.dumps(ss)})
        sb_delete("purchases", {"id": purchase_id})
        return {"deleted": True}
    try:
        pid = int(purchase_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Purchase not found")
    purch = db.query(PurchaseRecord).filter(PurchaseRecord.id == pid).first()
    if not purch:
        raise HTTPException(status_code=404, detail="Purchase not found")
    if int(purch.qty or 0) > 0:
        prod = db.query(Product).filter(Product.id == purch.product_id).first()
        if prod:
            ss = json.loads(prod.size_stock or "{}")
            ss[purch.size] = max(0, int(ss.get(purch.size, 0)) - int(purch.qty))
            prod.size_stock = json.dumps(ss)
    db.delete(purch)
    db.commit()
    return {"deleted": True}


@app.get("/api/website-orders", dependencies=[Depends(require_admin)])
def list_website_orders(db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("website_orders", {"select": "*", "status": "eq.pending", "order": "created_at.desc"}) or []
        return [
            {
                "id": r["id"],
                "customer_name": r.get("customer_name") or "Website Customer",
                "clerk_user_id": r.get("clerk_user_id"),
                "items": json.loads(r["items_json"]) if isinstance(r.get("items_json"), str) else (r.get("items_json") or []),
                "total_amount": int(r.get("total_amount", 0)),
                "status": r.get("status", "pending"),
                "created_at": str(r.get("created_at", "")),
            }
            for r in rows
        ]
    rows = db.query(WebsiteOrder).filter(WebsiteOrder.status == "pending").order_by(WebsiteOrder.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "customer_name": r.customer_name,
            "clerk_user_id": r.clerk_user_id,
            "items": json.loads(r.items_json or "[]"),
            "total_amount": r.total_amount,
            "status": r.status,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@app.post("/api/website-orders")
def create_website_order(
    payload: WebsiteOrderIn,
    request: Request,
    verified_user_id: Optional[str] = Depends(extract_clerk_user_id),
    db: Session = Depends(get_db),
):
    ip = get_client_ip(request)
    allowed, retry_sec = check_rate_limit("website-orders", ip, 8, 600)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many orders from this device. Please wait a few minutes.",
            headers={"Retry-After": str(retry_sec)},
        )

    if not payload.items or len(payload.items) > 20:
        raise HTTPException(status_code=400, detail="Order must include 1 to 20 items")

    customer_name = (payload.customer_name or "Website Customer").replace("\n", " ").replace("\r", " ").strip()[:80] or "Website Customer"
    clerk_uid = verified_user_id

    if sb_tables_ready():
        s_rows = sb_select("store_settings", {"select": "*", "id": "eq.1", "limit": "1"}) or []
        settings_doc = s_rows[0] if s_rows else dict(DEFAULT_STORE_SETTINGS)
    else:
        s_row = db.query(StoreSettings).filter(StoreSettings.id == 1).first()
        settings_doc = (
            {
                "store_discount_active": s_row.store_discount_active,
                "store_discount_percent": s_row.store_discount_percent,
                "store_discount_dept": s_row.store_discount_dept,
            }
            if s_row
            else dict(DEFAULT_STORE_SETTINGS)
        )

    disc_active = bool(settings_doc.get("store_discount_active"))
    disc_pct = int(settings_doc.get("store_discount_percent") or 0)
    disc_dept = settings_doc.get("store_discount_dept") or "All"

    priced_items = []
    total_amount = 0
    for it in payload.items:
        qty = int(it.qty)
        if qty < 1 or qty > 25:
            raise HTTPException(status_code=400, detail="Quantity must be between 1 and 25")
        if sb_tables_ready():
            prods = sb_select("products", {"select": "*", "id": f"eq.{it.product_id}", "limit": "1"}) or []
            if not prods:
                raise HTTPException(status_code=404, detail=f"Product {it.product_id} not found")
            prod_dict = serialize_supabase_product(prods[0])
        else:
            p = db.query(Product).filter(Product.id == it.product_id).first()
            if not p:
                raise HTTPException(status_code=404, detail=f"Product {it.product_id} not found")
            prod_dict = serialize_product(p)

        avail = int(prod_dict["size_stock"].get(it.size, 0))
        if qty > avail:
            raise HTTPException(status_code=400, detail=f"Only {avail} units available for {prod_dict['title']} ({it.size})")

        apply_disc = disc_active and disc_pct > 0 and (disc_dept == "All" or disc_dept == prod_dict["department"])
        unit_price = round(int(prod_dict["price"]) * (1 - disc_pct / 100.0)) if apply_disc else int(prod_dict["price"])
        total_amount += unit_price * qty
        priced_items.append(
            {
                "product_id": prod_dict["id"],
                "title": prod_dict["title"],
                "size": it.size[:32],
                "color": (it.color or "Standard")[:40],
                "qty": qty,
                "unit_price": unit_price,
            }
        )

    order_id = f"wo_{uuid.uuid4().hex[:8]}"
    if sb_tables_ready():
        created = sb_insert(
            "website_orders",
            {
                "id": order_id,
                "customer_name": customer_name,
                "clerk_user_id": clerk_uid,
                "items_json": json.dumps(priced_items),
                "total_amount": total_amount,
                "status": "pending",
            },
        )
        if created is not None:
            return {"id": order_id, "total_amount": total_amount, "status": "pending"}
    rec = WebsiteOrder(
        id=order_id,
        customer_name=customer_name,
        clerk_user_id=clerk_uid,
        items_json=json.dumps(priced_items),
        total_amount=total_amount,
        status="pending",
    )
    db.add(rec)
    db.commit()
    return {"id": order_id, "total_amount": total_amount, "status": "pending"}


@app.post("/api/website-orders/{order_id}/confirm", dependencies=[Depends(require_admin)])
def confirm_website_order(order_id: str, db: Session = Depends(get_db)):
    if sb_tables_ready():
        rows = sb_select("website_orders", {"select": "*", "id": f"eq.{order_id}", "limit": "1"}) or []
        if not rows:
            raise HTTPException(status_code=404, detail="Website order not found")
        order = rows[0]
        if order.get("status") == "confirmed":
            raise HTTPException(status_code=400, detail="Order already confirmed")
        items = json.loads(order.get("items_json") or "[]")
        confirmed_total = 0
        for item in items:
            pid = item["product_id"]
            size = item["size"]
            qty = max(1, int(item["qty"]))
            unit_price = int(item["unit_price"])
            prods = sb_select("products", {"select": "*", "id": f"eq.{pid}", "limit": "1"}) or []
            if not prods:
                raise HTTPException(status_code=404, detail=f"Product {item.get('title', pid)} not found")
            prod = serialize_supabase_product(prods[0])
            ss = dict(prod["size_stock"])
            avail = int(ss.get(size, 0))
            if qty > avail:
                raise HTTPException(status_code=400, detail=f"Only {avail} units available for {prod['title']} ({size})")
            ss[size] = avail - qty
            sb_update("products", {"id": pid}, {"size_stock": json.dumps(ss)})
            line_total = unit_price * qty
            confirmed_total += line_total
            sb_insert(
                "sales",
                {
                    "product_id": pid,
                    "product_title": prod["title"],
                    "size": size,
                    "qty": qty,
                    "unit_price": unit_price,
                    "discount_percent": 0,
                    "total_amount": line_total,
                    "customer_name": order.get("customer_name") or "Website Customer",
                    "channel": "Website",
                    "clerk_user_id": order.get("clerk_user_id"),
                },
            )
        sb_update("website_orders", {"id": order_id}, {"status": "confirmed"})
        return {"confirmed": True, "total_amount": confirmed_total}

    order = db.query(WebsiteOrder).filter(WebsiteOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Website order not found")
    if order.status == "confirmed":
        raise HTTPException(status_code=400, detail="Order already confirmed")
    items = json.loads(order.items_json or "[]")
    confirmed_total = 0
    for item in items:
        pid = item["product_id"]
        size = item["size"]
        qty = max(1, int(item["qty"]))
        unit_price = int(item["unit_price"])
        prod = db.query(Product).filter(Product.id == pid).first()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product {item.get('title', pid)} not found")
        ss = json.loads(prod.size_stock or "{}")
        avail = int(ss.get(size, 0))
        if qty > avail:
            raise HTTPException(status_code=400, detail=f"Only {avail} units available for {prod.title} ({size})")
        ss[size] = avail - qty
        prod.size_stock = json.dumps(ss)
        line_total = unit_price * qty
        confirmed_total += line_total
        db.add(
            SaleRecord(
                product_id=prod.id,
                product_title=prod.title,
                size=size,
                qty=qty,
                unit_price=unit_price,
                discount_percent=0,
                total_amount=line_total,
                customer_name=order.customer_name or "Website Customer",
                channel="Website",
                clerk_user_id=order.clerk_user_id,
            )
        )
    order.status = "confirmed"
    db.commit()
    return {"confirmed": True, "total_amount": confirmed_total}


@app.delete("/api/website-orders/{order_id}", dependencies=[Depends(require_admin)])
def dismiss_website_order(order_id: str, db: Session = Depends(get_db)):
    if sb_tables_ready():
        sb_delete("website_orders", {"id": order_id})
        return {"deleted": True}
    order = db.query(WebsiteOrder).filter(WebsiteOrder.id == order_id).first()
    if order:
        db.delete(order)
        db.commit()
    return {"deleted": True}


@app.get("/api/analytics", dependencies=[Depends(require_admin)])
def get_analytics(db: Session = Depends(get_db)):
    if sb_tables_ready():
        ensure_supabase_seeded()
        sb_products = sb_select("products", {"select": "id,price,size_stock"}) or []
        sb_sales = sb_select("sales", {"select": "qty,total_amount,channel"}) or []
        sb_purchases = sb_select("purchases", {"select": "qty,total_cost"}) or []
        sb_orders = sb_select("website_orders", {"select": "id", "status": "eq.pending"}) or []
        return _compute_analytics_dict(sb_products, sb_sales, sb_purchases, len(sb_orders))
    mdb = get_mongo_db()
    if mdb is not None:
        products = list(mdb["products"].find({}))
        sales = list(mdb["sales"].find({}))
        purchases = list(mdb["purchases"].find({}))
        return _compute_analytics_dict(products, sales, purchases, 0)
    products = db.query(Product).all()
    sales = db.query(SaleRecord).all()
    purchases = db.query(PurchaseRecord).all()
    pending = db.query(WebsiteOrder).filter(WebsiteOrder.status == "pending").count()
    return _compute_analytics_dict(
        [{"price": p.price, "size_stock": p.size_stock} for p in products],
        [{"qty": s.qty, "total_amount": s.total_amount, "channel": s.channel} for s in sales],
        [{"qty": pu.qty, "total_cost": pu.total_cost} for pu in purchases],
        pending,
    )


# ==================== STORE SETTINGS ====================
@app.get("/api/settings")
def get_settings(db: Session = Depends(get_db)):
    if sb_tables_ready():
        ensure_supabase_seeded()
        rows = sb_select("store_settings", {"select": "*", "id": "eq.1", "limit": "1"})
        if rows:
            return rows[0]
        return dict(DEFAULT_STORE_SETTINGS)
    mdb = get_mongo_db()
    if mdb is not None:
        doc = mdb["store_settings"].find_one({"_id": "default"}) or dict(DEFAULT_SETTINGS_DOC)
        doc.pop("_id", None)
        return doc
    s = db.query(StoreSettings).filter(StoreSettings.id == 1).first()
    return s


@app.put("/api/settings", dependencies=[Depends(require_admin)])
def update_settings(payload: SettingsIn, db: Session = Depends(get_db)):
    if sb_tables_ready():
        data = payload.model_dump()
        data["id"] = 1
        saved = sb_upsert("store_settings", data, on_conflict="id")
        return saved or data
    mdb = get_mongo_db()
    if mdb is not None:
        data = payload.model_dump()
        data["id"] = 1
        mdb["store_settings"].update_one({"_id": "default"}, {"$set": data}, upsert=True)
        return data
    s = db.query(StoreSettings).filter(StoreSettings.id == 1).first()
    if not s:
        s = StoreSettings(id=1, **payload.model_dump())
        db.add(s)
    else:
        for k, v in payload.model_dump().items():
            setattr(s, k, v)
    db.commit()
    db.refresh(s)
    return s


# ==================== OPTIONAL CLERK USER SAVED DATA ====================
@app.get("/api/users/me/saved")
def get_user_saved(user_id: Optional[str] = Depends(extract_clerk_user_id), db: Session = Depends(get_db)):
    if not user_id:
        return {"guest": True, "wishlist": [], "bag": [], "orders": []}
    if sb_tables_ready():
        rows = sb_select("user_saved_data", {"select": "*", "clerk_user_id": f"eq.{user_id}", "limit": "1"}) or []
        if not rows:
            return {"guest": False, "wishlist": [], "bag": [], "orders": []}
        row = rows[0]
        return {
            "guest": False,
            "wishlist": json.loads(row.get("wishlist_json") or "[]"),
            "bag": json.loads(row.get("bag_json") or "[]"),
            "orders": json.loads(row.get("orders_json") or "[]"),
        }
    mdb = get_mongo_db()
    if mdb is not None:
        doc = mdb["user_saved_data"].find_one({"_id": user_id})
        if not doc:
            return {"guest": False, "wishlist": [], "bag": [], "orders": []}
        return {
            "guest": False,
            "wishlist": doc.get("wishlist", []),
            "bag": doc.get("bag", []),
            "orders": doc.get("orders", []),
        }
    row = db.query(UserSavedData).filter(UserSavedData.clerk_user_id == user_id).first()
    if not row:
        return {"guest": False, "wishlist": [], "bag": [], "orders": []}
    return {
        "guest": False,
        "wishlist": json.loads(row.wishlist_json or "[]"),
        "bag": json.loads(row.bag_json or "[]"),
        "orders": json.loads(row.orders_json or "[]"),
    }


@app.put("/api/users/me/saved")
def save_user_data(
    payload: UserSavedPayload,
    user_id: Optional[str] = Depends(extract_clerk_user_id),
    db: Session = Depends(get_db),
):
    if not user_id:
        raise HTTPException(status_code=401, detail="Sign in via Clerk to persist customer data")
    allowed, retry_sec = check_rate_limit("user-saved", user_id, 30, 60)
    if not allowed:
        raise HTTPException(status_code=429, detail="Too many save requests", headers={"Retry-After": str(retry_sec)})
    clean_email = payload.email[:120] if payload.email else None
    clean_wishlist = payload.wishlist[:100]
    clean_bag = payload.bag[:50]
    clean_orders = payload.orders[:50]
    if sb_tables_ready():
        sb_upsert(
            "user_saved_data",
            {
                "clerk_user_id": user_id,
                "email": clean_email,
                "wishlist_json": json.dumps(clean_wishlist),
                "bag_json": json.dumps(clean_bag),
                "orders_json": json.dumps(clean_orders),
            },
            on_conflict="clerk_user_id",
        )
        return {"saved": True}
    mdb = get_mongo_db()
    if mdb is not None:
        mdb["user_saved_data"].update_one(
            {"_id": user_id},
            {"$set": {
                "email": clean_email,
                "wishlist": clean_wishlist,
                "bag": clean_bag,
                "orders": clean_orders,
                "updated_at": datetime.utcnow(),
            }},
            upsert=True,
        )
        return {"saved": True}
    row = db.query(UserSavedData).filter(UserSavedData.clerk_user_id == user_id).first()
    if not row:
        row = UserSavedData(clerk_user_id=user_id)
        db.add(row)
    row.email = clean_email
    row.wishlist_json = json.dumps(clean_wishlist)
    row.bag_json = json.dumps(clean_bag)
    row.orders_json = json.dumps(clean_orders)
    db.commit()
    return {"saved": True}


# ==================== GROQ RAG AI ASSISTANT (/api/chat) ====================
@app.post("/api/chat")
async def chat_assistant(req: ChatRequest, request: Request, db: Session = Depends(get_db)):
    ip = get_client_ip(request)
    allowed, retry_sec = check_rate_limit("chat", ip, 15, 300)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many messages. Please wait a few minutes.",
            headers={"Retry-After": str(retry_sec)},
        )
    safe_messages = [
        SimpleNamespace(
            role="assistant" if m.role == "assistant" else "user",
            content=(m.content or "").strip()[:500],
        )
        for m in req.messages[-10:]
        if (m.content or "").strip()
    ]
    if not safe_messages:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if sb_tables_ready():
        ensure_supabase_seeded()
        sb_prods = sb_select("products", {"select": "*"}) or []
        products = [
            SimpleNamespace(
                id=d["id"],
                title=d["title"],
                department=d["department"],
                subcategory=d["subcategory"],
                price=d["price"],
                mrp=d.get("mrp", 0),
                description=d.get("description", ""),
                size_stock=d.get("size_stock") if isinstance(d.get("size_stock"), str) else json.dumps(d.get("size_stock", {})),
                colors=d.get("colors") if isinstance(d.get("colors"), str) else json.dumps(d.get("colors", [])),
                images=d.get("images") if isinstance(d.get("images"), str) else json.dumps(d.get("images", [])),
                is_new=d.get("is_new", True),
                is_featured=d.get("is_featured", False),
            )
            for d in sb_prods
        ]
        s_rows = sb_select("store_settings", {"select": "*", "id": "eq.1", "limit": "1"}) or []
        s_doc = s_rows[0] if s_rows else dict(DEFAULT_STORE_SETTINGS)
        settings = SimpleNamespace(**s_doc)
    elif (mdb := get_mongo_db()) is not None:
        products = [
            SimpleNamespace(
                id=d["id"], title=d["title"], department=d["department"], subcategory=d["subcategory"],
                price=d["price"], mrp=d.get("mrp", 0), description=d.get("description", ""),
                size_stock=json.dumps(d.get("size_stock", {})),
                colors=json.dumps(d.get("colors", [])),
                images=json.dumps(d.get("images", [])),
                is_new=d.get("is_new", True), is_featured=d.get("is_featured", False),
            )
            for d in mdb["products"].find({})
        ]
        s_doc = mdb["store_settings"].find_one({"_id": "default"}) or dict(DEFAULT_SETTINGS_DOC)
        settings = SimpleNamespace(**{k: v for k, v in s_doc.items() if k != "_id"})
    else:
        products = db.query(Product).all()
        settings = db.query(StoreSettings).filter(StoreSettings.id == 1).first()
    phone = settings.display_phone if settings else "+91 9179369329"

    latest_user_msg = next((m.content for m in reversed(safe_messages) if m.role == "user"), "")
    system_prompt, sources, is_hinglish = build_rag_system_prompt(latest_user_msg, products, settings)

    if not api_key:
        return {
            "reply": (
                f"Namaste! FastAPI RAG server chal raha hai. Live Groq replies ke liye backend/.env me GROQ_API_KEY add karein ya WhatsApp ({phone}) par message karein."
                if is_hinglish
                else f"FastAPI RAG engine is active! Add GROQ_API_KEY in backend/.env for live Llama 3.3 replies, or message us on WhatsApp at {phone}."
            ),
            "sources": sources,
        }

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            r = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": "llama-3.3-70b-versatile",
                    "temperature": 0.45,
                    "max_tokens": 380,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        *[{"role": m.role, "content": m.content} for m in safe_messages[-8:]],
                    ],
                },
            )
        if r.status_code == 200:
            data = r.json()
            return {"reply": data["choices"][0]["message"]["content"], "sources": sources}
    except Exception:
        pass

    fallback_sources = ", ".join(sources[:3]) if sources else "Prakash Catalog"
    return {
        "reply": (
            f"Namaste! Live catalog matches: {fallback_sources}. Direct order ya size puchhne ke liye WhatsApp ({phone}) par message karein."
            if is_hinglish
            else f"Here are live catalog matches: {fallback_sources}. Tap Buy Now on any item or message us on WhatsApp at {phone}."
        ),
        "sources": sources,
    }
