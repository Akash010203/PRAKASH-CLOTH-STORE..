import { NextResponse } from "next/server";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  getAdminBackendHeaders,
  verifyAdminHeaders,
  withStoreSupabase,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const POST = withStoreSupabase(async (req, ctx) => {
  if (!verifyAdminHeaders(req)) {
    return NextResponse.json({ detail: "Invalid admin email or password" }, { status: 401 });
  }

  const payload = await req.json();
  const mode = String(payload?.mode || "subtract").trim().toLowerCase();
  const rawAmt = Math.round(Number(payload?.amount || 0));

  if (!Number.isFinite(rawAmt)) {
    return NextResponse.json({ detail: "Invalid amount" }, { status: 400 });
  }

  if (mode === "set") {
    if (rawAmt < 0) {
      return NextResponse.json({ detail: "Target cost cannot be negative" }, { status: 400 });
    }
  } else if (Math.abs(rawAmt) <= 0) {
    return NextResponse.json({ detail: "Amount must be greater than 0" }, { status: 400 });
  }

  const status = await checkSupabaseTablesReady(ctx.supabaseAdmin);
  if (status.ready) {
    const { data: prods } = await ctx.supabaseAdmin.from("products").select("id").limit(1);
    const firstId = prods?.[0]?.id;
    if (!firstId) {
      return NextResponse.json({ detail: "At least one product is required" }, { status: 400 });
    }

    let signedAmount = 0;
    let title = "";
    let reason = "";

    if (mode === "set") {
      const { data: allPurch } = await ctx.supabaseAdmin.from("purchases").select("total_cost");
      const currentCost = ((allPurch || []) as Array<{ total_cost?: number }>).reduce(
        (s, r) => s + Number(r.total_cost || 0),
        0
      );
      signedAmount = rawAmt - currentCost;
      if (signedAmount === 0) {
        return NextResponse.json({ id: null, total_cost: 0, delta: 0, target: rawAmt });
      }
      title = "Purchase Cost Set";
      reason = String(payload?.reason || "").trim() || `Set Purchases Cost to INR ${rawAmt}`;
    } else {
      const amt = Math.abs(rawAmt);
      const isSub = mode === "subtract";
      signedAmount = isSub ? -amt : amt;
      title = isSub ? "Purchase Cost Deduction" : "Purchase Cost Addition";
      reason =
        String(payload?.reason || "").trim() ||
        (isSub ? "Manual Cost Deduction" : "Manual Cost Addition");
    }

    const { data, error } = await ctx.supabaseAdmin
      .from("purchases")
      .insert({
        product_id: firstId,
        product_title: title,
        size: "Adjustment",
        qty: 0,
        unit_cost: signedAmount,
        total_cost: signedAmount,
        supplier_name: reason,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 400 });
    }
    return NextResponse.json({ id: data?.id, total_cost: signedAmount, delta: signedAmount });
  }

  const fastapiRes = await fetchFastApiFallback("/api/purchases/adjust", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAdminBackendHeaders(),
    },
    body: JSON.stringify({
      amount: mode === "set" ? rawAmt : Math.abs(rawAmt),
      mode,
      reason: String(payload?.reason || "").trim(),
    }),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
});
