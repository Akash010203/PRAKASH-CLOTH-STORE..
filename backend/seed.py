import json
from database import Base, engine, SessionLocal
from models import Product, StoreSettings, SaleRecord, PurchaseRecord
from catalog_defaults import DEFAULT_STORE_SETTINGS, DEFAULT_SEED_PRODUCTS

Base.metadata.create_all(bind=engine)
db = SessionLocal()

if not db.query(StoreSettings).filter(StoreSettings.id == 1).first():
    db.add(StoreSettings(**DEFAULT_STORE_SETTINGS))

if db.query(Product).count() == 0:
    for pid, title, dept, sub, price, mrp, desc, ss, cols, imgs, is_new, is_feat in DEFAULT_SEED_PRODUCTS:
        db.add(Product(
            id=pid, title=title, department=dept, subcategory=sub, price=price, mrp=mrp,
            description=desc, size_stock=json.dumps(ss), colors=json.dumps(cols),
            images=json.dumps(imgs), is_new=is_new, is_featured=is_feat,
        ))

db.commit()
db.close()
print("Seeded Prakash Cloth Store FastAPI database successfully.")
