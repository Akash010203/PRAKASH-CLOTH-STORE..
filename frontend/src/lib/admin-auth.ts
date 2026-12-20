import crypto from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "prakash_admin_session";

export function getExpectedAdminCredentials() {
  return {
    email: (process.env.ADMIN_EMAIL || "").trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || "",
  };
}

export function areAdminCredentialsConfigured(): boolean {
  const { email, password } = getExpectedAdminCredentials();
  return Boolean(email && password);
}

function sha256Digest(val: string): Buffer {
  return crypto.createHash("sha256").update(val, "utf8").digest();
}

export function constantTimeEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

function getSigningSecret(): string | null {
  const explicit = (process.env.ADMIN_SESSION_SECRET || "").trim();
  const { email, password } = getExpectedAdminCredentials();
  if (!email || !password) return null;
  const fallbackBase = process.env.CLERK_SECRET_KEY || "";
  if (!explicit && !fallbackBase) return null;
  const material = explicit || `${fallbackBase}:${password}:${email}:prakash-admin-v2`;
  return crypto.createHash("sha256").update(material, "utf8").digest("hex");
}

export function verifyAdminPasswordPair(email: string, password: string): boolean {
  const expected = getExpectedAdminCredentials();
  if (!expected.email || !expected.password) return false;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) return false;
  return constantTimeEqual(cleanEmail, expected.email) && constantTimeEqual(password, expected.password);
}

export function createAdminSessionToken(email: string, days = 30): string {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error("Admin session secret is not configured");
  }
  const payload = {
    email: email.trim().toLowerCase(),
    exp: Date.now() + days * 24 * 60 * 60 * 1000,
    jti: crypto.randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined | null): { email: string } | null {
  if (!token || !token.includes(".")) return null;
  const secret = getSigningSecret();
  if (!secret) return null;

  const [encoded, sig] = token.split(".", 2);
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed?.email || !parsed?.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    const { email: expectedEmail } = getExpectedAdminCredentials();
    if (!expectedEmail || !constantTimeEqual(String(parsed.email).trim().toLowerCase(), expectedEmail)) {
      return null;
    }
    return { email: expectedEmail };
  } catch {
    return null;
  }
}

export function verifySameOrigin(req: Request): boolean {
  const hostHeader = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  if (!hostHeader) return true;

  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === hostHeader;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get("referer");
  if (referer && req.method !== "GET" && req.method !== "HEAD") {
    try {
      return new URL(referer).host.toLowerCase() === hostHeader;
    } catch {
      return false;
    }
  }

  return true;
}

export function extractCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function isAdminRequestAuthorized(req: Request): boolean {
  if (!areAdminCredentialsConfigured()) return false;

  const givenEmail = req.headers.get("x-admin-email") || "";
  const givenPw = req.headers.get("x-admin-password") || "";
  if (givenEmail && givenPw && verifyAdminPasswordPair(givenEmail, givenPw)) {
    return true;
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase()) && !verifySameOrigin(req)) {
    return false;
  }

  const cookieToken = extractCookieValue(req.headers.get("cookie"), ADMIN_COOKIE_NAME);
  return Boolean(verifyAdminSessionToken(cookieToken));
}

export async function getServerAdminSession(): Promise<{ authenticated: boolean; email?: string }> {
  if (!areAdminCredentialsConfigured()) return { authenticated: false };
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE_NAME)?.value;
  const session = verifyAdminSessionToken(token);
  if (!session) return { authenticated: false };
  return { authenticated: true, email: session.email };
}

export function getServerAdminForwardHeaders(): Record<string, string> {
  const { email, password } = getExpectedAdminCredentials();
  if (!email || !password) return {};
  return {
    "x-admin-email": email,
    "x-admin-password": password,
  };
}
