import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createSessionToken,
  isAuthEnabled,
  isHttpsRequest,
  isRequestAuthenticated,
  parseCookieValue,
  sanitizeNextPath,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  verifyPassword,
  verifySessionToken,
} from "./auth.ts";

describe("auth configuration & password verification", () => {
  it("disables auth when APP_PASSWORD is unset or whitespace", () => {
    assert.equal(isAuthEnabled({}), false);
    assert.equal(isAuthEnabled({ APP_PASSWORD: "" }), false);
    assert.equal(isAuthEnabled({ APP_PASSWORD: "   " }), false);
    assert.equal(verifyPassword("anything", {}), true);
  });

  it("verifies trimmed APP_PASSWORD in constant time", () => {
    const env = { APP_PASSWORD: "  correct-horse-battery  " };
    assert.equal(isAuthEnabled(env), true);
    assert.equal(verifyPassword("correct-horse-battery", env), true);
    assert.equal(verifyPassword("wrong", env), false);
    assert.equal(verifyPassword("", env), false);
  });
});

describe("session tokens", () => {
  it("creates and verifies valid tokens and rejects tampered or expired ones", () => {
    const env = { APP_PASSWORD: "secret-password" };
    const nowMs = 1_800_000_000_000;
    const token = createSessionToken(env, nowMs);

    assert.equal(verifySessionToken(token, env, nowMs + 1000), true);

    // Tampered signature
    const [payload, sig] = token.split(".");
    const tampered = `${payload}.${sig.slice(0, -1)}${sig.endsWith("a") ? "b" : "a"}`;
    assert.equal(verifySessionToken(tampered, env, nowMs + 1000), false);

    // Tampered expiration
    assert.equal(verifySessionToken(`${Number(payload) + 60}.${sig}`, env, nowMs + 1000), false);

    // Expired token
    const pastExpiryMs = nowMs + (SESSION_MAX_AGE_SECONDS + 10) * 1000;
    assert.equal(verifySessionToken(token, env, pastExpiryMs), false);
  });

  it("invalidates existing sessions when APP_PASSWORD changes (without AUTH_SECRET)", () => {
    const nowMs = 1_800_000_000_000;
    const token = createSessionToken({ APP_PASSWORD: "old-password" }, nowMs);
    assert.equal(
      verifySessionToken(token, { APP_PASSWORD: "new-password" }, nowMs + 1000),
      false
    );
  });

  it("uses AUTH_SECRET when provided", () => {
    const nowMs = 1_800_000_000_000;
    const token = createSessionToken(
      { APP_PASSWORD: "pw1", AUTH_SECRET: "shared-hmac-secret" },
      nowMs
    );
    assert.equal(
      verifySessionToken(token, { APP_PASSWORD: "pw2", AUTH_SECRET: "shared-hmac-secret" }, nowMs + 1000),
      true
    );
  });
});

describe("request & cookie helpers", () => {
  it("parses cookie headers and authenticates requests", () => {
    const env = { APP_PASSWORD: "my-password" };
    const token = createSessionToken(env);
    const req = new Request("http://localhost:3000/api/budgets", {
      headers: {
        cookie: `other=123; ${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; another=abc`,
      },
    });
    assert.equal(parseCookieValue(req.headers.get("cookie"), SESSION_COOKIE_NAME), token);
    assert.equal(isRequestAuthenticated(req, env), true);

    const unauthReq = new Request("http://localhost:3000/api/budgets");
    assert.equal(isRequestAuthenticated(unauthReq, env), false);
    assert.equal(isRequestAuthenticated(unauthReq, {}), true);
  });

  it("detects HTTPS via x-forwarded-proto or request URL", () => {
    assert.equal(isHttpsRequest(new Request("http://nas.local:8788/login")), false);
    assert.equal(isHttpsRequest(new Request("https://grocery.example.com/login")), true);
    assert.equal(
      isHttpsRequest(
        new Request("http://127.0.0.1:3000/login", {
          headers: { "x-forwarded-proto": "https" },
        })
      ),
      true
    );
  });

  it("sanitizes next redirect paths against open redirects", () => {
    assert.equal(sanitizeNextPath("/budgets"), "/budgets");
    assert.equal(sanitizeNextPath("/receipts/123?tab=items"), "/receipts/123?tab=items");
    assert.equal(sanitizeNextPath("https://evil.example"), "/");
    assert.equal(sanitizeNextPath("//evil.example"), "/");
    assert.equal(sanitizeNextPath("/\\evil.example"), "/");
    assert.equal(sanitizeNextPath("/login"), "/");
    assert.equal(sanitizeNextPath(null), "/");
  });
});
