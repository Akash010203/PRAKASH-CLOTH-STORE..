import crypto from "crypto";
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { DEFAULT_STORE_SETTINGS } from "@/lib/catalog-defaults";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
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
      .from("website_orders")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (!error && data) {
      return NextResponse.json(
        data.map((row) => ({
          id: row.id,
          customer_name: row.customer_name || "Website Customer",
          clerk_user_id: row.clerk_user_id || null,
          items: typeof row.items_json === "string" ? JSON.parse(row.items_json || "[]") : row.items_json || [],
          total_amount: Number(row.total_amount || 0),
          status: row.status || "pending",
          created_at: String(row.created_at || ""),
        }))
      );
    }
  }

  const fastapiRes = await fetchFastApiFallback("/api/website-orders", {
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }
  return NextResponse.json([]);
});

export const POST = withStoreSupabase(async (req, ctx) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit("website-orders", ip, 8, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { detail: "Too many orders from this device. Please wait a few minutes before ordering again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ detail: "Invalid order payload" }, { status: 400 });
  }

  // Honeypot anti-bot check
  if (String(payload.website_hp || payload.company || "").trim() !== "") {
    return NextResponse.json({ detail: "Invalid submission" }, { status: 400 });
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0 || rawItems.length > 20) {
    return NextResponse.json({ detail: "Order must contain 1 to 20 items" }, { status: 400 });
  }

  const cleanCustomerName =
    String(payload.customer_name || "Website Customer")
      .replace(/[\r\n\t]+/g, " ")
      .trim()
      .slice(0, 80) || "Website Customer";

  // Prefer server-verified Clerk userId; never trust spoofed clerk_user_id from anonymous clients
  let verifiedClerkUserId: string | null = null;
  try {
    const authRes = await auth();
    verifiedClerkUserId = authRes.userId || null;
  } catch {
    verifiedClerkUserId = null;
  }

  const normalizedItems = [];
  for (const it of rawItems) {
    const product_id = String(it?.product_id || "").trim().slice(0, 64);
    const size = String(it?.size || "").trim().slice(0, 32);
    const color = String(it?.color || "Standard").trim().slice(0, 40) || "Standard";
    const qty = Math.round(Number(it?.qty || 0));
    if (!product_id || !size || !Number.isFinite(qty) || qty < 1 || qty > 25) {
      return NextResponse.json({ detail: "Invalid product, size, or quantity (1-25)" }, { status: 400 });
    }
    normalizedItems.push({ product_id, size, color, qty });
  }

  const orderId = `wo_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);

  if (status.ready) {
    const productIds = Array.from(new Set(normalizedItems.map((i) => i.product_id)));
    const [{ data: prodRows }, { data: setRows }] = await Promise.all([
      ctx.supabaseAdmin.from("products").select("*").in("id", productIds),
      ctx.supabaseAdmin.from("store_settings").select("*").eq("id", 1).limit(1),
    ]);

    const settings = { ...DEFAULT_STORE_SETTINGS, ...(setRows?.[0] || {}) };
    const prodMap = new Map((prodRows || []).map((r) => [String(r.id), serializeSupabaseProduct(r)]));

    const pricedItems = [];
    let totalAmount = 0;

    for (const item of normalizedItems) {
      const prod = prodMap.get(item.product_id);
      if (!prod) {
        return NextResponse.json({ detail: `Product ${item.product_id} not found` }, { status: 404 });
      }
      const avail = Number(prod.size_stock[item.size] || 0);
      if (item.qty > avail) {
        return NextResponse.json(
          { detail: `Only ${avail} units available for ${prod.title} (${item.size})` },
          { status: 400 }
        );
      }

      const discOn =
        Boolean(settings.store_discount_active) &&
        Number(settings.store_discount_percent || 0) > 0 &&
        (settings.store_discount_dept === "All" || settings.store_discount_dept === prod.department);
      const unitPrice = discOn
        ? Math.round(prod.price * (1 - Number(settings.store_discount_percent) / 100))
        : prod.price;

      totalAmount += unitPrice * item.qty;
      pricedItems.push({
        product_id: prod.id,
        title: prod.title,
        size: item.size,
        color: item.color,
        qty: item.qty,
        unit_price: unitPrice,
      });
    }

    const { error } = await ctx.supabaseAdmin.from("website_orders").insert({
      id: orderId,
      customer_name: cleanCustomerName,
      clerk_user_id: verifiedClerkUserId,
      items_json: JSON.stringify(pricedItems),
      total_amount: totalAmount,
      status: "pending",
    });

    if (!error) {
      return NextResponse.json({ id: orderId, total_amount: totalAmount, status: "pending" });
    }
    return NextResponse.json({ detail: error.message || "Could not save order" }, { status: 400 });
  }

  const fastapiRes = await fetchFastApiFallback("/api/website-orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": ip,
    },
    body: JSON.stringify({
      customer_name: cleanCustomerName,
      clerk_user_id: verifiedClerkUserId,
      items: normalizedItems.map((it) => ({ ...it, title: "", unit_price: 0 })),
    }),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Order service temporarily unavailable" }, { status: 503 });
});
