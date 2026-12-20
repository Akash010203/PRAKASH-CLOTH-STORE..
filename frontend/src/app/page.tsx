import StorefrontApp from "@/components/StorefrontApp";
import { Product } from "@/lib/api";
import { DEFAULT_SEED_PRODUCTS, DEFAULT_STORE_SETTINGS, type StoreSettings } from "@/lib/catalog-defaults";
import {
  checkSupabaseTablesReady,
  createSupabaseServerClient,
  ensureSupabaseSeeded,
  fetchFastApiFallback,
  isSupabaseConfigured,
  serializeSupabaseProduct,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let products: Product[] = [];
  let settings: StoreSettings = DEFAULT_STORE_SETTINGS;

  if (isSupabaseConfigured()) {
    try {
      const admin = createSupabaseServerClient();
      const status = await checkSupabaseTablesReady(admin);
      if (status.ready) {
        await ensureSupabaseSeeded(admin);
        const [{ data: prodRows }, { data: setRows }] = await Promise.all([
          admin.from("products").select("*").order("created_at", { ascending: false }),
          admin.from("store_settings").select("*").eq("id", 1).limit(1),
        ]);
        if (prodRows) {
          products = prodRows.map((row) => serializeSupabaseProduct(row));
        }
        if (setRows?.[0]) {
          settings = { ...DEFAULT_STORE_SETTINGS, ...setRows[0] };
        }
      }
    } catch {
      // Fall through to FastAPI / default catalog
    }
  }

  if (products.length === 0) {
    const [pRes, sRes] = await Promise.all([
      fetchFastApiFallback("/api/products"),
      fetchFastApiFallback("/api/settings"),
    ]);
    if (pRes?.ok) {
      products = await pRes.json();
    }
    if (sRes?.ok) {
      settings = { ...DEFAULT_STORE_SETTINGS, ...(await sRes.json()) };
    }
  }

  if (products.length === 0) {
    products = DEFAULT_SEED_PRODUCTS;
  }

  return <StorefrontApp initialProducts={products} initialSettings={settings} />;
}
