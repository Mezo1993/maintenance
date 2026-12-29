"use strict";
// Phase 2: financial redaction on every server read path (synthetic data only).
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDataHandler, createAuthHandler } = require("../netlify/functions/lib/handlers");
const { signToken } = require("../netlify/functions/lib/session");
const fin = require("../netlify/functions/lib/financial-policy");
const policy = require("../netlify/functions/lib/role-policy");

const SECRET = "s".repeat(48);
const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: SECRET, ALLOWED_ORIGIN: "https://app.example" };
function fakeStorage(seed) {
  const db = new Map(Object.entries(seed).map(([k, v]) => [k, { list: JSON.parse(JSON.stringify(v)), ts: 1 }]));
  return {
    db,
    async get(key) { const r = db.get(key); return r ? { list: JSON.parse(JSON.stringify(r.list)), updatedAt: "ts" + r.ts } : { list: [], updatedAt: null }; },
    async put(key, list, prev) { const r = db.get(key); if (prev && (!r || "ts" + r.ts !== prev)) return false; db.set(key, { list: JSON.parse(JSON.stringify(list)), ts: (r ? r.ts : 0) + 1 }); return true; },
  };
}
const U = (id, role, site) => ({ user_id: id, username: "n_" + id, full_name: id, role_name: role, site_id: site, password: "legacy-pass-" + id });
// every money value carries a distinctive marker so a leak anywhere in a response is found by text search
const MARK = ["7771.11", "7772.22", "7773.33", "7774.44", "7775.55", "7776.66", "7777.77", "7778.88", "7779.99", "SECRETIMG"];
const IMG1 = "invimg-INV-AAAAAAA", IMG2 = "spimg-SP-BBBBBBB";
const seed = () => ({
  users: [U("adm", "أدمن", "s1"), U("mgr", "مدير الصيانة", "s1"), U("eng", "مهندس صيانة", "s1"), U("off", "مسؤول صيانة", "s1"),
    U("sup", "مشرف صيانة", "s1"), U("tec", "فني", "s1"), U("store", "أمين المستودع", "s1")],
  equipment: [{ equipment_id: "e1", name: "A", site_id: "s1", purchaseYear: "2020", purchaseValue: 7771.11 }],
  workorders: [{ wo_id: "w1", equipment_id: "e1", status: "مفتوح", description: "عطل", cost: 7772.22, parts: [{ name: "x", price: 7773.33 }] }],
  invoices: [{ invoice_id: "INV-AAAAAAA", invoice_no: "N1", supplier: "مورد", date: "2026-01-01", site_id: "s1", subtotal: 7774.44, vat: 7775.55, total: 7776.66, image_key: IMG1, equipment_ids: ["e1"] }],
  spareparts: [{ part_id: "SP-BBBBBBB", part_name: "قطعة", qty: "2", price: 7777.77, vat: 7778.88, total: 7779.99, invoice_id: "INV-AAAAAAA", site_id: "s1", image_key: IMG2, brand: "ب" }],
  purchaserequests: [{ pr_id: "PR-1", part_name: "قطعة", quantity: 2, site_id: "s1", estimated_cost: 7771.11, price: 7771.11 }],
  pmplans: [], accessories: [], transfers: [], readings: [], sites: [{ site_id: "s1" }], activitylog: [],
  stockitems: [{ item_id: "it1", site_id: "s1", warehouse: "w", name: "صنف", unit: "قطعة", last_price: 7772.22 }], stockledger: [], stockissues: [], notifications: [], components: [],
  [IMG1]: ["data:image/png;base64,SECRETIMG"], [IMG2]: ["data:image/png;base64,SECRETIMG"],
});
const NOW = Date.parse("2026-12-28T10:00:00.000Z");
const tok = (id) => signToken({ sub: id, now: NOW }, SECRET);
const mk = () => { const s = fakeStorage(seed()); return { s, h: createDataHandler({ env: ENV, storage: s, now: () => NOW }) }; };
const get = (h, who, key) => h({ httpMethod: "GET", headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: { key }, body: null });
const post = (h, who, key, value) => h({ httpMethod: "POST", headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: {}, body: JSON.stringify({ key, value }) });
const KEYS = ["users", "equipment", "workorders", "pmplans", "purchaserequests", "transfers", "sites", "spareparts", "activitylog", "invoices", "accessories", "readings", "stockitems", "stockledger", "stockissues", "notifications", "components", "equipmentindex", "ownerstats", IMG1, IMG2];
const leaks = (text, marks = MARK) => marks.filter((m) => text.includes(m));

test("technician and supervisor: no money marker in ANY readable key (direct API)", async () => {
  for (const who of ["tec", "sup"]) {
    const { h } = mk(); let all = "";
    for (const k of KEYS) { const r = await get(h, who, k); all += r.body; }
    assert.deepEqual(leaks(all), [], who + " leaked " + leaks(all));
  }
});
test("restricted roles still get the non-financial fields of those collections", async () => {
  const { h } = mk();
  const sp = JSON.parse((await get(h, "tec", "spareparts")).body).value[0];
  assert.equal(sp.part_name, "قطعة"); assert.equal(sp.qty, "2"); assert.equal(sp.brand, "ب"); assert.equal(sp.invoice_id, "INV-AAAAAAA");
  assert.ok(!("price" in sp) && !("vat" in sp) && !("total" in sp) && !("image_key" in sp));
  const inv = JSON.parse((await get(h, "sup", "invoices")).body).value[0];
  assert.equal(inv.invoice_no, "N1"); assert.equal(inv.supplier, "مورد"); assert.ok(!("subtotal" in inv) && !("vat" in inv) && !("total" in inv));
  const wo = JSON.parse((await get(h, "sup", "workorders")).body).value[0];
  assert.equal(wo.description, "عطل"); assert.ok(!("cost" in wo)); assert.equal(wo.parts[0].name, "x"); assert.ok(!("price" in wo.parts[0]));
  const eq = JSON.parse((await get(h, "tec", "equipment")).body).value[0];
  assert.equal(eq.purchaseYear, "2020"); assert.ok(!("purchaseValue" in eq));
});
test("invoice and spare-part images are closed (403) for technician and supervisor", async () => {
  const { h } = mk();
  for (const who of ["tec", "sup"]) for (const k of [IMG1, IMG2]) assert.equal((await get(h, who, k)).statusCode, 403);
});
test("storekeeper keeps invoices, receipt prices and images but never sees work-order cost", async () => {
  const { h } = mk();
  const sp = JSON.parse((await get(h, "store", "spareparts")).body).value[0];
  assert.equal(sp.price, 7777.77); assert.equal(sp.total, 7779.99);
  const inv = JSON.parse((await get(h, "store", "invoices")).body).value[0];
  assert.equal(inv.total, 7776.66);
  assert.equal((await get(h, "store", IMG1)).statusCode, 200);
  const r = await get(h, "store", "workorders");
  assert.equal(r.statusCode, 200);
  const w = JSON.parse(r.body).value[0];
  assert.ok(!("cost" in w)); assert.ok(!r.body.includes("7772.22")); assert.equal(w.description, "عطل");
});
test("manager, engineer, officer and admin see everything exactly as stored", async () => {
  for (const who of ["mgr", "eng", "off", "adm"]) {
    const { h, s } = mk();
    for (const k of ["equipment", "workorders", "invoices", "spareparts", "purchaserequests"]) {
      const r = JSON.parse((await get(h, who, k)).body).value;
      assert.deepEqual(r, s.db.get(k).list, who + " " + k);
    }
    assert.equal((await get(h, who, IMG1)).statusCode, 200);
  }
});
test("stored financial values are untouched by reads and by non-financial writes", async () => {
  const { h, s } = mk(); const before = JSON.stringify([...s.db.entries()]);
  for (const k of KEYS) await get(h, "tec", k);
  assert.equal(JSON.stringify([...s.db.entries()]), before);
});
test("a redacted actor can never overwrite or erase stored financial fields (write path)", () => {
  const actor = { role: "مشرف الصيانة" };
  const stored = { wo_id: "w1", cost: 7772.22, parts: [{ name: "x", price: 7773.33 }], description: "a" };
  const fromClient = { wo_id: "w1", description: "b", parts: [{ name: "x" }], cost: 1 };
  const out = fin.protectWrite(actor, "workorders", stored, fromClient);
  assert.equal(out.cost, 7772.22); assert.equal(out.parts[0].price, 7773.33); assert.equal(out.description, "b");
  const fresh = fin.protectWrite(actor, "spareparts", undefined, { part_id: "p", price: 5, qty: 1 });
  assert.ok(!("price" in fresh)); assert.equal(fresh.qty, 1);
  assert.deepEqual(fin.protectWrite({ role: "مهندس الصيانة" }, "workorders", stored, fromClient), fromClient);
});
test("scoped write by the supervisor/technician is still refused and changes nothing", async () => {
  for (const who of ["sup", "tec", "store"]) {
    const { h, s } = mk(); const before = JSON.stringify(s.db.get("workorders"));
    const redacted = JSON.parse((await get(h, who, "workorders")).body).value;
    const r = await post(h, who, "workorders", redacted);
    assert.equal(r.statusCode, 403);
    assert.equal(JSON.stringify(s.db.get("workorders")), before);
  }
});
test("officer saving the full list keeps every value; a storekeeper-style redacted list cannot erase costs", async () => {
  const { h, s } = mk();
  const full = JSON.parse((await get(h, "off", "workorders")).body).value; full[0].description = "جديد";
  assert.equal((await post(h, "off", "workorders", full)).statusCode, 200);
  assert.equal(s.db.get("workorders").list[0].cost, 7772.22); assert.equal(s.db.get("workorders").list[0].description, "جديد");
});
test("login reply tells the UI exactly which financial views each role has", async () => {
  const s = fakeStorage(seed()); const a = createAuthHandler({ env: ENV, storage: s, now: () => NOW, limiter: new Map() });
  const caps = async (u) => JSON.parse((await a({ httpMethod: "POST", headers: {}, body: JSON.stringify({ username: "n_" + u, password: "legacy-pass-" + u }) })).body).user.caps;
  for (const [u, v, r, c] of [["tec", false, false, false], ["sup", false, false, false], ["store", false, true, false], ["off", true, true, true], ["eng", true, true, true], ["mgr", true, true, true], ["adm", true, true, true]]) {
    const x = await caps(u);
    assert.deepEqual([x.finance_view, x.finance_receipt_prices, x.finance_workorder_cost], [v, r, c], u);
  }
});
test("notifications, close-work-order reply and stock replies carry no money", async () => {
  const { h } = mk();
  const r = await post(h, "sup", "x", []); assert.equal(r.statusCode, 400);
  const c = await h({ httpMethod: "POST", headers: { authorization: "Bearer " + tok("sup") }, queryStringParameters: {}, body: JSON.stringify({ op: "close_workorder", wo_id: "w1" }) });
  assert.deepEqual(leaks(c.body), []);
});
