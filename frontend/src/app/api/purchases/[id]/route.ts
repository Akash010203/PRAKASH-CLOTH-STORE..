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

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }
  const { id } = await context.params;
  const payload = await req.json();
  const ctx = await getServerSupabaseContext(req);
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const { data: purchRow, error: findErr } = await ctx.supabaseAdmin
      .from("purchases")
      .select("*")
      .eq("id", id)
      .single();

    if (findErr || !purchRow) {
      return NextResponse.json({ detail: "Purchase not found" }, { status: 404 });
    }

    const oldQty = Number(purchRow.qty || 0);
    const newQty =
      payload?.qty === undefined || payload?.qty === null || oldQty === 0
        ? oldQty
        : Math.round(Number(payload.qty));

    if (oldQty > 0 && newQty <= 0) {
      return NextResponse.json(
        { detail: "Quantity must be at least 1 (use Delete to remove this purchase)" },
        { status: 400 }
      );
    }

    if (oldQty > 0 && newQty !== oldQty) {
      const { data: prodRow } = await ctx.supabaseAdmin
        .from("products")
        .select("*")
        .eq("id", purchRow.product_id)
        .single();
      if (prodRow) {
        const prod = serializeSupabaseProduct(prodRow);
        const diff = newQty - oldQty;
        const nextStock = {
          ...prod.size_stock,
          [purchRow.size]: Math.max(0, Number(prod.size_stock[purchRow.size] || 0) + diff),
        };
        await ctx.supabaseAdmin
          .from("products")
          .update({ size_stock: JSON.stringify(nextStock) })
          .eq("id", prod.id);
      }
    }

    const newUnit =
      payload?.unit_cost === undefined || payload?.unit_cost === null
        ? Number(purchRow.unit_cost || 0)
        : Math.round(Number(payload.unit_cost));
    const newTotal = oldQty === 0 ? newUnit : newUnit * newQty;

    const patch = {
      supplier_name:
        payload?.supplier_name === undefined || payload?.supplier_name === null
          ? purchRow.supplier_name
          : String(payload.supplier_name).trim(),
      qty: newQty,
      unit_cost: newUnit,
      total_cost: newTotal,
    };

    const { error: updErr } = await ctx.supabaseAdmin.from("purchases").update(patch).eq("id", id);
    if (updErr) {
      return NextResponse.json({ detail: updErr.message }, { status: 400 });
    }
    return NextResponse.json({ updated: true, id, ...patch });
  }

  const fastapiRes = await fetchFastApiFallback(`/api/purchases/${encodeURIComponent(id)}`, {
    method: "PUT",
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
}

export async function DELETE(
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
    const { data: purchRow, error: findErr } = await ctx.supabaseAdmin
      .from("purchases")
      .select("*")
      .eq("id", id)
      .single();

    if (findErr || !purchRow) {
      return NextResponse.json({ detail: "Purchase not found" }, { status: 404 });
    }

    if (Number(purchRow.qty || 0) > 0) {
      const { data: prodRow } = await ctx.supabaseAdmin
        .from("products")
        .select("*")
        .eq("id", purchRow.product_id)
        .single();

      if (prodRow) {
        const prod = serializeSupabaseProduct(prodRow);
        const nextStock = {
          ...prod.size_stock,
          [purchRow.size]: Math.max(0, Number(prod.size_stock[purchRow.size] || 0) - Number(purchRow.qty || 0)),
        };
        await ctx.supabaseAdmin
          .from("products")
          .update({ size_stock: JSON.stringify(nextStock) })
          .eq("id", prod.id);
      }
    }

    await ctx.supabaseAdmin.from("purchases").delete().eq("id", id);
    return NextResponse.json({ deleted: true });
  }

  const fastapiRes = await fetchFastApiFallback(`/api/purchases/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
}
