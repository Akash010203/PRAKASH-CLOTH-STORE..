import { NextResponse } from "next/server";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import {
  checkSupabaseTablesReady,
  fetchFastApiFallback,
  isSupabaseConfigured,
  withStoreSupabase,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export const GET = withStoreSupabase(async (_req, ctx) => {
  const sbConfigured = isSupabaseConfigured();
  const tableStatus = sbConfigured
    ? await checkSupabaseTablesReady(ctx.supabaseAdmin, true)
    : { ready: false, missingTables: false, errorMessage: "Supabase credentials not configured" };

  const fastapiRes = await fetchFastApiFallback("/api/health");
  let fastapiData: Record<string, unknown> | null = null;
  if (fastapiRes?.ok) {
    try {
      fastapiData = await fastapiRes.json();
    } catch {
      fastapiData = null;
    }
  }

  return NextResponse.json({
    status: "ok",
    service: "Prakash Cloth Store Next.js + @supabase/server",
    database: tableStatus.ready
      ? "supabase"
      : (fastapiData?.database as string) || "local",
    supabase_configured: sbConfigured,
    supabase_tables_ready: tableStatus.ready,
    clerk_configured: Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY),
    image_storage: isCloudinaryConfigured() ? "cloudinary" : (fastapiData?.image_storage as string) || "local",
    fastapi_reachable: Boolean(fastapiRes?.ok),
  });
});
