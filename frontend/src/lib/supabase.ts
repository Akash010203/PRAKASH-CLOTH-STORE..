import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { withSupabase, createSupabaseContext, type SupabaseContext, type SupabaseEnv } from "@supabase/server";
import { createAdminClient } from "@supabase/server/core";
import { DEFAULT_SEED_PRODUCTS, DEFAULT_STORE_SETTINGS } from "./catalog-defaults";
import { isAdminRequestAuthorized, getServerAdminForwardHeaders } from "./admin-auth";
import type { Product } from "./api";

const rawBackendUrl = (process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
export const BACKEND_URL = rawBackendUrl.replace("://localhost:", "://127.0.0.1:");

let cachedTableStatus: {
  ts: number;
  value: { ready: boolean; missingTables: boolean; errorMessage?: string };
} | null = null;

/**
 * Browser / client-safe Supabase client (uses Publishable Key).
 */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
  if (!url || !publishableKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }
  return createClient(url, publishableKey);
}

export function getSupabaseEnvOverrides(): Partial<SupabaseEnv> {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || "").trim();
  const jwksUrl = (process.env.SUPABASE_JWKS_URL || "").trim();

  let jwks: URL | null = null;
  if (jwksUrl) {
    try {
      jwks = new URL(jwksUrl);
    } catch {
      jwks = null;
    }
  }

  return {
    url: url || undefined,
    publishableKeys: publishableKey ? { default: publishableKey } : {},
    secretKeys: secretKey ? { default: secretKey } : {},
    ...(jwks ? { jwks } : {}),
  };
}

export function isSupabaseConfigured(): boolean {
  const env = getSupabaseEnvOverrides();
  const secret = env.secretKeys?.default || "";
  return Boolean(
    env.url?.startsWith("https://") &&
      secret &&
      !secret.includes("your_key") &&
      !env.url.includes("your-project")
  );
}

/**
 * Server-only Supabase admin client powered by @supabase/server/core.
 */
export function createSupabaseServerClient(): SupabaseClient {
  return createAdminClient({ env: getSupabaseEnvOverrides() });
}

export async function getServerSupabaseContext(request: Request): Promise<SupabaseContext> {
  const { data, error } = await createSupabaseContext(request, {
    auth: "none",
    env: getSupabaseEnvOverrides(),
  });
  if (error || !data) {
    throw error || new Error("Failed to initialize @supabase/server context");
  }
  return data;
}

export function withStoreSupabase(
  handler: (req: Request, ctx: SupabaseContext) => Promise<Response>
): (req: Request) => Promise<Response> {
  return withSupabase(
    {
      auth: "none",
      cors: "disabled",
      env: getSupabaseEnvOverrides(),
    },
    handler
  );
}

export function isTableMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === "PGRST205" ||
    err.code === "42P01" ||
    Boolean(err.message && err.message.includes("Could not find the table"))
  );
}

export async function checkSupabaseTablesReady(
  admin: SupabaseClient,
  force = false
): Promise<{
  ready: boolean;
  missingTables: boolean;
  errorMessage?: string;
}> {
  const now = Date.now();
  if (!force && cachedTableStatus && now - cachedTableStatus.ts < 5000) {
    return cachedTableStatus.value;
  }
  const { error } = await admin.from("products").select("id").limit(1);
  const value = !error
    ? { ready: true, missingTables: false }
    : {
        ready: false,
        missingTables: isTableMissingError(error),
        errorMessage: error.message,
      };
  cachedTableStatus = { ts: now, value };
  return value;
}

export function serializeSupabaseProduct(row: Record<string, unknown>): Product {
  const rawStock = row.size_stock;
  const size_stock: Record<string, number> =
    typeof rawStock === "string"
      ? JSON.parse(rawStock || "{}")
      : ((rawStock as Record<string, number>) || {});
  const rawColors = row.colors;
  const colors: string[] =
    typeof rawColors === "string"
      ? JSON.parse(rawColors || "[]")
      : ((rawColors as string[]) || []);
  const rawImages = row.images;
  const images: string[] =
    typeof rawImages === "string"
      ? JSON.parse(rawImages || "[]")
      : ((rawImages as string[]) || []);
  const total_stock = Object.values(size_stock).reduce((sum, v) => sum + Number(v || 0), 0);

  return {
    id: String(row.id),
    title: String(row.title),
    department: String(row.department),
    subcategory: String(row.subcategory),
    price: Number(row.price || 0),
    mrp: Number(row.mrp || 0),
    description: String(row.description || ""),
    size_stock,
    total_stock,
    colors,
    images,
    is_new: Boolean(row.is_new ?? true),
    is_featured: Boolean(row.is_featured ?? false),
  };
}

export function isWebsiteChannel(channel?: string | null): boolean {
  const ch = (channel || "").trim().toLowerCase();
  return ch.includes("website") || ch.includes("whatsapp") || ch.includes("online") || ch.includes("web");
}

export function computeAnalyticsFromRows(
  products: Array<Record<string, unknown>>,
  sales: Array<Record<string, unknown>>,
  purchases: Array<Record<string, unknown>>,
  pendingOrdersCount = 0
) {
  let total_units = 0;
  let inventory_value = 0;
  for (const row of products) {
    const prod = serializeSupabaseProduct(row);
    total_units += prod.total_stock;
    inventory_value += prod.total_stock * prod.price;
  }

  let sales_revenue = 0;
  let sales_units = 0;
  let website_sales_revenue = 0;
  let website_sales_units = 0;
  let website_sales_count = 0;

  for (const s of sales) {
    const amt = Number(s.total_amount || 0);
    const q = Number(s.qty || 0);
    sales_revenue += amt;
    sales_units += q;
    if (isWebsiteChannel(String(s.channel || ""))) {
      website_sales_revenue += amt;
      website_sales_units += q;
      website_sales_count += 1;
    }
  }

  const purchases_cost = purchases.reduce((acc, pu) => acc + Number(pu.total_cost || 0), 0);
  const purchases_units = purchases.reduce((acc, pu) => acc + Number(pu.qty || 0), 0);

  return {
    total_products: products.length,
    total_units,
    inventory_value,
    sales_revenue,
    sales_units,
    sales_count: sales.length,
    website_sales_revenue,
    website_sales_units,
    website_sales_count,
    instore_sales_revenue: sales_revenue - website_sales_revenue,
    purchases_cost,
    purchases_units,
    net_cashflow: sales_revenue - purchases_cost,
    profit_margin_percent:
      sales_revenue > 0
        ? Math.round(((sales_revenue - purchases_cost) / sales_revenue) * 100)
        : 0,
    pending_website_orders: pendingOrdersCount,
  };
}

export async function ensureSupabaseSeeded(admin: SupabaseClient): Promise<void> {
  const { data: settingsRows, error: sErr } = await admin
    .from("store_settings")
    .select("id")
    .eq("id", 1)
    .limit(1);

  if (!sErr && (!settingsRows || settingsRows.length === 0)) {
    await admin.from("store_settings").upsert(DEFAULT_STORE_SETTINGS, { onConflict: "id" });
  }

  const { data: prodRows, error: pErr } = await admin.from("products").select("id").limit(1);
  if (!pErr && (!prodRows || prodRows.length === 0)) {
    const batch = DEFAULT_SEED_PRODUCTS.map((p) => ({
      id: p.id,
      title: p.title,
      department: p.department,
      subcategory: p.subcategory,
      price: p.price,
      mrp: p.mrp,
      description: p.description,
      size_stock: JSON.stringify(p.size_stock),
      colors: JSON.stringify(p.colors),
      images: JSON.stringify(p.images),
      is_new: p.is_new,
      is_featured: p.is_featured,
    }));
    await admin.from("products").insert(batch);
  }
}

export function verifyAdminHeaders(req: Request): boolean {
  return isAdminRequestAuthorized(req);
}

export function getAdminBackendHeaders(): Record<string, string> {
  return getServerAdminForwardHeaders();
}

export async function fetchFastApiFallback(path: string, init?: RequestInit): Promise<Response | null> {
  const hasExplicitBackend = Boolean((process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "").trim());
  const isLocalBackend = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(BACKEND_URL);
  if (process.env.VERCEL && (!hasExplicitBackend || isLocalBackend)) {
    return null;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res;
  } catch {
    return null;
  }
}
