import { NextRequest, NextResponse } from "next/server";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  getAdminBackendHeaders,
  getServerSupabaseContext,
  serializeSupabaseProduct,
  verifyAdminHeaders,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }
  const { id } = await context.params;
  const ctx = await getServerSupabaseContext(req);
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const { data: order, error: findErr } = await ctx.supabaseAdmin
      .from("website_orders")
      .select("*")
      .eq("id", id)
      .single();

    if (findErr || !order) {
      return NextResponse.json({ detail: "Website order not found" }, { status: 404 });
    }
    if (order.status === "confirmed") {
      return NextResponse.json({ detail: "Order already confirmed" }, { status: 400 });
    }

    const items =
      typeof order.items_json === "string"
        ? JSON.parse(order.items_json || "[]")
        : order.items_json || [];

    let confirmedTotal = 0;
    for (const item of items) {
      const pid = String(item.product_id);
      const size = String(item.size);
      const qty = Math.max(1, Number(item.qty || 1));
      const unitPrice = Number(item.unit_price || 0);

      const { data: prodRow, error: pErr } = await ctx.supabaseAdmin
        .from("products")
        .select("*")
        .eq("id", pid)
        .single();

      if (pErr || !prodRow) {
        return NextResponse.json({ detail: `Product ${item.title || pid} not found` }, { status: 404 });
      }
      const prod = serializeSupabaseProduct(prodRow);
      const avail = Number(prod.size_stock[size] || 0);
      if (qty > avail) {
        return NextResponse.json(
          { detail: `Only ${avail} units available for ${prod.title} (${size})` },
          { status: 400 }
        );
      }

      const nextStock = { ...prod.size_stock, [size]: avail - qty };
      await ctx.supabaseAdmin
        .from("products")
        .update({ size_stock: JSON.stringify(nextStock) })
        .eq("id", pid);

      const lineTotal = unitPrice * qty;
      confirmedTotal += lineTotal;
      await ctx.supabaseAdmin.from("sales").insert({
        product_id: pid,
        product_title: prod.title,
        size,
        qty,
        unit_price: unitPrice,
        discount_percent: 0,
        total_amount: lineTotal,
        customer_name: order.customer_name || "Website Customer",
        channel: "Website",
        clerk_user_id: order.clerk_user_id || null,
      });
    }

    await ctx.supabaseAdmin.from("website_orders").update({ status: "confirmed" }).eq("id", id);
    return NextResponse.json({ confirmed: true, total_amount: confirmedTotal });
  }

  const fastapiRes = await fetchFastApiFallback(`/api/website-orders/${encodeURIComponent(id)}/confirm`, {
    method: "POST",
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
}
