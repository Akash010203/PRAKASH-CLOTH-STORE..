import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  withStoreSupabase,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const GET = withStoreSupabase(async (req, ctx) => {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ guest: true, wishlist: [], bag: [], orders: [] });
  }

  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);
  if (status.ready) {
    const { data, error } = await ctx.supabaseAdmin
      .from("user_saved_data")
      .select("*")
      .eq("clerk_user_id", userId)
      .limit(1);

    if (!error) {
      const row = data?.[0];
      if (!row) {
        return NextResponse.json({ guest: false, wishlist: [], bag: [], orders: [] });
      }
      return NextResponse.json({
        guest: false,
        wishlist: JSON.parse(row.wishlist_json || "[]"),
        bag: JSON.parse(row.bag_json || "[]"),
        orders: JSON.parse(row.orders_json || "[]"),
      });
    }
  }

  const authHeader = req.headers.get("authorization") || "";
  const fastapiRes = await fetchFastApiFallback("/api/users/me/saved", {
    headers: authHeader ? { Authorization: authHeader } : {},
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }

  return NextResponse.json({ guest: false, wishlist: [], bag: [], orders: [] });
});

export const PUT = withStoreSupabase(async (req, ctx) => {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ detail: "Sign in via Clerk to persist customer data" }, { status: 401 });
  }

  const rl = checkRateLimit("user-saved", userId, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { detail: "Too many save requests. Please slow down." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const raw = await req.json().catch(() => null);
  if (!raw || typeof raw !== "object") {
    return NextResponse.json({ detail: "Invalid payload" }, { status: 400 });
  }
  const payload = {
    email: raw.email ? String(raw.email).trim().slice(0, 120) : null,
    wishlist: Array.isArray(raw.wishlist) ? raw.wishlist.slice(0, 100) : [],
    bag: Array.isArray(raw.bag) ? raw.bag.slice(0, 50) : [],
    orders: Array.isArray(raw.orders) ? raw.orders.slice(0, 50) : [],
  };
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const { error } = await ctx.supabaseAdmin.from("user_saved_data").upsert(
      {
        clerk_user_id: userId,
        email: payload.email || null,
        wishlist_json: JSON.stringify(payload.wishlist || []),
        bag_json: JSON.stringify(payload.bag || []),
        orders_json: JSON.stringify(payload.orders || []),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "clerk_user_id" }
    );

    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 400 });
    }
    return NextResponse.json({ saved: true });
  }

  const authHeader = req.headers.get("authorization") || "";
  const fastapiRes = await fetchFastApiFallback("/api/users/me/saved", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(authHeader ? { Authorization: authHeader } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }

  return NextResponse.json({ saved: false }, { status: 503 });
});
