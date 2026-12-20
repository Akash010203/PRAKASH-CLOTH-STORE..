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
      .from("sales")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && data) {
      return NextResponse.json(data);
    }
  }

  const fastapiRes = await fetchFastApiFallback("/api/sales", {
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
    const avail = Number(prod.size_stock[size] || 0);
    if (qty > avail) {
      return NextResponse.json({ detail: `Only ${avail} units available in ${size}` }, { status: 400 });
    }

    const nextStock = { ...prod.size_stock, [size]: avail - qty };
    await ctx.supabaseAdmin
      .from("products")
      .update({ size_stock: JSON.stringify(nextStock) })
      .eq("id", prod.id);

    const discPct = Math.max(0, Math.min(80, Math.round(Number(payload.discount_percent || 0))));
    const unitPrice = Math.round(prod.price * (1 - discPct / 100));
    const totalAmount = unitPrice * qty;

    const { data: saleRow, error: sErr } = await ctx.supabaseAdmin
      .from("sales")
      .insert({
        product_id: prod.id,
        product_title: prod.title,
        size,
        qty,
        unit_price: unitPrice,
        discount_percent: discPct,
        total_amount: totalAmount,
        customer_name: String(payload.customer_name || "Walk-in"),
        channel: String(payload.channel || "WhatsApp"),
        clerk_user_id: payload.clerk_user_id || null,
      })
      .select()
      .single();

    if (sErr) {
      return NextResponse.json({ detail: sErr.message }, { status: 400 });
    }

    return NextResponse.json({
      id: saleRow?.id,
      remaining_size_stock: nextStock[size],
      total_amount: totalAmount,
    });
  }

  const fastapiRes = await fetchFastApiFallback("/api/sales", {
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
