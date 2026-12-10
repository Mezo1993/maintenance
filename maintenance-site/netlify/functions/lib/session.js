"use strict";
// Signed, expiring session tokens (HMAC-SHA256). The token carries only the user id and times;
// role and site scope are ALWAYS re-resolved from the server-side users record per request.
const crypto = require("crypto");

const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

function assertSecret(secret) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("session_secret_too_short");
}

function signToken({ sub, ttlSeconds = 8 * 3600, now = Date.now() }, secret) {
  assertSecret(secret);
  if (typeof sub !== "string" || !sub) throw new Error("invalid_subject");
  const iat = Math.floor(now / 1000);
  const body = b64u(JSON.stringify({ sub, iat, exp: iat + ttlSeconds }));
  const sig = b64u(crypto.createHmac("sha256", secret).update(body).digest());
  return `${body}.${sig}`;
}

function verifyToken(token, secret, now = Date.now()) {
  assertSecret(secret);
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  let got;
  try { got = fromB64u(parts[1]); } catch (_) { return null; }
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) return null;
  let payload;
  try { payload = JSON.parse(fromB64u(parts[0]).toString("utf8")); } catch (_) { return null; }
  if (!payload || typeof payload.sub !== "string" || !payload.sub ||
      !Number.isInteger(payload.exp) || !Number.isInteger(payload.iat)) return null;
  if (Math.floor(now / 1000) >= payload.exp) return null;
  return { id: payload.sub, iat: payload.iat, exp: payload.exp };
}

module.exports = { signToken, verifyToken };
