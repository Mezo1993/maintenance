"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDataHandler, createAuthHandler } = require("../netlify/functions/lib/handlers");
const { signToken } = require("../netlify/functions/lib/session");
const { hashPassword } = require("../netlify/functions/lib/password");

const SECRET = "s".repeat(48);
const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: SECRET, ALLOWED_ORIGIN: "https://app.example" };

function fakeStorage(seed) {
  const db = new Map(Object.entries(seed).map(([k, v]) => [k, { list: JSON.parse(JSON.stringify(v)), ts: 1 }]));
  let failCasOnce = 0;
  return {
    db, setConflicts(n) { failCasOnce = n; },
    async get(key) { const r = db.get(key); return r ? { list: JSON.parse(JSON.stringify(r.list)), updatedAt: "ts" + r.ts } : { list: [], updatedAt: null }; },
    async put(key, list, prev) {
      if (failCasOnce > 0) { failCasOnce--; return false; }
      const r = db.get(key);
      if (prev && (!r || "ts" + r.ts !== prev)) return false;
      db.set(key, { list: JSON.parse(JSON.stringify(list)), ts: (r ? r.ts : 0) + 1 }); return true;
    },
  };
}

const U = (id, role, site, extra = {}) => ({ user_id: id, username: "n_" + id, full_name: "x " + id, role_name: role, site_id: site, password: "legacy-pass-" + id, ...extra });
function seed() {
  return {
    users: [U("u_admin", "أدمن", "s1"), U("u_mgr", "مدير الصيانة", "s1"), U("u_eng", "مهندس صيانة", "s1"), U("u_off", "مسؤول صيانة", "s2"), U("u_tec", "فني", "s1"), U("u_sup", "مشرف الصيانة", "s1"), U("u_off_dis", "مسؤول صيانة", "s1", { active: false })],
    equipment: [{ equipment_id: "e1", name: "A", site_id: "s1" }, { equipment_id: "e2", name: "B", site_id: "s2" }],
    workorders: [{ wo_id: "w1", equipment_id: "e1", status: "مفتوح" }, { wo_id: "w2", equipment_id: "e2", status: "مفتوح" }],
    accessories: [], transfers: [], sites: [{ site_id: "s1", site_name: "ا" }, { site_id: "s2", site_name: "ب" }],
    activitylog: [{ id: "log-old", at: "2026-01-01", by: "n_u_mgr", by_name: "x", section: "equipment", action: "إضافة", record: "e1" }],
    invoices: [], spareparts: [], pmplans: [], purchaserequests: [], readings: [],
  };
}
const tok = (id, t = Date.now()) => signToken({ sub: id, now: t }, SECRET);
const call = (h, method, who, { key, body, token } = {}) => h({
  httpMethod: method, headers: { authorization: "Bearer " + (token || tok(who)) },
  queryStringParameters: key ? { key } : {}, body: body === undefined ? undefined : JSON.stringify(body),
});
const mk = (s = fakeStorage(seed())) => ({ s, h: createDataHandler({ env: ENV, storage: s }) });
const j = (r) => JSON.parse(r.body);

test("unauthenticated, malformed and tampered tokens are rejected", async () => {
  const { h } = mk();
  assert.equal((await h({ httpMethod: "GET", headers: {}, queryStringParameters: { key: "equipment" } })).statusCode, 401);
  assert.equal((await call(h, "GET", null, { key: "equipment", token: "abc.def" })).statusCode, 401);
  const t = tok("u_mgr");
  assert.equal((await call(h, "GET", null, { key: "equipment", token: t.slice(0, -2) + "xx" })).statusCode, 401);
  assert.equal((await call(h, "GET", null, { key: "equipment", token: tok("u_mgr", Date.now() - 9 * 3600e3) })).statusCode, 401);
  assert.equal((await call(h, "GET", null, { key: "equipment", token: tok("ghost") })).statusCode, 403);
});

test("fails closed without configuration; CORS is not wildcard", async () => {
  const h = createDataHandler({ env: {}, storage: fakeStorage(seed()) });
  assert.equal((await h({ httpMethod: "GET", headers: {} })).statusCode, 500);
  const { h: ok } = mk();
  const r = await ok({ httpMethod: "OPTIONS", headers: {} });
  assert.equal(r.headers["Access-Control-Allow-Origin"], "https://app.example");
});

test("disabled account cannot use an otherwise valid token", async () => {
  const { h } = mk();
  assert.equal((await call(h, "GET", "u_off_dis", { key: "equipment" })).statusCode, 403);
});

test("read: site isolation, users stripped of credentials, activity log hidden", async () => {
  const { h } = mk();
  assert.deepEqual(j(await call(h, "GET", "u_eng", { key: "equipment" })).value.map((e) => e.equipment_id), ["e1"]);
  assert.deepEqual(j(await call(h, "GET", "u_off", { key: "workorders" })).value.map((e) => e.wo_id), ["w2"]);
  assert.equal(j(await call(h, "GET", "u_mgr", { key: "equipment" })).value.length, 2);
  const users = j(await call(h, "GET", "u_mgr", { key: "users" })).value;
  assert.ok(users.length > 0 && users.every((u) => !("password" in u) && !("password_hash" in u)));
  assert.ok(!users.some((u) => u.role_name === "أدمن"), "manager must not see admin accounts");
  assert.ok(j(await call(h, "GET", "u_admin", { key: "users" })).value.some((u) => u.role_name === "أدمن"));
  assert.equal((await call(h, "GET", "u_eng", { key: "users" })).statusCode, 403);
  assert.deepEqual(j(await call(h, "GET", "u_eng", { key: "activitylog" })).value, []);
  assert.equal(j(await call(h, "GET", "u_mgr", { key: "activitylog" })).value.length, 1);
  assert.equal((await call(h, "GET", "u_mgr", { key: "not_a_key" })).statusCode, 400);
});

test("write: read-only roles denied; in-scope edit allowed; other-site edit denied", async () => {
  const { s, h } = mk();
  const wo = [{ wo_id: "w1", equipment_id: "e1", status: "قيد التنفيذ" }];
  assert.equal((await call(h, "POST", "u_tec", { body: { key: "workorders", value: wo } })).statusCode, 403);
  assert.equal((await call(h, "POST", "u_sup", { body: { key: "workorders", value: wo } })).statusCode, 403);
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "workorders", value: wo } })).statusCode, 200);
  assert.equal(s.db.get("workorders").list.find((w) => w.wo_id === "w1").status, "قيد التنفيذ");
  assert.equal(s.db.get("workorders").list.some((w) => w.wo_id === "w2"), true, "other-site record preserved");
  const sneaky = [{ wo_id: "w2", equipment_id: "e2", status: "مكتمل" }];
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "workorders", value: sneaky } })).statusCode, 403);
  const forged = [...wo, { wo_id: "w9", equipment_id: "e2", status: "مفتوح" }];
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "workorders", value: forged } })).statusCode, 403);
});

test("delete: only مدير الصيانة (not admin, not engineer)", async () => {
  for (const who of ["u_eng", "u_admin", "u_off"]) {
    const { h } = mk();
    const r = await call(h, "POST", who, { body: { key: "workorders", value: [] } });
    assert.equal(r.statusCode, 403, who);
  }
  const { s, h } = mk();
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "workorders", value: [{ wo_id: "w2", equipment_id: "e2", status: "مفتوح" }] } })).statusCode, 200);
  assert.deepEqual(s.db.get("workorders").list.map((w) => w.wo_id), ["w2"]);
});

test("users: credentials preserved, new passwords hashed, role changes admin-only, no self/last-admin deletion", async () => {
  const { s, h } = mk();
  const view = j(await call(h, "GET", "u_mgr", { key: "users" })).value;
  // edit a profile through the stripped view: stored credentials must survive
  const edited = view.map((u) => (u.user_id === "u_tec" ? { ...u, full_name: "اسم جديد" } : u));
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: edited } })).statusCode, 200);
  let stored = s.db.get("users").list;
  assert.equal(stored.find((u) => u.user_id === "u_tec").password, "legacy-pass-u_tec");
  assert.ok(stored.some((u) => u.role_name === "أدمن"), "hidden admin kept");
  // manager cannot change a role
  const promote = edited.map((u) => (u.user_id === "u_tec" ? { ...u, role_name: "مهندس صيانة" } : u));
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: promote } })).statusCode, 403);
  // manager cannot create an admin or another manager; can create a lower role with a hashed password
  const mkUser = (role, pw) => [...edited, { user_id: "u_new", username: "newbie", full_name: "n", role_name: role, site_id: "s1", password: pw }];
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: mkUser("أدمن", "long-enough-1") } })).statusCode, 403);
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: mkUser("مدير الصيانة", "long-enough-1") } })).statusCode, 403);
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: mkUser("فني", "short") } })).statusCode, 400);
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: mkUser("فني", "long-enough-1") } })).statusCode, 200);
  stored = s.db.get("users").list;
  const created = stored.find((u) => u.user_id === "u_new");
  assert.ok(created.password_hash.startsWith("scrypt$") && !("password" in created));
  // admin can change a role; admin cannot delete (decision) 
  const adminView = j(await call(h, "GET", "u_admin", { key: "users" })).value;
  const roleChange = adminView.map((u) => (u.user_id === "u_tec" ? { ...u, role_name: "مهندس صيانة" } : u));
  assert.equal((await call(h, "POST", "u_admin", { body: { key: "users", value: roleChange } })).statusCode, 200);
  assert.equal((await call(h, "POST", "u_admin", { body: { key: "users", value: roleChange.filter((u) => u.user_id !== "u_tec") } })).statusCode, 403);
  // manager may delete a user but never himself
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: view.filter((u) => u.user_id !== "u_mgr") } })).statusCode, 403);
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "users", value: view.filter((u) => u.user_id !== "u_tec") } })).statusCode, 200);
});

test("activity log is append-only and cannot be wiped or rewritten", async () => {
  const { s, h } = mk();
  const entry = { id: "log-1", at: "2026-12-09", by: "n_u_eng", by_name: "x", section: "workorders", action: "تعديل", record: "w1", evil: "<script>" };
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "activitylog", value: [entry] } })).statusCode, 200);
  const log = s.db.get("activitylog").list;
  assert.deepEqual(log.map((e) => e.id), ["log-1", "log-old"]);
  assert.ok(!("evil" in log[0]));
  assert.equal((await call(h, "POST", "u_tec", { body: { key: "activitylog", value: [] } })).statusCode, 200);
  assert.equal(s.db.get("activitylog").list.length, 2, "empty write must not erase history");
});

test("equipment may leave a site only through a recorded transfer", async () => {
  const { s, h } = mk();
  const moved = [{ equipment_id: "e1", name: "A", site_id: "s2" }];
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "equipment", value: moved } })).statusCode, 403);
  s.db.set("transfers", { list: [{ transfer_id: "t1", equipment_id: "e1", from_site_id: "s1", to_site_id: "s2" }], ts: 1 });
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "equipment", value: moved } })).statusCode, 200);
  assert.equal(s.db.get("equipment").list.find((e) => e.equipment_id === "e1").site_id, "s2");
});

test("images: existing ones stay readable, new uploads are disabled for everyone", async () => {
  const s = fakeStorage({ ...seed(), "invimg-INV-ABC1234": ["data:image/jpeg;base64,AAAA"] });
  const h = createDataHandler({ env: ENV, storage: s });
  const good = { key: "invimg-INV-ABC1234", value: ["data:image/jpeg;base64,BBBB"] };
  for (const who of ["u_admin", "u_mgr", "u_eng", "u_off", "u_tec"]) assert.equal((await call(h, "POST", who, { body: good })).statusCode, 403, who);
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "invimg-INV-ZZZ9999", value: good.value } })).statusCode, 403);
  assert.equal((await call(h, "POST", "u_mgr", { body: { key: "invimg-../x", value: good.value } })).statusCode, 400, "bad key still rejected");
  assert.deepEqual(j(await call(h, "GET", "u_eng", { key: good.key })).value, ["data:image/jpeg;base64,AAAA"], "old image still readable and unchanged");
  assert.ok(!s.db.has("invimg-INV-ZZZ9999"));
});

test("concurrent change: retried against fresh data, then 409 if it persists", async () => {
  const { s, h } = mk();
  const wo = [{ wo_id: "w1", equipment_id: "e1", status: "معلق" }];
  s.setConflicts(2);
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "workorders", value: wo } })).statusCode, 200);
  s.setConflicts(5);
  assert.equal((await call(h, "POST", "u_eng", { body: { key: "workorders", value: wo } })).statusCode, 409);
});

test("login: scrypt and legacy credentials, generic errors, rate limit, role comes from the server record", async () => {
  const st = fakeStorage(seed());
  st.db.get("users").list.find((u) => u.user_id === "u_eng").password_hash = await hashPassword("strong-pass-77");
  st.db.get("users").list.find((u) => u.user_id === "u_eng").password = "old-plain";
  const a = createAuthHandler({ env: ENV, storage: st });
  const login = (u, p, ip = "1.1.1.1") => a({ httpMethod: "POST", headers: { "x-nf-client-connection-ip": ip }, body: JSON.stringify({ username: u, password: p }) });
  let r = await login("n_u_eng", "strong-pass-77"); assert.equal(r.statusCode, 200);
  const body = j(r); assert.ok(body.token && body.user.role_name === "مهندس صيانة" && !("password" in body.user) && !("password_hash" in body.user));
  assert.equal((await login("n_u_eng", "old-plain")).statusCode, 401, "once a hash exists, the legacy plaintext no longer works");
  assert.equal((await login("n_u_mgr", "legacy-pass-u_mgr")).statusCode, 200, "legacy plaintext accepted during migration");
  assert.equal((await login("n_u_off_dis", "legacy-pass-u_off_dis")).statusCode, 401, "disabled");
  assert.equal((await login("nobody", "whatever-1")).statusCode, 401);
  for (let i = 0; i < 5; i++) await login("n_u_tec", "wrong-" + i, "2.2.2.2");
  assert.equal((await login("n_u_tec", "legacy-pass-u_tec", "2.2.2.2")).statusCode, 429);
  assert.equal((await login("n_u_tec", "legacy-pass-u_tec", "3.3.3.3")).statusCode, 200, "other client unaffected");
  // a forged token naming a different subject cannot elevate: role always from server record
  const { h } = mk(st);
  assert.equal((await call(h, "POST", "u_tec", { body: { key: "workorders", value: [] } })).statusCode, 403);
});

test("config: environment must match the Supabase project (no cross-environment targeting)", () => {
  const { resolveConfig } = require("../netlify/functions/lib/config");
  assert.ok(resolveConfig(ENV));
  assert.equal(resolveConfig({ ...ENV, MAINTENANCE_ENV: undefined }), null);
  assert.equal(resolveConfig({ ...ENV, MAINTENANCE_ENV: "production" }), null, "test URL under production mode");
  assert.ok(resolveConfig({ ...ENV, MAINTENANCE_ENV: "production", SUPABASE_URL: "https://ccypshhswmzsyevprzyt.supabase.co" }));
  for (const bad of ["http://fjmjvehivjcodevqhihe.supabase.co", "https://fjmjvehivjcodevqhihe.supabase.co:8443", "https://u:p@fjmjvehivjcodevqhihe.supabase.co", "https://fjmjvehivjcodevqhihe.supabase.co/x", "https://evil.example", "https://fjmjvehivjcodevqhihe.supabase.co.evil.example"]) {
    assert.equal(resolveConfig({ ...ENV, SUPABASE_URL: bad }), null, bad);
  }
  assert.equal(resolveConfig({ ...ENV, SUPABASE_SERVICE_KEY: "short" }), null);
  assert.equal(resolveConfig({ ...ENV, SESSION_SECRET: "short" }), null);
  assert.equal(resolveConfig({ ...ENV, ALLOWED_ORIGIN: "*" }), null);
});
