"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const w = require("../netlify/functions/lib/webpush");
const { createDataHandler, createPushHandler } = require("../netlify/functions/lib/handlers");
const { signToken } = require("../netlify/functions/lib/session");

test("encryption matches the RFC 8291 Appendix A / Section 5 vector byte for byte", () => {
  const body = w.encryptPayload("When I grow up, I want to be a watermelon",
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg",
    { asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", salt: "DGv6ra1nlYgDCS1FRnbzlw" });
  assert.equal(w.b64u(body), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("VAPID JWT verifies with the public key; subscription and endpoint validation", () => {
  const k = w.generateVapidKeys();
  const jwt = w.vapidJwt("https://fcm.googleapis.com", "mailto:a@b.co", k.privateKey, k.publicKey, 1000);
  const [h, b, s] = jwt.split(".");
  const pub = w.unb64u(k.publicKey);
  const key = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: w.b64u(pub.subarray(1, 33)), y: w.b64u(pub.subarray(33, 65)) }, format: "jwk" });
  assert.ok(crypto.verify("sha256", Buffer.from(h + "." + b), { key, dsaEncoding: "ieee-p1363" }, w.unb64u(s)));
  assert.equal(JSON.parse(w.unb64u(b)).aud, "https://fcm.googleapis.com");
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x"]) assert.ok(w.isAllowedEndpoint(ok), ok);
  for (const bad of ["http://fcm.googleapis.com/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/x", "https://169.254.169.254/x", "https://fcm.googleapis.com:8443/x", "javascript:alert(1)"]) assert.ok(!w.isAllowedEndpoint(bad), bad);
});

const SECRET = "s".repeat(48);
const VK = w.generateVapidKeys();
const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: SECRET, ALLOWED_ORIGIN: "https://app.example", VAPID_PUBLIC_KEY: VK.publicKey, VAPID_PRIVATE_KEY: VK.privateKey, VAPID_SUBJECT: "mailto:ops@example.com" };
function fakeStorage(seed) {
  const db = new Map(Object.entries(seed).map(([k, v]) => [k, { list: JSON.parse(JSON.stringify(v)), ts: 1 }]));
  return { db, async get(k) { const r = db.get(k); return r ? { list: JSON.parse(JSON.stringify(r.list)), updatedAt: "ts" + r.ts } : { list: [], updatedAt: null }; },
    async put(k, l, prev) { const r = db.get(k); if (prev && (!r || "ts" + r.ts !== prev)) return false; db.set(k, { list: JSON.parse(JSON.stringify(l)), ts: (r ? r.ts : 0) + 1 }); return true; } };
}
const U = (id, role, site) => ({ user_id: id, username: id, full_name: id, role_name: role, site_id: site, password: "x" + id });
const seed = () => ({ users: [U("eng", "مهندس صيانة", "s1"), U("tec", "فني", "s1")], equipment: [{ equipment_id: "e1", site_id: "s1" }], workorders: [{ wo_id: "w1", equipment_id: "e1", status: "مفتوح" }],
  stockitems: [{ item_id: "i1", site_id: "s1", warehouse: "الميكانيكا", name: "فلتر", min_qty: 0, active: true }], stockledger: [], stockissues: [], notifications: [] });
const tok = (id) => signToken({ sub: id, now: Date.now() }, SECRET);
const ev = (m, who, body, key) => ({ httpMethod: m, headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: key ? { key } : {}, body: body === undefined ? undefined : JSON.stringify(body) });

// a real browser-side subscription (receiver keys) so we can decrypt what the server sends
function makeSub(host = "https://fcm.googleapis.com/fcm/send/") {
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys(); const auth = crypto.randomBytes(16);
  return { ecdh, auth, sub: { endpoint: host + crypto.randomBytes(6).toString("hex"), keys: { p256dh: w.b64u(ecdh.getPublicKey()), auth: w.b64u(auth) } } };
}
function decrypt(body, ecdh, auth) { // receiver side per RFC 8291 section 3.4
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const uaPub = ecdh.getPublicKey(), secret = ecdh.computeSecret(asPub);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", secret, auth, Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub]), 32));
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return pt.subarray(0, pt.lastIndexOf(2)).toString("utf8");
}

test("subscribe, then a parts request pushes an encrypted notification to the engineer's device only", async () => {
  const s = fakeStorage(seed());
  const sent = [];
  const pushRequest = async (url, headers, body) => { sent.push({ url, headers, body }); return { statusCode: 201 }; };
  const push = createPushHandler({ env: ENV, storage: s }), data = createDataHandler({ env: ENV, storage: s, pushRequest });
  const g = JSON.parse((await push(ev("GET", "eng"))).body); assert.equal(g.enabled, true); assert.equal(g.publicKey, VK.publicKey);
  const dev = makeSub(), other = makeSub();
  assert.equal((await push(ev("POST", "eng", { subscription: dev.sub }))).statusCode, 200);
  assert.equal((await push(ev("POST", "tec", { subscription: other.sub }))).statusCode, 200);
  assert.equal((await push(ev("POST", "eng", { subscription: { endpoint: "https://evil.example/x", keys: dev.sub.keys } }))).statusCode, 400);
  const r = await data(ev("POST", "tec", { key: "stockissues", value: [{ issue_id: "R1", wo_id: "w1", site_id: "s1", status: "requested", lines: [{ item_id: "i1", qty: 1 }] }] }, "stockissues"));
  assert.equal(r.statusCode, 200);
  assert.equal(sent.length, 1, "only the engineer is subscribed among the recipients");
  assert.equal(sent[0].url, dev.sub.endpoint);
  assert.match(sent[0].headers.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
  const msg = JSON.parse(decrypt(sent[0].body, dev.ecdh, dev.auth));
  assert.equal(msg.title, "طلب صرف قطع بانتظار الاعتماد");
});

test("expired subscription (410) is removed; push failure never fails the stock write", async () => {
  const s = fakeStorage(seed());
  const push = createPushHandler({ env: ENV, storage: s });
  const dev = makeSub();
  await push(ev("POST", "eng", { subscription: dev.sub }));
  let mode = 410;
  const data = createDataHandler({ env: ENV, storage: s, pushRequest: async () => { if (mode === "throw") throw new Error("net"); return { statusCode: mode }; } });
  const issue = (id) => ({ issue_id: id, wo_id: "w1", site_id: "s1", status: "requested", lines: [{ item_id: "i1", qty: 1 }] });
  assert.equal((await data(ev("POST", "tec", { key: "stockissues", value: [issue("R1")] }, "stockissues"))).statusCode, 200);
  assert.equal(s.db.get("pushsubs").list.length, 0, "410 removes the dead subscription");
  await push(ev("POST", "eng", { subscription: dev.sub })); mode = "throw";
  const cur = JSON.parse((await data(ev("GET", "tec", undefined, "stockissues"))).body).value;
  assert.equal((await data(ev("POST", "tec", { key: "stockissues", value: [...cur, issue("R2")] }, "stockissues"))).statusCode, 200);
  assert.equal(s.db.get("stockissues").list.length, 2);
});

test("push disabled without VAPID env; pushsubs not reachable via the data API; unsubscribe works", async () => {
  const s = fakeStorage(seed());
  const noKeys = { ...ENV }; delete noKeys.VAPID_PRIVATE_KEY;
  assert.equal(JSON.parse((await createPushHandler({ env: noKeys, storage: s })(ev("GET", "eng"))).body).enabled, false);
  assert.equal((await createDataHandler({ env: ENV, storage: s })(ev("GET", "eng", undefined, "pushsubs"))).statusCode, 400);
  const push = createPushHandler({ env: ENV, storage: s }), dev = makeSub();
  await push(ev("POST", "eng", { subscription: dev.sub }));
  assert.equal((await push(ev("POST", "tec", { unsubscribe: dev.sub.endpoint }))).statusCode, 200);
  assert.equal(s.db.get("pushsubs").list.length, 1, "another user cannot remove my device");
  await push(ev("POST", "eng", { unsubscribe: dev.sub.endpoint }));
  assert.equal(s.db.get("pushsubs").list.length, 0);
  assert.equal((await push({ httpMethod: "GET", headers: {} })).statusCode, 401);
});
