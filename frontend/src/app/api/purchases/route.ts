import { NextResponse } from "next/server";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  getAdminBackendHeaders,
  serializeSupabaseProduct,
  verifyAdminHeaders,
  withStoreSupabase,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const GET = withStoreSupabase(async (req, ctx) => {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }

  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);
  if (status.ready) {
    const { data, error } = await ctx.supabaseAdmin
      .from("purchases")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && data) {
      return NextResponse.json(data);
    }
  }

  const fastapiRes = await fetchFastApiFallback("/api/purchases", {
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }
  return NextResponse.json([]);
});

export const POST = withStoreSupabase(async (req, ctx) => {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }

  const payload = await req.json();
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const { data: prodRow, error: pErr } = await ctx.supabaseAdmin
      .from("products")
      .select("*")
      .eq("id", payload.product_id)
      .single();

    if (pErr || !prodRow) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }

    const prod = serializeSupabaseProduct(prodRow);
    const size = String(payload.size || "");
    const qty = Math.max(1, Number(payload.qty || 1));
    const unitCost = Math.max(0, Number(payload.unit_cost || 0));
    const nextStock = {
      ...prod.size_stock,
      [size]: Number(prod.size_stock[size] || 0) + qty,
    };

    await ctx.supabaseAdmin
      .from("products")
      .update({ size_stock: JSON.stringify(nextStock) })
      .eq("id", prod.id);

    const totalCost = unitCost * qty;
    const { data: purchRow, error: puErr } = await ctx.supabaseAdmin
      .from("purchases")
      .insert({
        product_id: prod.id,
        product_title: prod.title,
        size,
        qty,
        unit_cost: unitCost,
        total_cost: totalCost,
        supplier_name: String(payload.supplier_name || "Supplier"),
      })
      .select()
      .single();

    if (puErr) {
      return NextResponse.json({ detail: puErr.message }, { status: 400 });
    }

    return NextResponse.json({
      id: purchRow?.id,
      updated_size_stock: nextStock[size],
      total_cost: totalCost,
    });
  }

  const fastapiRes = await fetchFastApiFallback("/api/purchases", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAdminBackendHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
});
