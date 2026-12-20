from typing import Dict, List, Optional, Any
from pydantic import BaseModel


class ProductIn(BaseModel):
    title: str
    department: str
    subcategory: str
    price: int
    mrp: int = 0
    description: str = ""
    size_stock: Dict[str, int]
    colors: List[str] = ["Standard"]
    images: List[str] = ["/images/girls-dress.jpg"]
    is_new: bool = True
    is_featured: bool = False


class SaleIn(BaseModel):
    product_id: str
    size: str
    qty: int
    customer_name: str
    channel: str = "WhatsApp"
    discount_percent: int = 0
    clerk_user_id: Optional[str] = None


class PurchaseIn(BaseModel):
    product_id: str
    size: str
    qty: int
    unit_cost: int
    supplier_name: str


class SettingsIn(BaseModel):
    announcement_left: str
    announcement_right: str
    whatsapp_number: str
    display_phone: str
    store_timings: str
    store_address: str
    hero_title: str
    hero_script: str
    hero_subtitle: str
    promo_eyebrow: str
    promo_headline: str
    promo_subtext: str
    store_discount_active: bool = False
    store_discount_percent: int = 0
    store_discount_dept: str = "All"
    store_discount_label: str = "Festive Store Sale"
    ai_faqs: str


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    messages: List[ChatMessage]


class UserSavedPayload(BaseModel):
    email: Optional[str] = None
    wishlist: List[str] = []
    bag: List[Dict[str, Any]] = []
    orders: List[Dict[str, Any]] = []


class WebsiteOrderItemIn(BaseModel):
    product_id: str
    title: str
    size: str
    color: str = "Standard"
    qty: int = 1
    unit_price: int


class WebsiteOrderIn(BaseModel):
    customer_name: str = "Website Customer"
    clerk_user_id: Optional[str] = None
    items: List[WebsiteOrderItemIn]


class RevenueAdjustIn(BaseModel):
    amount: int
    mode: str = "subtract"  # "subtract" | "add" | "set"
    reason: str = ""
    channel: str = "Website"


class RevenueResetIn(BaseModel):
    restore_stock: bool = False


class SaleUpdateIn(BaseModel):
    customer_name: Optional[str] = None
    channel: Optional[str] = None
    qty: Optional[int] = None
    unit_price: Optional[int] = None
    discount_percent: Optional[int] = None


class PurchaseAdjustIn(BaseModel):
    amount: int
    mode: str = "subtract"  # "subtract" | "add" | "set"
    reason: str = ""


class PurchaseResetIn(BaseModel):
    restore_stock: bool = False


class PurchaseUpdateIn(BaseModel):
    supplier_name: Optional[str] = None
    qty: Optional[int] = None
    unit_cost: Optional[int] = None
