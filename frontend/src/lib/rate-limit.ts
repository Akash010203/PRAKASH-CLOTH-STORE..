interface Bucket {
  count: number;
  resetAt: number;
}

interface LockState {
  failures: number;
  blockedUntil: number;
  windowResetAt: number;
}

const rateBuckets = new Map<string, Bucket>();
const loginLocks = new Map<string, LockState>();

/**
 * Extracts client IP consistently behind Vercel/Render proxies or localhost.
 */
export function getClientIp(req: Request): string {
  const vercelIp = req.headers.get("x-vercel-forwarded-for");
  if (vercelIp) {
    const first = vercelIp.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "127.0.0.1";
}

function pruneMap<T extends { resetAt?: number; windowResetAt?: number; blockedUntil?: number }>(
  map: Map<string, T>,
  maxSize = 5000
) {
  if (map.size <= maxSize) return;
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    const exp = Math.max(v.resetAt || 0, v.windowResetAt || 0, v.blockedUntil || 0);
    if (now > exp) map.delete(k);
  }
}

/**
 * Sliding-window fixed-interval rate limiter for public spam/DoS prevention.
 */
export function checkRateLimit(
  namespace: string,
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  pruneMap(rateBuckets);
  const id = `${namespace}:${key}`;
  const now = Date.now();
  const existing = rateBuckets.get(id);

  if (!existing || now >= existing.resetAt) {
    rateBuckets.set(id, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, limit - 1) };
  }

  if (existing.count >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, limit - existing.count) };
}

/**
 * Brute-force lockout tracker specifically for Admin sign-in attempts.
 */
export function getAdminLoginLockStatus(
  ip: string,
  maxFailures = 5,
  lockDurationMs = 15 * 60 * 1000
): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const st = loginLocks.get(ip);
  if (!st) return { locked: false, retryAfterSec: 0 };

  if (st.blockedUntil > now) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((st.blockedUntil - now) / 1000)) };
  }
  if (now > st.windowResetAt) {
    loginLocks.delete(ip);
    return { locked: false, retryAfterSec: 0 };
  }
  if (st.failures >= maxFailures) {
    st.blockedUntil = now + lockDurationMs;
    return { locked: true, retryAfterSec: Math.ceil(lockDurationMs / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordAdminLoginFailure(
  ip: string,
  maxFailures = 5,
  windowMs = 15 * 60 * 1000,
  lockDurationMs = 15 * 60 * 1000
): { locked: boolean; remainingAttempts: number; retryAfterSec: number } {
  pruneMap(loginLocks);
  const now = Date.now();
  const st = loginLocks.get(ip);

  if (!st || now > st.windowResetAt) {
    loginLocks.set(ip, { failures: 1, blockedUntil: 0, windowResetAt: now + windowMs });
    return { locked: false, remainingAttempts: Math.max(0, maxFailures - 1), retryAfterSec: 0 };
  }

  st.failures += 1;
  if (st.failures >= maxFailures) {
    st.blockedUntil = now + lockDurationMs;
    return {
      locked: true,
      remainingAttempts: 0,
      retryAfterSec: Math.ceil(lockDurationMs / 1000),
    };
  }
  return {
    locked: false,
    remainingAttempts: Math.max(0, maxFailures - st.failures),
    retryAfterSec: 0,
  };
}

export function clearAdminLoginFailures(ip: string): void {
  loginLocks.delete(ip);
}
