import { NextResponse } from "next/server";
import { DEFAULT_STORE_SETTINGS } from "@/lib/catalog-defaults";
import {
  checkSupabaseTablesReady,
  ensureSupabaseSeeded,
  fetchFastApiFallback,
  getAdminBackendHeaders,
  verifyAdminHeaders,
  withStoreSupabase,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const GET = withStoreSupabase(async (_req, ctx) => {
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);
  if (status.ready) {
    await ensureSupabaseSeeded(ctx.supabaseAdmin);
    const { data, error } = await ctx.supabaseAdmin
      .from("store_settings")
      .select("*")
      .eq("id", 1)
      .limit(1);

    if (!error && data && data[0]) {
      return NextResponse.json(data[0]);
    }
  }

  const fastapiRes = await fetchFastApiFallback("/api/settings");
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }

  return NextResponse.json(DEFAULT_STORE_SETTINGS);
});

export const PUT = withStoreSupabase(async (req, ctx) => {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }

  const payload = await req.json();
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const data = {
      ...DEFAULT_STORE_SETTINGS,
      ...payload,
      id: 1,
      store_discount_active: Boolean(payload.store_discount_active),
      store_discount_percent: Number(payload.store_discount_percent || 0),
    };
    const { data: saved, error } = await ctx.supabaseAdmin
      .from("store_settings")
      .upsert(data, { onConflict: "id" })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 400 });
    }
    return NextResponse.json(saved || data);
  }

  const fastapiRes = await fetchFastApiFallback("/api/settings", {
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
});
