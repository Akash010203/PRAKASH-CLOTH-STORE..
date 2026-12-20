import { NextResponse } from "next/server";
import { DEFAULT_SEED_PRODUCTS, DEFAULT_STORE_SETTINGS } from "@/lib/catalog-defaults";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  serializeSupabaseProduct,
  withStoreSupabase,
} from "@/lib/supabase";
import type { Product } from "@/lib/api";

export const dynamic = "force-dynamic";

export const POST = withStoreSupabase(async (req, ctx) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit("chat", ip, 15, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { detail: "Too many messages. Please wait a few minutes or WhatsApp us directly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const body = await req.json().catch(() => null);
  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  const messages = rawMessages
    .slice(-10)
    .map((m: { role?: unknown; content?: unknown }) => ({
      role: m?.role === "assistant" ? "assistant" : "user",
      content: String(m?.content || "").trim().slice(0, 500),
    }))
    .filter((m: { content: string }) => m.content.length > 0);

  if (messages.length === 0) {
    return NextResponse.json({ detail: "Message cannot be empty" }, { status: 400 });
  }

  // Try FastAPI + Groq RAG first if running
  const fastapiRes = await fetchFastApiFallback("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": ip,
    },
    body: JSON.stringify({ messages }),
  });
  if (fastapiRes?.ok) {
    return NextResponse.json(await fastapiRes.json());
  }

  // Fallback: live Supabase catalog assistant inside Next.js
  let products: Product[] = DEFAULT_SEED_PRODUCTS;
  let settings = DEFAULT_STORE_SETTINGS;

  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);
  if (status.ready) {
    const [{ data: prodRows }, { data: setRows }] = await Promise.all([
      ctx.supabaseAdmin.from("products").select("*"),
      ctx.supabaseAdmin.from("store_settings").select("*").eq("id", 1).limit(1),
    ]);
    if (prodRows && prodRows.length > 0) {
      products = prodRows.map((r) => serializeSupabaseProduct(r));
    }
    if (setRows && setRows[0]) {
      settings = { ...DEFAULT_STORE_SETTINGS, ...setRows[0] };
    }
  }

  const query = (messages[messages.length - 1]?.content || "").toLowerCase();
  const isZeroSize = /0\s*size|zero\s*size|baby|kid|bacch/.test(query);
  const isStoreInfo = /address|location|kaha|kahan|timing|open|phone|whatsapp|shop/.test(query);

  if (isStoreInfo) {
    return NextResponse.json({
      reply: `Prakash Cloth Store is located at ${settings.store_address}. Timings: ${settings.store_timings}. WhatsApp/Call: ${settings.display_phone}. Direct WhatsApp & Call ordering available!`,
      sources: ["Store Info"],
    });
  }

  const matches = products
    .filter((p) => {
      if (isZeroSize) return Number(p.size_stock["0 Size"] || 0) > 0;
      const hay = `${p.title} ${p.department} ${p.subcategory} ${p.description}`.toLowerCase();
      return query.split(/\s+/).some((w: string) => w.length > 2 && hay.includes(w));
    })
    .slice(0, 3);

  const picks = matches.length > 0 ? matches : products.slice(0, 3);
  const summary = picks
    .map((p) => {
      const stockPreview = Object.entries(p.size_stock)
        .filter(([, q]) => q > 0)
        .slice(0, 4)
        .map(([s, q]) => `${s}: ${q}`)
        .join(", ");
      return `• ${p.title} (₹${p.price}) — ${stockPreview || "In Stock"}`;
    })
    .join("\n");

  return NextResponse.json({
    reply: `Here are live matches from our catalog:\n${summary}\n\nTap "Buy Now" on any outfit to pick your size/color and order directly on WhatsApp (${settings.display_phone}).`,
    sources: picks.map((p) => p.title),
  });
});
