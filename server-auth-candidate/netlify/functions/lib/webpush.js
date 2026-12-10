"use strict";
// Minimal Web Push (RFC 8030 + VAPID RFC 8292 + aes128gcm RFC 8188/8291) using only node:crypto - no dependencies.
const crypto = require("crypto");
const https = require("https");

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const unb64u = (s) => Buffer.from(String(s), "base64url");

// SSRF guard: only real push services over https
const PUSH_HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
function isAllowedEndpoint(endpoint) {
  try { const u = new URL(endpoint); return u.protocol === "https:" && !u.port && !u.username && PUSH_HOSTS.some((r) => r.test(u.hostname)); } catch (_) { return false; }
}
function validSubscription(s) {
  return s && typeof s === "object" && typeof s.endpoint === "string" && s.endpoint.length < 600 && isAllowedEndpoint(s.endpoint) && s.keys &&
    typeof s.keys.p256dh === "string" && unb64u(s.keys.p256dh).length === 65 && typeof s.keys.auth === "string" && unb64u(s.keys.auth).length === 16;
}

function privateKeyObject(privB64u, pubB64u) {
  const pub = unb64u(pubB64u);
  return crypto.createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: privB64u }, format: "jwk" });
}

function vapidJwt(audience, subject, privB64u, pubB64u, nowSec = Math.floor(Date.now() / 1000)) {
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64u(JSON.stringify({ aud: audience, exp: nowSec + 12 * 3600, sub: subject }));
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: privateKeyObject(privB64u, pubB64u), dsaEncoding: "ieee-p1363" });
  return head + "." + body + "." + b64u(sig);
}

function hkdf(salt, ikm, info, len) { return Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, len)); }

// RFC 8291 message encryption. `fixed` (as private key / salt) is for deterministic test vectors only.
function encryptPayload(plaintext, uaPublicB64u, authB64u, fixed = {}) {
  const uaPublic = unb64u(uaPublicB64u), auth = unb64u(authB64u);
  const ecdh = crypto.createECDH("prime256v1");
  if (fixed.asPrivate) ecdh.setPrivateKey(unb64u(fixed.asPrivate)); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);
  const salt = fixed.salt ? unb64u(fixed.salt) : crypto.randomBytes(16);
  const ikm = hkdf(auth, secret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const data = Buffer.concat([Buffer.from(plaintext), Buffer.from([2])]);
  if (data.length > 4096 - 17) throw new Error("payload too large");
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ct = Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, ct]);
}

function defaultRequest(url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: "POST", headers: { ...headers, "Content-Length": body.length } }, (res) => {
      res.resume(); res.on("end", () => resolve({ statusCode: res.statusCode }));
    });
    req.setTimeout(5000, () => req.destroy(new Error("push timeout")));
    req.on("error", reject); req.end(body);
  });
}

// returns { ok, gone } ; gone => subscription is permanently invalid (404/410) and should be deleted
async function sendPush(sub, payloadObj, vapid, request = defaultRequest) {
  if (!validSubscription(sub)) return { ok: false, gone: true };
  const u = new URL(sub.endpoint);
  const jwt = vapidJwt(u.protocol + "//" + u.host, vapid.subject, vapid.privateKey, vapid.publicKey);
  const body = encryptPayload(JSON.stringify(payloadObj), sub.keys.p256dh, sub.keys.auth);
  const res = await request(sub.endpoint, { Authorization: "vapid t=" + jwt + ", k=" + vapid.publicKey, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" }, body);
  return { ok: res.statusCode >= 200 && res.statusCode < 300, gone: res.statusCode === 404 || res.statusCode === 410, status: res.statusCode };
}

function vapidFromEnv(env) {
  const publicKey = env.VAPID_PUBLIC_KEY, privateKey = env.VAPID_PRIVATE_KEY, subject = env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject || unb64u(publicKey).length !== 65 || unb64u(privateKey).length !== 32 || !/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

function generateVapidKeys() {
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}

module.exports = { isAllowedEndpoint, validSubscription, vapidJwt, encryptPayload, sendPush, vapidFromEnv, generateVapidKeys, b64u, unb64u, privateKeyObject };
