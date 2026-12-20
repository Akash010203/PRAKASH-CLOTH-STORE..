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

export const POST = withStoreSupabase(async (req, ctx) => {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }

  const payload = await req.json().catch(() => ({}));
  const restoreStock = Boolean(payload?.restore_stock);

  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);
  if (status.ready) {
    const { data: rows, error } = await ctx.supabaseAdmin.from("sales").select("*");
    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 400 });
    }

    const salesList = rows || [];
    if (restoreStock) {
      for (const sale of salesList) {
        const qty = Number(sale.qty || 0);
        if (qty > 0) {
          const { data: prodRow } = await ctx.supabaseAdmin
            .from("products")
            .select("*")
            .eq("id", sale.product_id)
            .single();
          if (prodRow) {
            const prod = serializeSupabaseProduct(prodRow);
            const nextStock = {
              ...prod.size_stock,
              [sale.size]: Number(prod.size_stock[sale.size] || 0) + qty,
            };
            await ctx.supabaseAdmin
              .from("products")
              .update({ size_stock: JSON.stringify(nextStock) })
              .eq("id", prod.id);
          }
        }
      }
    }

    for (const sale of salesList) {
      await ctx.supabaseAdmin.from("sales").delete().eq("id", sale.id);
    }

    return NextResponse.json({ cleared: salesList.length });
  }

  const fastapiRes = await fetchFastApiFallback("/api/sales/reset", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAdminBackendHeaders(),
    },
    body: JSON.stringify({ restore_stock: restoreStock }),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
});
