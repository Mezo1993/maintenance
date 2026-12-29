"use strict";
// Phase 1: capability table, supervisor / maintenance-officer work-order closing, server-owned closing identity.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDataHandler, createAuthHandler } = require("../netlify/functions/lib/handlers");
const { signToken } = require("../netlify/functions/lib/session");
const policy = require("../netlify/functions/lib/role-policy");

const SECRET = "s".repeat(48);
const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: SECRET, ALLOWED_ORIGIN: "https://app.example" };

function fakeStorage(seed) {
  const db = new Map(Object.entries(seed).map(([k, v]) => [k, { list: JSON.parse(JSON.stringify(v)), ts: 1 }]));
  let failCas = 0;
  return {
    db, failNext(n) { failCas = n; },
    async get(key) { const r = db.get(key); return r ? { list: JSON.parse(JSON.stringify(r.list)), updatedAt: "ts" + r.ts } : { list: [], updatedAt: null }; },
    async put(key, list, prev) {
      if (failCas > 0) { failCas--; return false; }
      const r = db.get(key);
      if (prev && (!r || "ts" + r.ts !== prev)) return false;
      db.set(key, { list: JSON.parse(JSON.stringify(list)), ts: (r ? r.ts : 0) + 1 }); return true;
    },
  };
}
const U = (id, role, site, extra = {}) => ({ user_id: id, username: "n_" + id, full_name: "الاسم " + id, role_name: role, site_id: site, password: "legacy-pass-" + id, ...extra });
const seed = () => ({
  users: [U("adm", "أدمن", "s1"), U("mgr", "مدير الصيانة", "s1"), U("eng", "مهندس صيانة", "s1"), U("off", "مسؤول صيانة", "s1"),
    U("sup", "مشرف صيانة", "s1"), U("sup2", "مشرف الصيانة", "s2"), U("tec", "فني", "s1"), U("store", "أمين المستودع", "s1")],
  equipment: [{ equipment_id: "e1", name: "A", site_id: "s1" }, { equipment_id: "e2", name: "B", site_id: "s2" }],
  workorders: [
    { wo_id: "w1", equipment_id: "e1", status: "مفتوح", description: "عطل", cost: 10 },
    { wo_id: "w2", equipment_id: "e2", status: "مفتوح" },
    { wo_id: "w3", equipment_id: "e1", status: "مكتمل", closed_at: "2026-01-01T00:00:00.000Z" },
    { wo_id: "w4", equipment_id: "e1", status: "قيد التنفيذ" },
  ],
  stockissues: [
    { issue_id: "i1", wo_id: "w4", site_id: "s1", status: "requested", lines: [] },
    { issue_id: "i2", wo_id: "w4", site_id: "s1", status: "approved", lines: [] },
    { issue_id: "i3", wo_id: "w1", site_id: "s1", status: "issued", lines: [] },
    { issue_id: "i4", wo_id: "w1", site_id: "s1", status: "closed", lines: [] },
    { issue_id: "i5", wo_id: "w1", site_id: "s1", status: "rejected", lines: [] },
    { issue_id: "i6", wo_id: "w1", site_id: "s1", status: "cancelled", lines: [] },
  ],
  stockitems: [], stockledger: [], accessories: [], transfers: [], sites: [{ site_id: "s1" }, { site_id: "s2" }],
  activitylog: [{ id: "log-old", at: "2026-01-01", by: "n_mgr", by_name: "x", section: "equipment", action: "إضافة", record: "e1" }],
  invoices: [], spareparts: [], pmplans: [], purchaserequests: [], readings: [],
});
const NOW = Date.parse("2026-12-27T10:00:00.000Z");
const tok = (id) => signToken({ sub: id, now: NOW }, SECRET);
const mk = (s = fakeStorage(seed())) => ({ s, h: createDataHandler({ env: ENV, storage: s, now: () => NOW }) });
const post = (h, who, body) => h({ httpMethod: "POST", headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: {}, body: JSON.stringify(body) });
const close = (h, who, wo, extra = {}) => post(h, who, { op: "close_workorder", wo_id: wo, ...extra });
const j = (r) => JSON.parse(r.body);
const wo = (s, id) => s.db.get("workorders").list.find((w) => w.wo_id === id);
const log = (s) => s.db.get("activitylog").list;
// a non-manager client only ever holds (and sends) the records of its own site
const mine = (s, key = "workorders") => s.db.get(key).list.filter((r) => (r.site_id || (r.equipment_id === "e2" || r.equipment_id === "e2x" ? "s2" : "s1")) === "s1");

test("capability table covers the seven approved roles and grants closing to exactly five of them", () => {
  const closers = Object.values(policy.ROLE).filter((r) => policy.can(r, "workorder.close")).sort();
  assert.deepEqual(closers, ["مدير الصيانة", "مدير النظام", "مسؤول الصيانة", "مشرف الصيانة", "مهندس الصيانة"].sort());
  assert.equal(policy.can("الفني", "workorder.close"), false);
  assert.equal(policy.can("أمين المستودع", "workorder.close"), false);
  assert.equal(policy.can("دور غير معروف", "workorder.close"), false);
  assert.equal(policy.can("مشرف الصيانة", "capability.that.does.not.exist"), false);
  assert.equal(policy.capsFor("مشرف الصيانة").workorder_close, true);
  assert.equal(policy.capsFor("الفني").workorder_close, false);
});

test("login reply carries caps per role (supervisor yes, technician no, storekeeper no, both spellings of the supervisor role)", async () => {
  const s = fakeStorage(seed());
  const auth = createAuthHandler({ env: ENV, storage: s, now: () => NOW });
  const login = async (id) => j(await auth({ httpMethod: "POST", headers: {}, body: JSON.stringify({ username: "n_" + id, password: "legacy-pass-" + id }) }));
  assert.equal((await login("sup")).user.caps.workorder_close, true);
  assert.equal((await login("sup2")).user.caps.workorder_close, true);
  assert.equal((await login("off")).user.caps.workorder_close, true);
  assert.equal((await login("tec")).user.caps.workorder_close, false);
  assert.equal((await login("store")).user.caps.workorder_close, false);
});

test("supervisor closes an order in scope: only the closing fields change and the server writes who/when", async () => {
  const { s, h } = mk();
  const before = wo(s, "w1");
  const r = await close(h, "sup", "w1", { status: "ملغي", cost: 999, closed_by: "forged", closed_at: "1999-01-01", description: "غير" });
  assert.equal(r.statusCode, 200);
  const after = wo(s, "w1");
  assert.equal(after.status, "مكتمل");
  assert.equal(after.closed_by, "sup");
  assert.equal(after.closed_by_name, "الاسم sup");
  assert.equal(after.closed_at, "2026-12-27T10:00:00.000Z");
  assert.equal(after.cost, before.cost);
  assert.equal(after.description, before.description);
  const { status, closed_by, closed_by_name, closed_at, ...rest } = after;
  const { status: s0, ...rest0 } = before;
  assert.deepEqual(rest, rest0);
  const entry = log(s)[0];
  assert.equal(entry.by, "n_sup"); assert.equal(entry.by_name, "الاسم sup"); assert.equal(entry.record, "w1");
  assert.equal(entry.section, "workorders"); assert.equal(entry.action, "إغلاق أمر عمل");
  assert.equal(log(s).length, 2);
});

test("maintenance officer, engineer, manager and admin may close; technician and storekeeper may not", async () => {
  for (const [who, code] of [["off", 200], ["eng", 200], ["mgr", 200], ["adm", 200], ["sup", 200], ["tec", 403], ["store", 403]]) {
    const { s, h } = mk();
    const r = await close(h, who, "w1");
    assert.equal(r.statusCode, code, who);
    assert.equal(wo(s, "w1").status, code === 200 ? "مكتمل" : "مفتوح", who);
    if (code === 200) assert.equal(wo(s, "w1").closed_by, who);
  }
});

test("closing is scoped by site and does not leak existence", async () => {
  const { s, h } = mk();
  const out = await close(h, "sup", "w2"); // supervisor of s1 -> order of s2
  assert.equal(out.statusCode, 404); assert.equal(j(out).error, "work_order_not_found");
  assert.equal((await close(h, "sup", "no-such")).statusCode, 404);
  assert.equal(wo(s, "w2").status, "مفتوح");
  assert.equal((await close(h, "sup2", "w2")).statusCode, 200); // the supervisor of s2 may
  assert.equal((await close(h, "mgr", "w1")).statusCode, 200); // all-site role
});

test("closing an already closed order is rejected and does not rewrite the original closing data", async () => {
  const { s, h } = mk();
  const r = await close(h, "sup", "w3");
  assert.equal(r.statusCode, 409); assert.equal(j(r).error, "already_closed");
  assert.equal(wo(s, "w3").closed_at, "2026-01-01T00:00:00.000Z");
  assert.equal(wo(s, "w3").closed_by, undefined);
});

test("unexecuted stock request: warning first, nothing changes; acknowledged close succeeds and keeps the request untouched", async () => {
  const { s, h } = mk();
  const issuesBefore = JSON.stringify(s.db.get("stockissues").list);
  const warn = await close(h, "sup", "w4");
  assert.equal(warn.statusCode, 409);
  assert.equal(j(warn).error, "open_issue_requests");
  assert.deepEqual(j(warn).open_issues.map((i) => i.issue_id).sort(), ["i1", "i2"]);
  assert.equal(wo(s, "w4").status, "قيد التنفيذ");
  assert.equal(log(s).length, 1);
  const ok = await close(h, "sup", "w4", { acknowledge_open_issues: true, note: "اكتمل دون القطع" });
  assert.equal(ok.statusCode, 200);
  const after = wo(s, "w4");
  assert.equal(after.status, "مكتمل"); assert.equal(after.close_note, "اكتمل دون القطع");
  assert.deepEqual(after.closed_with_open_issues.sort(), ["i1", "i2"]);
  assert.equal(JSON.stringify(s.db.get("stockissues").list), issuesBefore, "the request is not cancelled automatically");
  assert.match(log(s)[0].action, /مع طلب صرف غير منفذ/);
});

test("issued / closed / rejected / cancelled requests do not trigger the warning", async () => {
  const { h } = mk();
  assert.equal((await close(h, "sup", "w1")).statusCode, 200); // w1 has only i3..i6
});

test("a string 'true' is not an acknowledgement", async () => {
  const { h } = mk();
  assert.equal((await close(h, "sup", "w4", { acknowledge_open_issues: "true" })).statusCode, 409);
});

test("invalid input and unauthenticated calls", async () => {
  const { h } = mk();
  assert.equal((await post(h, "sup", { op: "close_workorder" })).statusCode, 400);
  assert.equal((await post(h, "sup", { op: "close_workorder", wo_id: 5 })).statusCode, 400);
  assert.equal((await h({ httpMethod: "POST", headers: {}, body: JSON.stringify({ op: "close_workorder", wo_id: "w1" }) })).statusCode, 401);
});

test("a CAS conflict while closing is retried against the latest list and keeps the concurrent change", async () => {
  const { s, h } = mk();
  s.failNext(1);
  const r = await close(h, "sup", "w1");
  assert.equal(r.statusCode, 200);
  assert.equal(wo(s, "w1").status, "مكتمل");
  const s2 = fakeStorage(seed()); s2.failNext(3);
  const r2 = await createDataHandler({ env: ENV, storage: s2, now: () => NOW })({ httpMethod: "POST", headers: { authorization: "Bearer " + tok("sup") }, queryStringParameters: {}, body: JSON.stringify({ op: "close_workorder", wo_id: "w1" }) });
  assert.equal(r2.statusCode, 409); assert.equal(j(r2).error, "concurrent_change");
  assert.equal(wo(s2, "w1").status, "مفتوح");
});

test("the supervisor gains no other write permission: generic writes stay forbidden, reads keep their scope", async () => {
  const { s, h } = mk();
  const list = mine(s).map((w) => (w.wo_id === "w1" ? { ...w, status: "مكتمل" } : w));
  const r = await post(h, "sup", { key: "workorders", value: list });
  assert.equal(r.statusCode, 403);
  assert.equal(wo(s, "w1").status, "مفتوح");
  assert.equal((await post(h, "sup", { key: "equipment", value: [] })).statusCode, 403);
  const rd = await h({ httpMethod: "GET", headers: { authorization: "Bearer " + tok("sup") }, queryStringParameters: { key: "workorders" } });
  assert.deepEqual(j(rd).value.map((w) => w.wo_id).sort(), ["w1", "w3", "w4"]);
  assert.equal((await h({ httpMethod: "GET", headers: { authorization: "Bearer " + tok("sup") }, queryStringParameters: { key: "users" } })).statusCode, 403);
});

test("generic editor path (maintenance officer): the server stamps closing identity and ignores forged values", async () => {
  const { s, h } = mk();
  const list = mine(s).map((w) => (w.wo_id === "w1" ? { ...w, status: "مكتمل", closed_at: "1999-01-01", closed_by: "forged", closed_by_name: "forged" } : w));
  const r = await post(h, "off", { key: "workorders", value: list });
  assert.equal(r.statusCode, 200);
  const w = wo(s, "w1");
  assert.equal(w.closed_by, "off"); assert.equal(w.closed_by_name, "الاسم off"); assert.equal(w.closed_at, "2026-12-27T10:00:00.000Z");
  assert.equal(log(s)[0].action, "إغلاق أمر عمل"); assert.equal(log(s)[0].record, "w1"); assert.equal(log(s)[0].by, "n_off");
  assert.equal(wo(s, "w4").status, "قيد التنفيذ"); // untouched orders untouched
});

test("generic editor: an already closed order keeps its original closing data; forged changes are discarded", async () => {
  const { s, h } = mk();
  const first = mine(s).map((w) => (w.wo_id === "w1" ? { ...w, status: "مكتمل" } : w));
  await post(h, "off", { key: "workorders", value: first });
  const stored = wo(s, "w1");
  const forged = mine(s).map((w) => (w.wo_id === "w1" ? { ...w, description: "تعديل لاحق", closed_by: "mgr", closed_at: "2000-01-01" } : w));
  assert.equal((await post(h, "off", { key: "workorders", value: forged })).statusCode, 200);
  const after = wo(s, "w1");
  assert.equal(after.description, "تعديل لاحق");
  assert.equal(after.closed_by, stored.closed_by); assert.equal(after.closed_at, stored.closed_at);
  assert.equal(log(s).filter((e) => /إغلاق|إعادة فتح/.test(e.action)).length, 1, "no second close event");
});

test("generic editor: legacy closed orders without closing identity stay as they are; reopening clears closing data and is logged", async () => {
  const { s, h } = mk();
  const same = mine(s);
  assert.equal((await post(h, "off", { key: "workorders", value: same })).statusCode, 200);
  assert.deepEqual(wo(s, "w3"), { wo_id: "w3", equipment_id: "e1", status: "مكتمل", closed_at: "2026-01-01T00:00:00.000Z" });
  assert.equal(log(s).length, 1, "no events for unchanged data");
  const reopened = mine(s).map((w) => (w.wo_id === "w3" ? { ...w, status: "مفتوح" } : w));
  assert.equal((await post(h, "off", { key: "workorders", value: reopened })).statusCode, 200);
  const w3 = wo(s, "w3");
  assert.equal(w3.status, "مفتوح"); assert.equal(w3.closed_at, undefined); assert.equal(w3.closed_by, undefined);
  assert.equal(log(s)[0].action, "إعادة فتح أمر عمل");
});

test("other collections are not affected by the closing logic (equipment write by the officer still works)", async () => {
  const { s, h } = mk();
  const eq = s.db.get("equipment").list.filter((e) => e.site_id === "s1").map((e) => (e.equipment_id === "e1" ? { ...e, name: "A2", closed_by: "x" } : e));
  assert.equal((await post(h, "off", { key: "equipment", value: eq })).statusCode, 200);
  assert.equal(s.db.get("equipment").list[0].name, "A2");
});
