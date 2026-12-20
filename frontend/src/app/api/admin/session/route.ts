import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  areAdminCredentialsConfigured,
  createAdminSessionToken,
  getServerAdminSession,
  verifyAdminPasswordPair,
  verifySameOrigin,
} from "@/lib/admin-auth";
import {
  clearAdminLoginFailures,
  getAdminLoginLockStatus,
  getClientIp,
  recordAdminLoginFailure,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function isHttpsRequest(req: Request): boolean {
  const forwarded = (req.headers.get("x-forwarded-proto") || "").split(",")[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return Boolean(process.env.VERCEL);
  }
}

export async function GET() {
  const session = await getServerAdminSession();
  return NextResponse.json(session, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ detail: "Cross-origin admin login blocked." }, { status: 403 });
  }

  if (!areAdminCredentialsConfigured()) {
    return NextResponse.json(
      { detail: "Admin access is disabled until ADMIN_EMAIL and ADMIN_PASSWORD are configured." },
      { status: 503 }
    );
  }

  const ip = getClientIp(req);
  const lockStatus = getAdminLoginLockStatus(ip);
  if (lockStatus.locked) {
    const mins = Math.max(1, Math.ceil(lockStatus.retryAfterSec / 60));
    return NextResponse.json(
      { detail: `Too many failed login attempts. Try again in ${mins} minute(s).` },
      {
        status: 429,
        headers: { "Retry-After": String(lockStatus.retryAfterSec) },
      }
    );
  }

  const body = await req.json().catch(() => ({}));
  const email = String(body?.email || "");
  const password = String(body?.password || "");
  const remember = body?.remember !== false;

  if (!verifyAdminPasswordPair(email, password)) {
    const failInfo = recordAdminLoginFailure(ip);
    if (failInfo.locked) {
      return NextResponse.json(
        { detail: "Too many failed login attempts. Admin login locked for 15 minutes." },
        {
          status: 429,
          headers: { "Retry-After": String(failInfo.retryAfterSec) },
        }
      );
    }
    return NextResponse.json(
      {
        detail: `Incorrect admin Gmail or password. (${failInfo.remainingAttempts} attempt${failInfo.remainingAttempts === 1 ? "" : "s"} remaining)`,
      },
      { status: 401 }
    );
  }

  clearAdminLoginFailures(ip);
  const days = remember ? 30 : 1;
  const token = createAdminSessionToken(email, days);
  const res = NextResponse.json(
    {
      authenticated: true,
      email: email.trim().toLowerCase(),
      rememberDays: days,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    path: "/",
    ...(remember ? { maxAge: 60 * 60 * 24 * 30 } : {}),
  });
  return res;
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ detail: "Cross-origin request blocked." }, { status: 403 });
  }
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: 0,
  });
  return res;
}
