import { NextResponse } from "next/server";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  getAdminBackendHeaders,
  isWebsiteChannel,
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
  const channelReq = String(payload?.channel || "Website").trim() || "Website";

  if (!Number.isFinite(rawAmt)) {
    return NextResponse.json({ detail: "Invalid amount" }, { status: 400 });
  }

  if (mode === "set") {
    if (rawAmt < 0) {
      return NextResponse.json({ detail: "Target revenue cannot be negative" }, { status: 400 });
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
    let writeChannel = channelReq;

    if (mode === "set") {
      const { data: allSales } = await ctx.supabaseAdmin
        .from("sales")
        .select("total_amount,channel");
      const rows = (allSales || []) as Array<{ total_amount?: number; channel?: string }>;
      const chLower = channelReq.toLowerCase();
      let currentRev = 0;
      if (chLower === "all") {
        currentRev = rows.reduce((s, r) => s + Number(r.total_amount || 0), 0);
        writeChannel = "In-Store";
      } else if (isWebsiteChannel(channelReq)) {
        currentRev = rows
          .filter((r) => isWebsiteChannel(r.channel))
          .reduce((s, r) => s + Number(r.total_amount || 0), 0);
        writeChannel = "Website";
      } else {
        currentRev = rows
          .filter((r) => !isWebsiteChannel(r.channel))
          .reduce((s, r) => s + Number(r.total_amount || 0), 0);
        writeChannel = channelReq;
      }

      signedAmount = rawAmt - currentRev;
      if (signedAmount === 0) {
        return NextResponse.json({ id: null, total_amount: 0, delta: 0, target: rawAmt });
      }
      title = "Revenue Set";
      reason = String(payload?.reason || "").trim() || `Set ${channelReq} Revenue to INR ${rawAmt}`;
    } else {
      const amt = Math.abs(rawAmt);
      const isSub = mode === "subtract";
      signedAmount = isSub ? -amt : amt;
      title = isSub ? "Revenue Deduction" : "Revenue Addition";
      reason =
        String(payload?.reason || "").trim() ||
        (isSub ? "Manual Revenue Deduction" : "Manual Revenue Addition");
      writeChannel = channelReq.toLowerCase() === "all" ? "In-Store" : channelReq;
    }

    const { data, error } = await ctx.supabaseAdmin
      .from("sales")
      .insert({
        product_id: firstId,
        product_title: title,
        size: "Adjustment",
        qty: 0,
        unit_price: signedAmount,
        discount_percent: 0,
        total_amount: signedAmount,
        customer_name: reason,
        channel: writeChannel,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ detail: error.message }, { status: 400 });
    }
    return NextResponse.json({ id: data?.id, total_amount: signedAmount, delta: signedAmount });
  }

  const fastapiRes = await fetchFastApiFallback("/api/sales/adjust", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAdminBackendHeaders(),
    },
    body: JSON.stringify({
      amount: mode === "set" ? rawAmt : Math.abs(rawAmt),
      mode,
      reason: String(payload?.reason || "").trim(),
      channel: channelReq,
    }),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ detail: "Database unavailable" }, { status: 503 });
});
