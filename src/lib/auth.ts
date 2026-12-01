import crypto from "crypto";

export const SESSION_COOKIE_NAME = "scan_solo_session";
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

/** Returns the configured APP_PASSWORD, or null when auth is disabled. */
export function getAppPassword(
  env: Record<string, string | undefined> = process.env
): string | null {
  const password = env.APP_PASSWORD?.trim();
  return password ? password : null;
}

export function isAuthEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getAppPassword(env) !== null;
}

/** Constant-time string comparison via SHA-256 digests so lengths never leak. */
export function constantTimeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyPassword(
  candidate: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  const expected = getAppPassword(env);
  if (!expected) return true;
  if (typeof candidate !== "string" || !candidate) return false;
  return constantTimeEquals(candidate, expected);
}

function getSigningSecret(
  env: Record<string, string | undefined> = process.env
): Buffer {
  const customSecret = env.AUTH_SECRET?.trim();
  if (customSecret) {
    return crypto.createHash("sha256").update(`scan-solo-secret:${customSecret}`).digest();
  }
  const password = getAppPassword(env) ?? "";
  return crypto.createHash("sha256").update(`scan-solo-session-secret:${password}`).digest();
}

function signPayload(payload: string, secret: Buffer): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(
  env: Record<string, string | undefined> = process.env,
  nowMs: number = Date.now()
): string {
  const expiresAtSec = Math.floor(nowMs / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = String(expiresAtSec);
  const sig = signPayload(payload, getSigningSecret(env));
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
  nowMs: number = Date.now()
): boolean {
  if (!isAuthEnabled(env)) return true;
  if (!token || typeof token !== "string") return false;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(payload) || !sig) return false;

  const expiresAtSec = Number.parseInt(payload, 10);
  if (!Number.isFinite(expiresAtSec) || expiresAtSec <= Math.floor(nowMs / 1000)) {
    return false;
  }

  const expectedSig = signPayload(payload, getSigningSecret(env));
  return constantTimeEquals(sig, expectedSig);
}

export function parseCookieValue(
  cookieHeader: string | null | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== name) continue;
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  return null;
}

export function isRequestAuthenticated(
  request: Request,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (!isAuthEnabled(env)) return true;
  const token = parseCookieValue(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  return verifySessionToken(token, env);
}

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    const first = forwardedProto.split(",")[0]?.trim().toLowerCase();
    if (first === "https") return true;
    if (first === "http") return false;
  }
  return request.url.startsWith("https:");
}

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/";
  }
  if (trimmed === "/login" || trimmed.startsWith("/login?")) {
    return "/";
  }
  return trimmed;
}
