"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDataHandler } = require("../netlify/functions/lib/handlers");
const { signToken } = require("../netlify/functions/lib/session");
const SECRET = "s".repeat(48);
const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: SECRET, ALLOWED_ORIGIN: "https://app.example" };
function fakeStorage(seed) {
  const db = new Map(Object.entries(seed).map(([k, v]) => [k, { list: JSON.parse(JSON.stringify(v)), ts: 1 }]));
  return { db, async get(k) { const r = db.get(k); return r ? { list: JSON.parse(JSON.stringify(r.list)), updatedAt: "ts" + r.ts } : { list: [], updatedAt: null }; },
    async put(k, l, prev) { const r = db.get(k); if (prev && (!r || "ts" + r.ts !== prev)) return false; db.set(k, { list: JSON.parse(JSON.stringify(l)), ts: (r ? r.ts : 0) + 1 }); return true; } };
}
const U = (id, role, site) => ({ user_id: id, username: id, full_name: "الاسم " + id, role_name: role, site_id: site, password: "p" + id });
const seed = () => ({
  users: [U("adm", "أدمن", "s1"), U("mgr", "مدير الصيانة", "s1"), U("eng1", "مهندس صيانة", "s1"), U("eng2", "مهندس صيانة", "s2"), U("off1", "مسؤول صيانة", "s1"), U("tec", "فني", "s1"), U("sto", "أمين المستودع", "s1")],
  equipment: [{ equipment_id: "e1", site_id: "s1" }, { equipment_id: "e2", site_id: "s2" }, { equipment_id: "e3", site_id: "s2" }],
  components: [], workorders: [], stockitems: [], stockledger: [], stockissues: [], notifications: [],
});
const tok = (id) => signToken({ sub: id, now: Date.now() }, SECRET);
const mk = () => { const s = fakeStorage(seed()); return { s, h: createDataHandler({ env: ENV, storage: s }) }; };
const call = (h, m, who, key, body) => h({ httpMethod: m, headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: { key }, body: body === undefined ? undefined : JSON.stringify(body) });
const get = async (h, who) => JSON.parse((await call(h, "GET", who, "components")).body).value;
const put = (h, who, v) => call(h, "POST", who, "components", { key: "components", value: v });
const newC = (over = {}) => ({ comp_id: "C1", kind: "محرك", serial: "ENG-1001", model: "Cummins", status: "في الورشة", site_id: "s1", notes: "", history: [{ type: "created", note: "" }], ...over });
const mv = async (h, who, id, patch, entry) => { const all = await get(h, who); const c = all.find((x) => x.comp_id === id); return put(h, who, all.map((x) => x.comp_id === id ? { ...c, ...patch, history: [...c.history, entry] } : x)); };

test("lifecycle: received from a machine, repaired, installed on a DIFFERENT machine; history keeps every step", async () => {
  const { s, h } = mk();
  // the engine is registered as installed on e2 (site s2) by an s2 engineer
  assert.equal((await put(h, "eng2", [newC({ status: "مركّب", equipment_id: "e2", site_id: "s2" })])).statusCode, 200);
  assert.equal((await mv(h, "eng2", "C1", { status: "في الورشة", site_id: "s2" }, { type: "received", note: "تسريب زيت" })).statusCode, 200);
  assert.equal(s.db.get("components").list[0].last_equipment_id, "e2");
  // workshop (s1) staff cannot see it yet: it sits at s2 location... it is visible through owner_site_id for s2 only
  assert.deepEqual((await get(h, "eng1")).map((c) => c.comp_id), [], "unrelated site cannot see it");
  assert.equal((await mv(h, "eng2", "C1", { status: "جاهز" }, { type: "ready" })).statusCode, 200);
  assert.equal((await mv(h, "eng2", "C1", { status: "مركّب", equipment_id: "e3" }, { type: "installed", note: "رُكّب على معدة أخرى" })).statusCode, 200);
  const c = s.db.get("components").list[0];
  assert.equal(c.equipment_id, "e3"); assert.equal(c.site_id, "s2");
  assert.deepEqual(c.history.map((e) => e.type), ["created", "received", "ready", "installed"]);
  assert.equal(c.history[3].from_equipment_id, "e2"); assert.equal(c.history[3].by, "eng2"); assert.equal(c.history[3].by_name, "الاسم eng2");
});

test("identity, uniqueness, roles and append-only history are enforced", async () => {
  const { h } = mk();
  assert.equal((await put(h, "tec", [newC()])).statusCode, 403, "technician cannot write");
  assert.equal((await put(h, "sto", [newC()])).statusCode, 403, "storekeeper cannot write");
  assert.equal((await put(h, "off1", [newC({ serial: "x" })])).statusCode, 400, "serial too short");
  assert.equal((await put(h, "off1", [newC({ kind: "مضخة" })])).statusCode, 400);
  assert.equal((await put(h, "off1", [newC({ history: [{ type: "ready" }] })])).statusCode, 400, "first entry must be created");
  assert.equal((await put(h, "off1", [newC()])).statusCode, 200);
  assert.equal((await put(h, "mgr", [...(await get(h, "mgr")), newC({ comp_id: "C2", serial: " eng-1001 ", site_id: "s2" })])).statusCode, 409, "duplicate serial (normalised) even across sites");
  assert.equal((await put(h, "off1", [...(await get(h, "off1")), newC({ comp_id: "C3", kind: "جيربوكس", serial: "ENG-1001" })])).statusCode, 200, "same serial, other kind");
  const all = await get(h, "off1"), c = all.find((x) => x.comp_id === "C1");
  assert.equal((await put(h, "off1", all.map((x) => x.comp_id === "C1" ? { ...c, serial: "ENG-9" } : x))).statusCode, 400, "serial immutable");
  assert.equal((await put(h, "off1", all.map((x) => x.comp_id === "C1" ? { ...c, history: [] } : x))).statusCode, 400, "history cannot shrink");
  assert.equal((await put(h, "off1", all.map((x) => x.comp_id === "C1" ? { ...c, history: [{ ...c.history[0], note: "tampered" }] } : x))).statusCode, 400, "history cannot be edited");
  assert.equal((await put(h, "off1", all.filter((x) => x.comp_id !== "C1"))).statusCode, 403, "never deletable");
  assert.equal((await mv(h, "off1", "C1", { status: "مركّب", equipment_id: "e1" }, { type: "installed" })).statusCode, 403, "must be ready before installing");
  assert.equal((await mv(h, "off1", "C1", { status: "مستبعد" }, { type: "scrapped", note: "" })).statusCode, 400, "scrap needs a reason");
  assert.equal((await mv(h, "off1", "C1", { status: "مستبعد" }, { type: "scrapped", note: "تلف الكتلة" })).statusCode, 200);
  assert.equal((await mv(h, "off1", "C1", { status: "جاهز" }, { type: "ready" })).statusCode, 403, "scrapped is final");
});

test("an equipment can carry only one engine and one gearbox; client cannot forge actor or time", async () => {
  const { s, h } = mk();
  await put(h, "off1", [newC({ status: "مركّب", equipment_id: "e1" }), newC({ comp_id: "C2", serial: "ENG-2002", status: "جاهز" })]);
  assert.equal((await put(h, "off1", [...(await get(h, "off1")).map((x) => x), ]).then((r) => r.statusCode)), 200);
  const r = await mv(h, "off1", "C2", { status: "مركّب", equipment_id: "e1" }, { type: "installed", by: "adm", at: "1999-01-01T00:00:00Z" });
  assert.equal(r.statusCode, 409, "e1 already has an engine");
  assert.equal(s.db.get("components").list.find((x) => x.comp_id === "C2").status, "جاهز");
  await put(h, "off1", [...(await get(h, "off1")), newC({ comp_id: "C3", kind: "جيربوكس", serial: "GB-1", status: "مركّب", equipment_id: "e1" })]);
  const ok = await mv(h, "off1", "C2", { status: "في الورشة" }, { type: "reopened", by: "adm", at: "1999-01-01T00:00:00Z" });
  assert.equal(ok.statusCode, 200);
  const last = s.db.get("components").list.find((x) => x.comp_id === "C2").history.at(-1);
  assert.equal(last.by, "off1"); assert.ok(last.at > "2020");
});

test("part swap between two engines is recorded on both, and only for known components", async () => {
  const { s, h } = mk();
  await put(h, "off1", [newC(), newC({ comp_id: "C2", serial: "ENG-2002" })]);
  const all = await get(h, "off1");
  const swap = (from, to) => ({ type: "part_swap", note: "نُقل رأس السلندر", detail: { part: "رأس سلندر", part_serial: "H-77", qty: 1, from_comp: from, to_comp: to } });
  const next = all.map((c) => ({ ...c, history: [...c.history, swap("C1", "C2")] }));
  assert.equal((await put(h, "off1", next)).statusCode, 200);
  assert.ok(s.db.get("components").list.every((c) => c.history.at(-1).type === "part_swap" && c.history.at(-1).detail.part === "رأس سلندر"));
  const bad = (await get(h, "off1")).map((c) => c.comp_id === "C1" ? { ...c, history: [...c.history, swap("C1", "NOPE")] } : c);
  assert.equal((await put(h, "off1", bad)).statusCode, 400);
});

test("overhaul-workshop staff see and handle components from every site; equipment index is read-only and role-gated", async () => {
  const sd = seed(); sd.users.push({ ...U("ovh", "مهندس صيانة", "s1"), workshop: "العمرات" }); sd.users.push({ ...U("off2", "مسؤول صيانة", "s2") });
  const s = fakeStorage(sd), h = createDataHandler({ env: ENV, storage: s });
  await put(h, "eng2", [newC({ status: "مركّب", equipment_id: "e2", site_id: "s2" })]);
  assert.deepEqual(await get(h, "eng1"), [], "ordinary s1 engineer cannot see an s2 engine");
  assert.equal((await get(h, "ovh")).length, 1, "overhaul staff see it");
  assert.equal((await mv(h, "ovh", "C1", { status: "في الورشة", site_id: "s1" }, { type: "received", note: "وصلت للورشة" })).statusCode, 200);
  const c = s.db.get("components").list[0];
  assert.equal(c.site_id, "s1"); assert.equal(c.owner_site_id, "s2"); assert.equal(c.last_equipment_id, "e2");
  assert.equal((await get(h, "eng2")).length, 1, "the owning site still sees where its engine is");
  assert.equal((await mv(h, "ovh", "C1", { status: "جاهز" }, { type: "ready" })).statusCode, 200);
  assert.equal((await mv(h, "ovh", "C1", { status: "مركّب", equipment_id: "e1" }, { type: "installed" })).statusCode, 200, "installed on a machine of another site");
  assert.equal(s.db.get("components").list[0].owner_site_id, "s1");
  const idx = JSON.parse((await call(h, "GET", "ovh", "equipmentindex")).body).value;
  assert.equal(idx.length, 3); assert.ok(!("barcode" in idx[0]));
  assert.equal((await call(h, "GET", "tec", "equipmentindex")).statusCode, 403);
  assert.equal((await call(h, "POST", "ovh", "equipmentindex", { key: "equipmentindex", value: [] })).statusCode, 405);
});

test("owner statistics: system admin only, read-only, no credentials or record contents", async () => {
  const sd = seed(); sd.activitylog = [{ id: "a", at: new Date().toISOString() }, { id: "b", at: "2020-01-01T00:00:00Z" }];
  const s = fakeStorage(sd); s.listKeys = async () => [{ key: "users" }, { key: "invimg-INV-AAAAAAA" }, { key: "equipment" }];
  const h = createDataHandler({ env: ENV, storage: s });
  for (const who of ["mgr", "eng1", "off1", "tec", "sto"]) assert.equal((await call(h, "GET", who, "ownerstats")).statusCode, 403, who);
  const r = await call(h, "GET", "adm", "ownerstats"); assert.equal(r.statusCode, 200);
  const st = JSON.parse(r.body).value[0];
  assert.equal(st.rows_total, 3); assert.equal(st.image_keys, 1); assert.equal(st.activity.last_24h, 1); assert.equal(st.activity.last_7d, 1);
  assert.equal(st.roles["مدير الصيانة"].total, 1); assert.equal(st.accounts_with_legacy_password, 7);
  assert.ok(st.collections.find((c) => c.key === "equipment").count === 3);
  assert.ok(!/password|p(adm|mgr)/.test(r.body.replace(/accounts_with_legacy_password/g, "")), "no credentials in output");
  assert.equal((await call(h, "POST", "adm", "ownerstats", { key: "ownerstats", value: [] })).statusCode, 405);
});
