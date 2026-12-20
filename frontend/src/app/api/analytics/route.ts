import { NextResponse } from "next/server";
import {
  checkSupabaseTablesReady,
  computeAnalyticsFromRows,
  ensureSupabaseSeeded,
  fetchFastApiFallback,
  getAdminBackendHeaders,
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
    await ensureSupabaseSeeded(ctx.supabaseAdmin);
    const [{ data: prods }, { data: sales }, { data: purchases }, { data: webOrders }] = await Promise.all([
      ctx.supabaseAdmin.from("products").select("id,title,department,subcategory,price,mrp,size_stock,colors,images"),
      ctx.supabaseAdmin.from("sales").select("qty,total_amount,channel"),
      ctx.supabaseAdmin.from("purchases").select("qty,total_cost"),
      ctx.supabaseAdmin.from("website_orders").select("id").eq("status", "pending"),
    ]);

    return NextResponse.json(
      computeAnalyticsFromRows(prods || [], sales || [], purchases || [], (webOrders || []).length)
    );
  }

  const fastapiRes = await fetchFastApiFallback("/api/analytics", {
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }

  return NextResponse.json(computeAnalyticsFromRows([], [], [], 0));
});
