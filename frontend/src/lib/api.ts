export const API_BASE = "";
export const BACKEND_API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

export interface Product {
  id: string;
  title: string;
  department: string;
  subcategory: string;
  price: number;
  mrp: number;
  description: string;
  size_stock: Record<string, number>;
  total_stock: number;
  colors: string[];
  images: string[];
  is_new: boolean;
  is_featured: boolean;
}

export interface SaleRecord {
  id: string | number;
  product_id: string;
  product_title: string;
  size: string;
  qty: number;
  unit_price: number;
  discount_percent: number;
  total_amount: number;
  customer_name: string;
  channel: string;
  created_at: string;
}

export interface PurchaseRecord {
  id: string | number;
  product_id: string;
  product_title: string;
  size: string;
  qty: number;
  unit_cost: number;
  total_cost: number;
  supplier_name: string;
  created_at: string;
}

export interface WebsiteOrderItem {
  product_id: string;
  title: string;
  size: string;
  color: string;
  qty: number;
  unit_price: number;
}

export interface WebsiteOrder {
  id: string;
  customer_name: string;
  clerk_user_id?: string | null;
  items: WebsiteOrderItem[];
  total_amount: number;
  status: string;
  created_at: string;
}

export function formatINR(amount: number): string {
  return "₹" + Number(amount || 0).toLocaleString("en-IN");
}

export function buildWhatsAppOrderUrl(
  phone: string,
  product: Product,
  size: string,
  color: string,
  qty: number
): string {
  const clean = phone.replace(/[^\d]/g, "") || "919179369329";
  const text = [
    "Hello Prakash Cloth Store! I would like to order/inquire about:",
    `• Product: ${product.title}`,
    `• Category: ${product.department} > ${product.subcategory}`,
    `• Selected Size: ${size}`,
    `• Selected Color: ${color}`,
    `• Quantity: ${qty}`,
    `• Price: ${formatINR(product.price)}`,
    "Please confirm availability.",
  ].join("\n");
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}
