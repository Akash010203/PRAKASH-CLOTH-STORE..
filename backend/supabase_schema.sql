-- Prakash Cloth Store — Supabase PostgreSQL Schema
-- Optional: FastAPI auto-creates these tables on startup when SUPABASE_DB_URL is set.
-- You can also paste and run this directly in Supabase Dashboard -> SQL Editor.

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  subcategory TEXT NOT NULL,
  price INTEGER NOT NULL,
  mrp INTEGER DEFAULT 0,
  description TEXT DEFAULT '',
  size_stock TEXT NOT NULL,
  colors TEXT NOT NULL,
  images TEXT NOT NULL,
  is_new BOOLEAN DEFAULT TRUE,
  is_featured BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales (
  id SERIAL PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_title TEXT NOT NULL,
  size TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_price INTEGER NOT NULL,
  discount_percent INTEGER DEFAULT 0,
  total_amount INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  channel TEXT DEFAULT 'WhatsApp',
  clerk_user_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchases (
  id SERIAL PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_title TEXT NOT NULL,
  size TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_cost INTEGER NOT NULL,
  total_cost INTEGER NOT NULL,
  supplier_name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  announcement_left TEXT NOT NULL,
  announcement_right TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  display_phone TEXT NOT NULL,
  store_timings TEXT NOT NULL,
  store_address TEXT NOT NULL,
  hero_title TEXT NOT NULL,
  hero_script TEXT NOT NULL,
  hero_subtitle TEXT NOT NULL,
  promo_eyebrow TEXT NOT NULL,
  promo_headline TEXT NOT NULL,
  promo_subtext TEXT NOT NULL,
  store_discount_active BOOLEAN DEFAULT FALSE,
  store_discount_percent INTEGER DEFAULT 0,
  store_discount_dept TEXT DEFAULT 'All',
  store_discount_label TEXT DEFAULT 'Festive Store Sale',
  ai_faqs TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_saved_data (
  clerk_user_id TEXT PRIMARY KEY,
  email TEXT,
  wishlist_json TEXT DEFAULT '[]',
  bag_json TEXT DEFAULT '[]',
  orders_json TEXT DEFAULT '[]',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS website_orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT DEFAULT 'Website Customer',
  clerk_user_id TEXT,
  items_json TEXT NOT NULL,
  total_amount INTEGER NOT NULL,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
