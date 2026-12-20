from datetime import datetime
from sqlalchemy import Column, Integer, String, Boolean, Text, DateTime, ForeignKey
from database import Base


class Product(Base):
    __tablename__ = "products"

    id = Column(String, primary_key=True, index=True)
    title = Column(String, nullable=False)
    department = Column(String, nullable=False)
    subcategory = Column(String, nullable=False)
    price = Column(Integer, nullable=False)
    mrp = Column(Integer, default=0)
    description = Column(Text, default="")
    size_stock = Column(Text, nullable=False)  # JSON object: {"0 Size": 5, "1-2 Yrs": 7}
    colors = Column(Text, nullable=False)      # JSON array
    images = Column(Text, nullable=False)      # JSON array
    is_new = Column(Boolean, default=True)
    is_featured = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class SaleRecord(Base):
    __tablename__ = "sales"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    product_title = Column(String, nullable=False)
    size = Column(String, nullable=False)
    qty = Column(Integer, nullable=False)
    unit_price = Column(Integer, nullable=False)
    discount_percent = Column(Integer, default=0)
    total_amount = Column(Integer, nullable=False)
    customer_name = Column(String, nullable=False)
    channel = Column(String, default="WhatsApp")
    clerk_user_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class PurchaseRecord(Base):
    __tablename__ = "purchases"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String, ForeignKey("products.id"), nullable=False)
    product_title = Column(String, nullable=False)
    size = Column(String, nullable=False)
    qty = Column(Integer, nullable=False)
    unit_cost = Column(Integer, nullable=False)
    total_cost = Column(Integer, nullable=False)
    supplier_name = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class StoreSettings(Base):
    __tablename__ = "store_settings"

    id = Column(Integer, primary_key=True, default=1)
    announcement_left = Column(String, nullable=False)
    announcement_right = Column(String, nullable=False)
    whatsapp_number = Column(String, nullable=False)
    display_phone = Column(String, nullable=False)
    store_timings = Column(String, nullable=False)
    store_address = Column(String, nullable=False)
    hero_title = Column(String, nullable=False)
    hero_script = Column(String, nullable=False)
    hero_subtitle = Column(Text, nullable=False)
    promo_eyebrow = Column(String, nullable=False)
    promo_headline = Column(String, nullable=False)
    promo_subtext = Column(Text, nullable=False)
    store_discount_active = Column(Boolean, default=False)
    store_discount_percent = Column(Integer, default=0)
    store_discount_dept = Column(String, default="All")
    store_discount_label = Column(String, default="Festive Store Sale")
    ai_faqs = Column(Text, nullable=False)


class UserSavedData(Base):
    __tablename__ = "user_saved_data"

    clerk_user_id = Column(String, primary_key=True, index=True)
    email = Column(String, nullable=True)
    wishlist_json = Column(Text, default="[]")
    bag_json = Column(Text, default="[]")
    orders_json = Column(Text, default="[]")
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class WebsiteOrder(Base):
    __tablename__ = "website_orders"

    id = Column(String, primary_key=True, index=True)
    customer_name = Column(String, default="Website Customer")
    clerk_user_id = Column(String, nullable=True)
    items_json = Column(Text, nullable=False)
    total_amount = Column(Integer, nullable=False)
    status = Column(String, default="pending")
    created_at = Column(DateTime, default=datetime.utcnow)
