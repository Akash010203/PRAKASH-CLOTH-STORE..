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
    const { data: rows } = await ctx.supabaseAdmin.from("purchases").select("*");
    const list = rows || [];

    if (restoreStock) {
      for (const purch of list) {
        const qty = Number(purch.qty || 0);
        if (qty > 0 && purch.product_id && purch.size) {
          const { data: prodRow } = await ctx.supabaseAdmin
            .from("products")
            .select("*")
            .eq("id", purch.product_id)
            .single();
          if (prodRow) {
            const prod = serializeSupabaseProduct(prodRow);
            const nextStock = {
              ...prod.size_stock,
              [purch.size]: Math.max(0, Number(prod.size_stock[purch.size] || 0) - qty),
            };
            await ctx.supabaseAdmin
              .from("products")
              .update({ size_stock: JSON.stringify(nextStock) })
              .eq("id", prod.id);
          }
        }
      }
    }

    for (const purch of list) {
      await ctx.supabaseAdmin.from("purchases").delete().eq("id", purch.id);
    }
    return NextResponse.json({ cleared: list.length });
  }

  const fastapiRes = await fetchFastApiFallback("/api/purchases/reset", {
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
