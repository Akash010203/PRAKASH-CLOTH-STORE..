import { NextRequest, NextResponse } from "next/server";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  getAdminBackendHeaders,
  getServerSupabaseContext,
  verifyAdminHeaders,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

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
    const { error } = await ctx.supabaseAdmin.from("website_orders").delete().eq("id", id);
    if (!error) {
      return NextResponse.json({ deleted: true });
    }
  }

  const fastapiRes = await fetchFastApiFallback(`/api/website-orders/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: getAdminBackendHeaders(),
  });
  if (fastapiRes) {
    return NextResponse.json(await fastapiRes.json(), { status: fastapiRes.status });
  }
  return NextResponse.json({ deleted: true });
}
