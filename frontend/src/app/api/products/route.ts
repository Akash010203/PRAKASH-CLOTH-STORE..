import crypto from "crypto";
import { NextResponse } from "next/server";
import { DEFAULT_SEED_PRODUCTS } from "@/lib/catalog-defaults";
import {
  checkSupabaseTablesReady,
  ensureSupabaseSeeded,
  fetchFastApiFallback,
  getAdminBackendHeaders,
  serializeSupabaseProduct,
  verifyAdminHeaders,
  withStoreSupabase,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const GET = withStoreSupabase(async (_req, ctx) => {
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);
  if (status.ready) {
    await ensureSupabaseSeeded(ctx.supabaseAdmin);
    const { data, error } = await ctx.supabaseAdmin
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && data) {
      return NextResponse.json(data.map((row) => serializeSupabaseProduct(row)));
    }
  }

  const fastapiRes = await fetchFastApiFallback("/api/products");
  if (fastapiRes?.ok) {
    const fallbackData = await fastapiRes.json();
    return NextResponse.json(fallbackData);
  }

  return NextResponse.json(DEFAULT_SEED_PRODUCTS);
});

export const POST = withStoreSupabase(async (req, ctx) => {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }

  const payload = await req.json().catch(() => null);
  if (!payload || !String(payload.title || "").trim() || Number(payload.price || 0) <= 0) {
    return NextResponse.json({ detail: "Valid product title and positive price required" }, { status: 400 });
  }
  const safeImages = (Array.isArray(payload.images) ? payload.images : ["/images/girls-dress.jpg"])
    .map((u: unknown) => String(u || "").trim())
    .filter((u: string) => /^https?:\/\//i.test(u) || u.startsWith("/"));
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const row = {
      id: `p_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`,
      title: String(payload.title || "").trim().slice(0, 140),
      department: String(payload.department || "Girls Wear"),
      subcategory: String(payload.subcategory || "Sarees"),
      price: Math.max(1, Math.round(Number(payload.price || 0))),
      mrp: Math.max(0, Math.round(Number(payload.mrp || 0))),
      description: String(payload.description || "").slice(0, 1000),
      size_stock: JSON.stringify(payload.size_stock || { "Free Size": 5 }),
      colors: JSON.stringify(payload.colors || ["Standard"]),
      images: JSON.stringify(safeImages.length ? safeImages : ["/images/girls-dress.jpg"]),
      is_new: Boolean(payload.is_new ?? true),
      is_featured: Boolean(payload.is_featured ?? false),
    };

    const { data, error } = await ctx.supabaseAdmin
      .from("products")
      .insert(row)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json({ detail: error?.message || "Failed to create product" }, { status: 400 });
    }
    return NextResponse.json(serializeSupabaseProduct(data));
  }

  const fastapiRes = await fetchFastApiFallback("/api/products", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAdminBackendHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }

  return NextResponse.json(
    { detail: "Supabase tables not created yet. Run supabase_schema.sql in Supabase SQL Editor." },
    { status: 503 }
  );
});
