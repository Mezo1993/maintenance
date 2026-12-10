"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDataHandler } = require("../netlify/functions/lib/handlers");
const { signToken } = require("../netlify/functions/lib/session");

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
const U = (id, role, site) => ({ user_id: id, username: id, full_name: id, role_name: role, site_id: site, password: "legacy-pass-" + id });
const seed = () => ({
  users: [U("adm", "أدمن", "s1"), U("mgr", "مدير الصيانة", "s1"), U("eng", "مهندس صيانة", "s1"), U("eng2", "مهندس صيانة", "s2"), U("store", "أمين المستودع", "s1"), U("store2", "أمين المستودع", "s2"), U("tec", "فني", "s1"), U("off", "مسؤول صيانة", "s1"), U("sup", "مشرف الصيانة", "s1")],
  equipment: [{ equipment_id: "e1", site_id: "s1" }, { equipment_id: "e2", site_id: "s2" }],
  workorders: [{ wo_id: "w1", equipment_id: "e1", status: "مفتوح" }, { wo_id: "w2", equipment_id: "e2", status: "مفتوح" }, { wo_id: "w3", equipment_id: "e1", status: "مكتمل" }],
  stockitems: [{ item_id: "i1", site_id: "s1", warehouse: "الميكانيكا", name: "فلتر زيت", unit: "حبة", min_qty: 2, active: true }, { item_id: "i2", site_id: "s2", name: "سير", unit: "حبة", min_qty: 0, active: true }],
  stockledger: [{ move_id: "m1", item_id: "i1", site_id: "s1", type: "receipt", qty: 5, by: "store", at: "2026-12-01T00:00:00Z" }],
  stockissues: [], notifications: [], accessories: [], transfers: [], sites: [], activitylog: [], invoices: [], spareparts: [], pmplans: [], purchaserequests: [], readings: [],
});
const tok = (id) => signToken({ sub: id, now: Date.now() }, SECRET);
const mk = () => { const s = fakeStorage(seed()); return { s, h: createDataHandler({ env: ENV, storage: s }) }; };
const call = (h, method, who, key, body) => h({ httpMethod: method, headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: { key }, body: body === undefined ? undefined : JSON.stringify(body) });
const get = async (h, who, key) => JSON.parse((await call(h, "GET", who, key)).body).value;
const put = (h, who, key, value) => call(h, "POST", who, key, { key, value });
const req = (over = {}) => ({ issue_id: "R1", wo_id: "w1", site_id: "s1", status: "requested", lines: [{ item_id: "i1", qty: 2 }], note: "", ...over });
const step = async (h, who, patch, id = "R1") => { const cur = (await get(h, "adm", "stockissues")).find((r) => r.issue_id === id); return put(h, who, "stockissues", [{ ...cur, ...patch }]); };

test("full cycle: request -> approve -> issue -> return, stock balance and notifications", async () => {
  const { s, h } = mk();
  assert.equal((await put(h, "tec", "stockissues", [req()])).statusCode, 200);
  assert.equal((await step(h, "eng", { status: "approved" })).statusCode, 200);
  let cur = (await get(h, "store", "stockissues"))[0];
  cur = { ...cur, status: "issued", lines: [{ ...cur.lines[0], issued_qty: 2 }] };
  assert.equal((await put(h, "store", "stockissues", [cur])).statusCode, 200);
  cur = (await get(h, "store", "stockissues"))[0];
  assert.equal(cur.issued_by, "store"); assert.equal(cur.decided_by, "eng"); assert.equal(cur.requested_by, "tec");
  cur = { ...cur, status: "closed", lines: [{ ...cur.lines[0], returned_qty: 1 }] };
  assert.equal((await put(h, "store", "stockissues", [cur])).statusCode, 200);
  const { balances } = require("../netlify/functions/lib/stock-guard");
  assert.equal(balances(s.db.get("stockledger").list, s.db.get("stockissues").list).get("i1"), 4);
  // notifications: engineer + manager got the request, storekeeper got approval, requester got issue
  const notes = s.db.get("notifications").list;
  const to = (u) => notes.filter((n) => n.to_user_id === u).map((n) => n.title);
  assert.ok(to("eng").includes("طلب صرف قطع بانتظار الاعتماد")); assert.ok(to("mgr").length >= 1);
  assert.ok(to("store").includes("طلب صرف معتمد")); assert.ok(to("tec").includes("تم صرف القطع من المستودع"));
  assert.ok(!to("eng2").length && !to("store2").length, "other sites are not notified");
});

test("who may do what", async () => {
  const { h } = mk();
  assert.equal((await put(h, "tec", "stockissues", [req({ status: "approved" })])).statusCode, 400, "new request must be 'requested'");
  assert.equal((await put(h, "tec", "stockissues", [req({ wo_id: "w3" })])).statusCode, 400, "closed work order");
  assert.equal((await put(h, "tec", "stockissues", [req({ wo_id: "w2", site_id: "s2" })])).statusCode, 403, "other site");
  assert.equal((await put(h, "tec", "stockissues", [req({ lines: [{ item_id: "i2", qty: 1 }] })])).statusCode, 400, "item from another site");
  assert.equal((await put(h, "tec", "stockissues", [req({ lines: [{ item_id: "i1", qty: -1 }] })])).statusCode, 400);
  assert.equal((await put(h, "off", "stockissues", [req()])).statusCode, 200);
  assert.equal((await step(h, "tec", { status: "approved" })).statusCode, 403, "technician cannot approve");
  assert.equal((await step(h, "store", { status: "approved" })).statusCode, 403, "storekeeper cannot approve");
  assert.equal((await step(h, "sup", { status: "approved" })).statusCode, 403);
  assert.equal((await step(h, "eng2", { status: "approved" })).statusCode, 403, "engineer of another site");
  assert.equal((await step(h, "eng", { status: "issued" })).statusCode, 403, "cannot skip approval");
  assert.equal((await step(h, "eng", { status: "approved" })).statusCode, 200);
  assert.equal((await step(h, "eng", { status: "issued", lines: [{ item_id: "i1", qty: 2, issued_qty: 2, returned_qty: 0 }] })).statusCode, 403, "engineer cannot issue");
  assert.equal((await step(h, "mgr", { status: "cancelled" })).statusCode, 200);
  assert.equal((await put(h, "adm", "stockissues", [])).statusCode, 403, "never deletable");
});

test("cannot issue more than the balance, nor more than requested, nor tamper with lines", async () => {
  const { h } = mk();
  await put(h, "tec", "stockissues", [req({ lines: [{ item_id: "i1", qty: 9 }] })]);
  await step(h, "eng", { status: "approved" });
  const cur = (await get(h, "store", "stockissues"))[0];
  assert.equal((await put(h, "store", "stockissues", [{ ...cur, status: "issued", lines: [{ ...cur.lines[0], issued_qty: 9 }] }])).statusCode, 409, "only 5 in stock");
  assert.equal((await put(h, "store", "stockissues", [{ ...cur, status: "issued", lines: [{ ...cur.lines[0], issued_qty: 10 }] }])).statusCode, 400);
  assert.equal((await put(h, "store", "stockissues", [{ ...cur, status: "issued", lines: [{ ...cur.lines[0], qty: 1, issued_qty: 1 }] }])).statusCode, 400, "qty immutable");
  assert.equal((await put(h, "store", "stockissues", [{ ...cur, status: "issued", wo_id: "w2", lines: [{ ...cur.lines[0], issued_qty: 1 }] }])).statusCode, 400, "wo immutable");
  assert.equal((await put(h, "store", "stockissues", [{ ...cur, status: "issued", lines: [{ ...cur.lines[0], issued_qty: 0 }] }])).statusCode, 400, "must issue something");
  assert.equal((await put(h, "store", "stockissues", [{ ...cur, status: "issued", lines: [{ ...cur.lines[0], issued_qty: 4 }] }])).statusCode, 200);
});

test("ledger is append-only; catalogue and ledger only by storekeeper/managers; other sites denied", async () => {
  const { h } = mk();
  const led = await get(h, "store", "stockledger");
  assert.equal((await put(h, "tec", "stockledger", [...led, { move_id: "m2", item_id: "i1", site_id: "s1", type: "receipt", qty: 1 }])).statusCode, 403);
  assert.equal((await put(h, "store", "stockledger", [...led, { move_id: "m2", item_id: "i1", site_id: "s1", type: "receipt", qty: 3, at: "x" }])).statusCode, 200);
  assert.equal((await put(h, "store", "stockledger", [{ ...led[0], qty: 99 }])).statusCode, 403, "edit");
  assert.equal((await put(h, "store", "stockledger", [])).statusCode, 403, "delete");
  assert.equal((await put(h, "store", "stockledger", [...led, { move_id: "m9", item_id: "i1", site_id: "s2", type: "receipt", qty: 3 }])).statusCode, 403, "foreign site");
  assert.equal((await put(h, "store", "stockledger", [...led, { move_id: "m8", item_id: "i1", site_id: "s1", type: "adjust", qty: -1 }])).statusCode, 400, "adjust needs reason");
  assert.equal((await put(h, "store", "stockitems", [...(await get(h, "store", "stockitems")), { item_id: "i3", site_id: "s1", warehouse: "الميكانيكا", name: "حزام" }])).statusCode, 200);
  assert.deepEqual((await get(h, "eng2", "stockitems")).map((i) => i.item_id), ["i2"], "site isolation on read");
});

test("storekeeper cannot write work orders / equipment; notifications only readable and markable by owner", async () => {
  const { s, h } = mk();
  const wos = await get(h, "store", "workorders");
  assert.ok(wos.length > 0, "storekeeper can read in-site work orders");
  assert.equal((await put(h, "store", "workorders", [{ ...wos[0], status: "مغلق" }])).statusCode, 403);
  assert.equal((await put(h, "store", "equipment", [])).statusCode, 403);
  await put(h, "tec", "stockissues", [req()]);
  assert.deepEqual(await get(h, "tec", "notifications"), []);
  const mine = await get(h, "eng", "notifications"); assert.ok(mine.length);
  assert.equal((await put(h, "tec", "notifications", [{ ...mine[0], read_by: ["tec"] }])).statusCode, 200);
  assert.deepEqual((s.db.get("notifications").list.find((n) => n.note_id === mine[0].note_id)).read_by, [], "others cannot mark it");
  assert.equal((await put(h, "eng", "notifications", [{ ...mine[0], read_by: ["eng"], title: "hacked", to_user_id: "tec" }])).statusCode, 200);
  const after = s.db.get("notifications").list.find((n) => n.note_id === mine[0].note_id);
  assert.deepEqual(after.read_by, ["eng"]); assert.notEqual(after.title, "hacked"); assert.equal(after.to_user_id, "eng");
});

test("low stock notifies the storekeeper once", async () => {
  const { s, h } = mk();
  await put(h, "tec", "stockissues", [req({ lines: [{ item_id: "i1", qty: 4 }] })]);
  await step(h, "eng", { status: "approved" });
  const cur = (await get(h, "store", "stockissues"))[0];
  await put(h, "store", "stockissues", [{ ...cur, status: "issued", lines: [{ ...cur.lines[0], issued_qty: 4 }] }]);
  const low = () => s.db.get("notifications").list.filter((n) => n.to_user_id === "store" && n.title === "مخزون منخفض");
  assert.equal(low().length, 1);
  await step(h, "store", { note: "ملاحظة" });
  assert.equal(low().length, 1, "no duplicate while unread");
});

test("per-workshop warehouses: a workshop storekeeper only touches their own warehouse", async () => {
  const sd = seed();
  sd.users.push({ ...U("storeO", "أمين المستودع", "s1"), workshop: "العمرات" }, { ...U("storeM", "أمين المستودع", "s1"), workshop: "الميكانيكا" });
  sd.stockitems.push({ item_id: "o1", site_id: "s1", warehouse: "العمرات", name: "جوان رأس", unit: "حبة", min_qty: 0, active: true });
  const s = fakeStorage(sd); const h = createDataHandler({ env: ENV, storage: s });
  const items = await get(h, "store", "stockitems");
  assert.equal((await put(h, "store", "stockitems", [...items, { item_id: "x", site_id: "s1", name: "بلا ورشة" }])).statusCode, 400, "warehouse required");
  assert.equal((await put(h, "storeM", "stockitems", [...items, { item_id: "o2", site_id: "s1", warehouse: "العمرات", name: "x" }])).statusCode, 403, "other workshop denied");
  assert.equal((await put(h, "storeO", "stockitems", [...items, { item_id: "o2", site_id: "s1", warehouse: "العمرات", name: "x" }])).statusCode, 200);
  assert.equal((await put(h, "storeM", "stockledger", [...(await get(h, "adm", "stockledger")), { move_id: "m5", item_id: "o1", site_id: "s1", type: "receipt", qty: 4, at: "x" }])).statusCode, 403, "ledger of another workshop's item");
  assert.equal((await put(h, "storeO", "stockledger", [...(await get(h, "adm", "stockledger")), { move_id: "m5", item_id: "o1", site_id: "s1", type: "receipt", qty: 4, at: "x" }])).statusCode, 200);
  assert.equal((await put(h, "storeO", "stockledger", [...(await get(h, "adm", "stockledger")), { move_id: "m6", item_id: "nope", site_id: "s1", type: "receipt", qty: 1 }])).statusCode, 400, "unknown item");
  // a request mixing two warehouses is refused; a request for العمرات can be issued only by that warehouse's keeper
  assert.equal((await put(h, "tec", "stockissues", [req({ lines: [{ item_id: "i1", qty: 1 }, { item_id: "o1", qty: 1 }] })])).statusCode, 400);
  assert.equal((await put(h, "tec", "stockissues", [req({ lines: [{ item_id: "o1", qty: 2 }] })])).statusCode, 200);
  assert.equal((await get(h, "adm", "stockissues"))[0].warehouse, "العمرات");
  await step(h, "eng", { status: "approved" });
  const cur = (await get(h, "adm", "stockissues"))[0];
  const doIssue = (who) => put(h, who, "stockissues", [{ ...cur, status: "issued", lines: [{ ...cur.lines[0], issued_qty: 2 }] }]);
  assert.equal((await doIssue("storeM")).statusCode, 403, "mechanical keeper cannot issue from the overhaul warehouse");
  assert.equal((await doIssue("storeO")).statusCode, 200);
  const notes = s.db.get("notifications").list;
  assert.ok(!notes.some((n) => n.to_user_id === "storeM" && n.title === "طلب صرف معتمد"), "other workshop's keeper not notified");
  assert.ok(notes.some((n) => n.to_user_id === "storeO" && n.title === "طلب صرف معتمد"));
});
