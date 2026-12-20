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
    const { data: saleRow, error: findErr } = await ctx.supabaseAdmin
      .from("sales")
      .select("*")
      .eq("id", id)
      .single();

    if (findErr || !saleRow) {
      return NextResponse.json({ detail: "Sale not found" }, { status: 404 });
    }

    const oldQty = Number(saleRow.qty || 0);
    const newQty =
      payload?.qty === undefined || payload?.qty === null || oldQty === 0
        ? oldQty
        : Math.round(Number(payload.qty));

    if (oldQty > 0 && newQty <= 0) {
      return NextResponse.json(
        { detail: "Quantity must be at least 1 (use Delete to remove this sale)" },
        { status: 400 }
      );
    }

    if (oldQty > 0 && newQty !== oldQty) {
      const { data: prodRow } = await ctx.supabaseAdmin
        .from("products")
        .select("*")
        .eq("id", saleRow.product_id)
        .single();
      if (prodRow) {
        const prod = serializeSupabaseProduct(prodRow);
        const avail = Number(prod.size_stock[saleRow.size] || 0);
        const diff = newQty - oldQty;
        if (diff > 0 && diff > avail) {
          return NextResponse.json(
            { detail: `Only ${avail} extra units available in ${saleRow.size}` },
            { status: 400 }
          );
        }
        const nextStock = {
          ...prod.size_stock,
          [saleRow.size]: Math.max(0, avail - diff),
        };
        await ctx.supabaseAdmin
          .from("products")
          .update({ size_stock: JSON.stringify(nextStock) })
          .eq("id", prod.id);
      }
    }

    const newUnit =
      payload?.unit_price === undefined || payload?.unit_price === null
        ? Number(saleRow.unit_price || 0)
        : Math.round(Number(payload.unit_price));
    const newDisc =
      payload?.discount_percent === undefined || payload?.discount_percent === null
        ? Number(saleRow.discount_percent || 0)
        : Math.max(0, Math.min(80, Math.round(Number(payload.discount_percent))));
    const newTotal = oldQty === 0 ? newUnit : newUnit * newQty;

    const patch = {
      customer_name:
        payload?.customer_name === undefined || payload?.customer_name === null
          ? saleRow.customer_name
          : String(payload.customer_name).trim(),
      channel:
        payload?.channel === undefined || payload?.channel === null
          ? saleRow.channel
          : String(payload.channel).trim() || "In-Store",
      qty: newQty,
      unit_price: newUnit,
      discount_percent: newDisc,
      total_amount: newTotal,
    };

    const { error: updErr } = await ctx.supabaseAdmin.from("sales").update(patch).eq("id", id);
    if (updErr) {
      return NextResponse.json({ detail: updErr.message }, { status: 400 });
    }
    return NextResponse.json({ updated: true, id, ...patch });
  }

  const fastapiRes = await fetchFastApiFallback(`/api/sales/${encodeURIComponent(id)}`, {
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
    const { data: saleRow, error: findErr } = await ctx.supabaseAdmin
      .from("sales")
      .select("*")
      .eq("id", id)
      .single();

    if (findErr || !saleRow) {
      return NextResponse.json({ detail: "Sale not found" }, { status: 404 });
    }

    if (Number(saleRow.qty || 0) > 0) {
      const { data: prodRow } = await ctx.supabaseAdmin
        .from("products")
        .select("*")
        .eq("id", saleRow.product_id)
        .single();

      if (prodRow) {
        const prod = serializeSupabaseProduct(prodRow);
        const nextStock = {
          ...prod.size_stock,
          [saleRow.size]: Number(prod.size_stock[saleRow.size] || 0) + Number(saleRow.qty || 0),
        };
        await ctx.supabaseAdmin
          .from("products")
          .update({ size_stock: JSON.stringify(nextStock) })
          .eq("id", prod.id);
      }
    }

    await ctx.supabaseAdmin.from("sales").delete().eq("id", id);
    return NextResponse.json({ deleted: true });
  }

  const fastapiRes = await fetchFastApiFallback(`/api/sales/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
}
