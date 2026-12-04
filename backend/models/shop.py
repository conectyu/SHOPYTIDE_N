from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, EmailStr, Field


class Color(BaseModel):
    name: str
    hex: str


class Product(BaseModel):
    id: str
    name: str
    slug: str
    category: str
    subcategory: str
    brand: str = "ShopyTide"
    description: str = ""
    highlights: list[str] = []
    price: float
    mrp: float
    discount_pct: int = 0
    sku: str
    images: list[str] = []
    sizes: list[str] = []
    colors: list[Color] = []
    stock: int = 0
    weight_g: int = 0
    dimensions: str = ""
    shipping_info: str = ""
    tags: list[str] = []
    seo_title: str = ""
    seo_description: str = ""
    gst_rate: float = 12
    featured: bool = False
    new_arrival: bool = False
    best_seller: bool = False
    trending: bool = False
    archived: bool = False
    popularity: int = 0
    rating_avg: float = 0
    rating_count: int = 0
    supplier_id: str = ""
    supplier_sku: str = ""
    supplier_price: float = 0
    is_demo: bool = True
    created_at: Optional[datetime] = None


class ProductList(BaseModel):
    items: list[Product]
    total: int
    page: int
    pages: int
    facets: dict[str, Any]


class Category(BaseModel):
    slug: str
    name: str
    description: str
    image: str
    subcategories: list[str] = []
    sort: int = 0


class CartItem(BaseModel):
    product_id: str
    quantity: int = Field(1, ge=1, le=10)
    size: str = ""
    color: str = ""


class QuoteIn(BaseModel):
    items: list[CartItem]
    coupon_code: str = ""
    pincode: str = ""
    payment_method: str = ""
    shipping_method: str = "standard"


class Address(BaseModel):
    id: str = ""
    full_name: str = Field(min_length=2, max_length=80)
    phone: str
    house: str = Field(min_length=1, max_length=120)
    street: str = Field(min_length=2, max_length=160)
    landmark: str = ""
    city: str = Field(min_length=2, max_length=60)
    state: str = Field(min_length=2, max_length=60)
    pincode: str
    country: str = "India"
    is_default: bool = False


class CheckoutIn(BaseModel):
    items: list[CartItem] = Field(min_length=1)
    email: EmailStr
    address: Address
    shipping_method: str = "standard"
    payment_method: str  # cod | razorpay | paytm
    coupon_code: str = ""
    idempotency_key: str = Field(min_length=8, max_length=80)


class OrderOut(BaseModel):
    order_number: str
    access_key: str
    status: str
    payment_method: str
    payment_status: str
    email: str
    address: Address
    items: list[dict]
    subtotal: float
    discount: float
    coupon_code: str = ""
    shipping: float
    shipping_method: str = "standard"
    cod_fee: float
    tax_included: float
    total: float
    history: list[dict] = []
    tracking: dict = {}
    estimated_delivery: str = ""
    return_reason: str = ""
    refund: dict = {}
    created_at: Optional[datetime] = None


class OrderKey(BaseModel):
    key: str = ""


class RazorpayVerifyIn(BaseModel):
    key: str = ""
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class PaymentFailIn(BaseModel):
    key: str = ""
    gateway: str
    reason: str = ""


class TrackIn(BaseModel):
    order_number: str
    contact: str


class ReasonIn(BaseModel):
    reason: str = Field("", max_length=500)


class NewsletterIn(BaseModel):
    email: EmailStr
    consent: bool


class SupportIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    phone: str = ""
    order_number: str = ""
    category: str
    message: str = Field(min_length=10, max_length=2000)


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: str = Field("", max_length=100)
    body: str = Field(min_length=5, max_length=1500)


class ProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    phone: str = ""


class ListIn(BaseModel):
    items: list[CartItem] = []


class WishlistIn(BaseModel):
    product_ids: list[str] = []


class CouponIn(BaseModel):
    code: str = Field(min_length=3, max_length=30)
    description: str = ""
    type: str  # percent | fixed | free_shipping
    value: float = 0
    min_cart: float = 0
    max_discount: float = 0
    usage_limit: int = 0
    expires_at: Optional[datetime] = None
    free_shipping: bool = False
    active: bool = True


class SupplierIn(BaseModel):
    name: str = Field(min_length=2)
    contact_person: str = ""
    email: str = ""
    phone: str = ""
    address: str = ""
    notes: str = ""
    active: bool = True


class OrderUpdateIn(BaseModel):
    status: Optional[str] = None
    note: str = ""
    tracking: Optional[dict] = None
    supplier: Optional[dict] = None
    estimated_delivery: Optional[str] = None


class RefundIn(BaseModel):
    amount: Optional[float] = None
    note: str = ""


class BulkIn(BaseModel):
    ids: list[str]
    action: str  # archive | restore | feature | unfeature | best | new | stock
    value: Optional[float] = None
