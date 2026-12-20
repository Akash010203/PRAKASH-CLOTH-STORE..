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
  const payload = await req.json().catch(() => null);
  if (!payload || !String(payload.title || "").trim() || Number(payload.price || 0) <= 0) {
    return NextResponse.json({ detail: "Valid product title and positive price required" }, { status: 400 });
  }
  const safeImages = (Array.isArray(payload.images) ? payload.images : ["/images/girls-dress.jpg"])
    .map((u: unknown) => String(u || "").trim())
    .filter((u: string) => /^https?:\/\//i.test(u) || u.startsWith("/"));
  const ctx = await getServerSupabaseContext(req);
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const updates = {
      title: String(payload.title || "").trim().slice(0, 140),
      department: String(payload.department || "Girls Wear"),
      subcategory: String(payload.subcategory || "Sarees"),
      price: Math.max(1, Math.round(Number(payload.price || 0))),
      mrp: Math.max(0, Math.round(Number(payload.mrp || 0))),
      description: String(payload.description || "").slice(0, 1000),
      size_stock: JSON.stringify(payload.size_stock || {}),
      colors: JSON.stringify(payload.colors || ["Standard"]),
      images: JSON.stringify(safeImages.length ? safeImages : ["/images/girls-dress.jpg"]),
      is_new: Boolean(payload.is_new ?? true),
      is_featured: Boolean(payload.is_featured ?? false),
    };
    const { data, error } = await ctx.supabaseAdmin
      .from("products")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json({ detail: error?.message || "Product not found" }, { status: 404 });
    }
    return NextResponse.json(serializeSupabaseProduct(data));
  }

  const fastapiRes = await fetchFastApiFallback(`/api/products/${encodeURIComponent(id)}`, {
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
    const { data, error } = await ctx.supabaseAdmin
      .from("products")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 400 });
    }
    if (!data || data.length === 0) {
      return NextResponse.json({ detail: "Product not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  }

  const fastapiRes = await fetchFastApiFallback(`/api/products/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
}
