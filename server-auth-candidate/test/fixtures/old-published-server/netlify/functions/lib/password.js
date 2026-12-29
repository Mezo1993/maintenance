"use strict";
// scrypt password hashing (Node built-in). Format: scrypt$N$r$p$saltB64$hashB64
const crypto = require("crypto");

const PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };

function scryptAsync(password, salt, params) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, params.keylen, { N: params.N, r: params.r, p: params.p, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 8) throw new Error("password_too_short");
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(password, salt, PARAMS);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64"), key.toString("base64")].join("$");
}

async function verifyPassword(password, stored) {
  if (typeof password !== "string" || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const params = { N: Number(N), r: Number(r), p: Number(p) };
  if (![params.N, params.r, params.p].every(Number.isInteger) || params.N > 1 << 20) return false;
  const expected = Buffer.from(hashB64, "base64");
  if (expected.length === 0) return false;
  let actual;
  try { actual = await scryptAsync(password, Buffer.from(saltB64, "base64"), { ...params, keylen: expected.length }); }
  catch (_) { return false; }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

// Legacy plaintext comparison kept only for the gradual migration window.
function verifyLegacyPlain(password, plain) {
  if (typeof password !== "string" || typeof plain !== "string" || plain.length === 0) return false;
  const a = crypto.createHash("sha256").update(password).digest();
  const b = crypto.createHash("sha256").update(plain).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = { hashPassword, verifyPassword, verifyLegacyPlain };
