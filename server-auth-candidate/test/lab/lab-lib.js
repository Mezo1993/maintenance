"use strict";
// Race lab for the stock foundation (Phase 3). Synthetic data only. Deterministic: every schedule is fully determined by its seed.
// The storage double is an ATOMIC compare-and-set store (the compare and the write happen with no await between them) whose reads and writes
// are separated by seeded random yields, so concurrent handlers interleave at every storage call. It can also lose a reply after the write
// committed (the retry scenario) or fail before the write.
const { createDataHandler } = require("../../netlify/functions/lib/handlers");
const { signToken } = require("../../netlify/functions/lib/session");
const stock = require("../../netlify/functions/lib/stock-guard");

const OLD = require("../fixtures/old-published-server/netlify/functions/lib/handlers");
const oldSession = require("../fixtures/old-published-server/netlify/functions/lib/session");
const SECRET = "s".repeat(48);
const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: SECRET, ALLOWED_ORIGIN: "https://app.example" };
const T0 = Date.parse("2026-12-28T08:00:00.000Z");

function prng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clone = (v) => JSON.parse(JSON.stringify(v));

function labStorage(seedData, rnd, { lossP = 0, preP = 0, beforePut = null } = {}) {
  const db = new Map(Object.entries(seedData).map(([k, v]) => [k, { list: clone(v), ts: 1 }]));
  const stats = { lost: 0, pre: 0, casFail: 0, puts: 0 };
  db.putViolations = []; // balance checked after EVERY committed write, not only at the end
  const tick = async () => { const n = Math.floor(rnd() * 4); for (let i = 0; i < n; i++) { if (rnd() < 0.5) await Promise.resolve(); else await new Promise((r) => setImmediate(r)); } };
  return {
    db, stats,
    async get(key) { await tick(); const r = db.get(key); return r ? { list: clone(r.list), updatedAt: "ts" + r.ts } : { list: [], updatedAt: null }; },
    async put(key, list, prev) {
      await tick();
      if (beforePut) await beforePut(key, list);
      if (preP && rnd() < preP) { stats.pre++; throw new Error("storage timeout (before commit)"); }
      // ---- atomic section: no await between compare and write ----
      const r = db.get(key);
      if (prev) { if (!r || "ts" + r.ts !== prev) { stats.casFail++; return false; } }
      else if (r) { stats.casFail++; return false; }
      db.set(key, { list: clone(list), ts: (r ? r.ts : 0) + 1 }); stats.puts++;
      if (key === "stockledger" || key === "stockissues") { const b = stock.balances(db.get("stockledger").list, db.get("stockissues").list); for (const it of db.get("stockitems").list) if ((b.get(it.item_id) || 0) < -1e-9) db.putViolations.push(`negative balance ${it.item_id} right after a commit of ${key}`); }
      // ---- end atomic section ----
      if (lossP && rnd() < lossP) { stats.lost++; throw new Error("storage timeout (reply lost after commit)"); }
      return true;
    },
  };
}

const U = (id, role, extra = {}) => ({ user_id: id, username: "n_" + id, full_name: "الاسم " + id, role_name: role, site_id: "s1", password: "legacy-pass-" + id, ...extra });
function seedData() {
  return {
    users: [U("sto1", "أمين المستودع"), U("sto2", "أمين المستودع"), U("eng", "مهندس صيانة"), U("mgr", "مدير الصيانة"), U("tec", "فني")],
    sites: [{ site_id: "s1" }], equipment: [{ equipment_id: "e1", name: "A", site_id: "s1" }],
    workorders: ["w1", "w2", "w3", "w4", "w5", "w6"].map((w) => ({ wo_id: w, equipment_id: "e1", status: "مفتوح", site_id: "s1" })),
    stockitems: ["I1", "I2", "I3", "I4"].map((id) => ({ item_id: id, site_id: "s1", warehouse: "الميكانيكا", name: "صنف " + id, unit: "حبة", part_no: "", location: "", min_qty: 0, active: true })),
    stockledger: [
      { move_id: "MV-1", item_id: "I1", site_id: "s1", type: "receipt", qty: 5, note: "", ref: "", by: "sto1", at: "2026-12-01T00:00:00.000Z" },
      { move_id: "MV-2", item_id: "I2", site_id: "s1", type: "receipt", qty: 5, note: "", ref: "", by: "sto1", at: "2026-12-01T00:00:00.000Z" },
      { move_id: "MV-LEG", item_id: "I2", site_id: "s1", type: "adjust", qty: -1, note: "قديمة", ref: "", by: "sto1", at: "2026-12-02T00:00:00.000Z" }, // legacy negative line
      { move_id: "MV-3", item_id: "I3", site_id: "s1", type: "receipt", qty: 2, note: "", ref: "", by: "sto1", at: "2026-12-01T00:00:00.000Z" },
    ],
    stockissues: [
      { issue_id: "IS1", wo_id: "w1", site_id: "s1", status: "approved", warehouse: "الميكانيكا", lines: [{ item_id: "I1", qty: 2, issued_qty: 0, returned_qty: 0 }], requested_by: "tec", requested_by_name: "x", requested_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z" },
      { issue_id: "IS2", wo_id: "w2", site_id: "s1", status: "approved", warehouse: "الميكانيكا", lines: [{ item_id: "I1", qty: 2, issued_qty: 0, returned_qty: 0 }], requested_by: "tec", requested_by_name: "x", requested_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z" },
      { issue_id: "IS3", wo_id: "w3", site_id: "s1", status: "approved", warehouse: "الميكانيكا", lines: [{ item_id: "I1", qty: 2, issued_qty: 0, returned_qty: 0 }], requested_by: "tec", requested_by_name: "x", requested_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z" },
      { issue_id: "IS4", wo_id: "w5", site_id: "s1", status: "requested", warehouse: "الميكانيكا", lines: [{ item_id: "I2", qty: 1, issued_qty: 0, returned_qty: 0 }], requested_by: "tec", requested_by_name: "x", requested_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z" },
      { issue_id: "IS5", wo_id: "w6", site_id: "s1", status: "issued", warehouse: "الميكانيكا", lines: [{ item_id: "I2", qty: 1, issued_qty: 1, returned_qty: 0 }], requested_by: "tec", requested_by_name: "x", requested_at: "2026-12-03T00:00:00.000Z", issued_at: "2026-12-03T01:00:00.000Z", updated_at: "2026-12-03T01:00:00.000Z" },
      { issue_id: "WOF1", kind: "writeoff", wo_id: "", site_id: "s1", status: "closed", warehouse: "الميكانيكا", lines: [{ item_id: "I3", qty: 1, issued_qty: 1, returned_qty: 0 }], reason: "تالف", note: "تالف", requested_by: "sto1", issued_by: "sto1", closed_by: "sto1", closed_at: "2026-12-04T00:00:00.000Z", updated_at: "2026-12-04T00:00:00.000Z", ops: ["op-seedwof1"] },
    ],
    stockmeta: [], notifications: [], accessories: [], transfers: [], pmplans: [], purchaserequests: [], spareparts: [], invoices: [], readings: [], activitylog: [], components: [],
  };
}

function makeEnv(storage) {
  let tick = 0;
  const handler = createDataHandler({ env: ENV, storage, now: () => T0 + (tick += 7) });
  const tok = (id) => signToken({ sub: id, now: T0 }, SECRET);
  const call = async (method, who, key, value) => {
    const r = await handler({ httpMethod: method, headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: method === "GET" ? { key } : {}, body: method === "POST" ? JSON.stringify({ key, value }) : null });
    let body = {}; try { body = JSON.parse(r.body || "{}"); } catch (_) { /* */ }
    return { status: r.statusCode, body };
  };
  const post = async (who, key, value, partial) => {
    const r = await handler({ httpMethod: "POST", headers: { authorization: "Bearer " + tok(who) }, queryStringParameters: {}, body: JSON.stringify({ key, value, ...(partial ? { partial: true } : {}) }) });
    let body = {}; try { body = JSON.parse(r.body || "{}"); } catch (_) { /* */ }
    return { status: r.statusCode, body };
  };
  // mode "partial": the new UI sends only the records it creates/changes. mode "full": the old whole-list protocol with a possibly stale list.
  const send = (who, key, fullList, changed) => (env.mode === "partial" ? post(who, key, changed, true) : post(who, key, fullList, false));
  // the OLD published server (maintenance-site) over the SAME storage: whole-list protocol only, no op ids
  const oldHandler = OLD.createDataHandler({ env: ENV, storage, now: () => T0 + (tick += 7) });
  const oldCall = async (method, who, key, value) => {
    const r = await oldHandler({ httpMethod: method, headers: { authorization: "Bearer " + oldSession.signToken({ sub: who, now: T0 }, SECRET) }, queryStringParameters: method === "GET" ? { key } : {}, body: method === "POST" ? JSON.stringify({ key, value }) : null });
    let body = {}; try { body = JSON.parse(r.body || "{}"); } catch (_) { /* */ }
    return { status: r.statusCode, body };
  };
  const env = { handler, mode: "partial", get: (who, key) => call("GET", who, key), post, send, oldGet: (who, key) => oldCall("GET", who, key), oldPost: (who, key, value) => oldCall("POST", who, key, value) };
  return env;
}

// ---------- operation catalogue ----------
const issueRec = (id, extra) => ({ issue_id: id, site_id: "s1", ...extra });
const withIssue = (id, patch) => async (env, who, op) => {
  const g = await env.get(who, "stockissues"); if (g.status !== 200) return g;
  const next = g.body.value.map((i) => (i.issue_id === id ? { ...i, ...patch(i), op_id: op } : i));
  return env.send(who, "stockissues", next, next.filter((i) => i.issue_id === id));
};
const addIssue = (rec) => async (env, who, op, a) => {
  const g = await env.get(who, "stockissues"); if (g.status !== 200) return g;
  const r = { ...rec(op, a), op_id: op };
  return env.send(who, "stockissues", [...g.body.value, r], [r]);
};
const addLedger = (rec) => async (env, who, op, a) => {
  const g = await env.get(who, "stockledger"); if (g.status !== 200) return g;
  const r = { ...rec(op, a), op_id: op };
  return env.send(who, "stockledger", [...g.body.value, r], [r]);
};
const editItem = (id, patch) => async (env, who, op) => {
  const g = await env.get(who, "stockitems"); if (g.status !== 200) return g;
  const next = g.body.value.map((i) => (i.item_id === id ? { ...i, ...patch(op), op_id: op } : i));
  return env.send(who, "stockitems", next, next.filter((i) => i.item_id === id));
};
const metaOp = (id, patch) => async (env, who, op) => {
  const g = await env.get(who, "stockmeta"); if (g.status !== 200) return g;
  const cur = g.body.value.find((m) => m.item_id === id);
  const next = { ...(cur || { item_id: id, rev: 0 }), ...patch, op_id: op };
  return env.send(who, "stockmeta", cur ? g.body.value.map((m) => (m.item_id === id ? next : m)) : [...g.body.value, next], [next]);
};
const at = () => "2026-12-28T08:00:00.000Z";
// name, actor, run, kind: where the effect is recorded, expectNeverApplied: must be rejected under every interleaving
const CATALOGUE = {
  REQ1: { who: "tec", effect: "issue", run: addIssue((op, a) => ({ issue_id: "ISS-" + op + "-" + a, wo_id: "w4", site_id: "s1", status: "requested", lines: [{ item_id: "I1", qty: 2 }], note: "" })) },
  APP_IS4: { who: "eng", effect: "issue-ops:IS4", run: withIssue("IS4", () => ({ status: "approved" })) },
  ISS1: { who: "sto1", effect: "issue-ops:IS1", run: withIssue("IS1", (i) => ({ status: "issued", lines: i.lines.map((l) => ({ ...l, issued_qty: l.qty })) })) },
  ISS2: { who: "sto2", effect: "issue-ops:IS2", run: withIssue("IS2", (i) => ({ status: "issued", lines: i.lines.map((l) => ({ ...l, issued_qty: l.qty })) })) },
  ISS3: { who: "sto1", effect: "issue-ops:IS3", run: withIssue("IS3", (i) => ({ status: "issued", lines: i.lines.map((l) => ({ ...l, issued_qty: l.qty })) })) },
  CANCEL2: { who: "eng", effect: "issue-ops:IS2", run: withIssue("IS2", () => ({ status: "cancelled" })) },
  RET5: { who: "sto1", effect: "issue-ops:IS5", run: withIssue("IS5", (i) => ({ status: "closed", lines: i.lines.map((l) => ({ ...l, returned_qty: 1 })) })) },
  WO_A: { who: "sto1", effect: "issue", run: addIssue((op, a) => ({ issue_id: "WOF-" + op + "-" + a, kind: "writeoff", site_id: "s1", status: "closed", lines: [{ item_id: "I1", qty: 4 }], reason: "تالف" })) },
  WO_B: { who: "sto2", effect: "issue", run: addIssue((op, a) => ({ issue_id: "WOF-" + op + "-" + a, kind: "writeoff", site_id: "s1", status: "closed", lines: [{ item_id: "I1", qty: 3 }], reason: "فقد" })) },
  REV_RCPT: { who: "sto1", effect: "issue", run: addIssue((op, a) => ({ issue_id: "REV-" + op + "-" + a, kind: "reversal", site_id: "s1", status: "closed", reverses_move_id: "MV-1", lines: [{ item_id: "I1", qty: 5 }], reason: "استلام خاطئ" })) },
  REV_WOF: { who: "sto2", effect: "ledger", run: addLedger((op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: "I3", site_id: "s1", type: "reversal", qty: 1, note: "عكس", reverses_issue_id: "WOF1", at: at() })) },
  REV_LEG: { who: "sto1", effect: "ledger", run: addLedger((op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: "I2", site_id: "s1", type: "reversal", qty: 1, note: "عكس", reverses_move_id: "MV-LEG", at: at() })) },
  RCPT: { who: "sto1", effect: "ledger", run: addLedger((op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: "I1", site_id: "s1", type: "receipt", qty: 2, note: "", ref: "", at: at() })) },
  ADJ_POS: { who: "sto2", effect: "ledger", run: addLedger((op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: "I1", site_id: "s1", type: "adjust", qty: 1, note: "جرد", at: at() })) },
  ADJ_NEG: { who: "sto1", effect: "ledger", never: true, run: addLedger((op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: "I1", site_id: "s1", type: "adjust", qty: -1, note: "نقص", at: at() })) },
  EDIT_NAME: { who: "sto1", effect: "item", field: "name", run: editItem("I1", (op) => ({ name: "اسم-" + op })) },
  EDIT_LOC: { who: "sto2", effect: "item", field: "location", run: editItem("I1", (op) => ({ location: "رف-" + op })) },
  ARCHIVE: { who: "sto1", effect: "meta:I1", intent: (m) => m && (m.archived || m.deleted), run: metaOp("I1", { archived: true }) },
  DELETE1: { who: "sto2", effect: "meta:I1", intent: (m) => m && (m.deleted || m.archived), run: metaOp("I1", { deleted: true }) },
  DELETE4: { who: "sto1", effect: "meta:I4", item: "I4", intent: (m) => m && (m.deleted || m.archived), run: metaOp("I4", { deleted: true }) },
  RCPT4: { who: "sto2", effect: "ledger", run: addLedger((op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: "I4", site_id: "s1", type: "receipt", qty: 1, note: "", ref: "", at: at() })) },
  BRAND: { who: "sto2", effect: "meta:I1", intent: (m) => m && m.brand === "ماركة", run: metaOp("I1", { brand: "ماركة" }) },
};


// ---------- multi-warehouse / multi-site seed, extra operations, legacy (OLD published server) operations ----------
function seedMulti() {
  const d = seedData();
  d.users.push(U("stw1", "أمين المستودع", { workshop: "التبريد" }), U("stw2", "أمين المستودع", { workshop: "العمرات" }), U("sto3", "أمين المستودع", { site_id: "s2" }));
  d.sites.push({ site_id: "s2" }); d.equipment.push({ equipment_id: "e2", name: "B", site_id: "s2" });
  d.workorders.push({ wo_id: "w7", equipment_id: "e2", status: "مفتوح", site_id: "s2" });
  const item = (id, site, wh) => ({ item_id: id, site_id: site, warehouse: wh, name: "صنف " + id, unit: "حبة", part_no: "", location: "", min_qty: 0, active: true });
  d.stockitems.push(item("I5", "s1", "التبريد"), item("I6", "s1", "العمرات"), item("I7", "s2", "الميكانيكا"));
  const mv = (id, it, site, q) => ({ move_id: id, item_id: it, site_id: site, type: "receipt", qty: q, note: "", ref: "", by: "sto1", at: "2026-12-01T00:00:00.000Z" });
  d.stockledger.push(mv("MV-5", "I5", "s1", 6), mv("MV-6", "I6", "s1", 4), mv("MV-7", "I7", "s2", 3));
  const iss = (id, wo, it, q, wh) => ({ issue_id: id, wo_id: wo, site_id: "s1", status: "approved", warehouse: wh, lines: [{ item_id: it, qty: q, issued_qty: 0, returned_qty: 0 }], requested_by: "tec", requested_by_name: "x", requested_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z" });
  d.stockissues.push(iss("IS6", "w1", "I5", 4, "التبريد"), iss("IS7", "w2", "I5", 4, "التبريد"), iss("IS8", "w3", "I6", 3, "العمرات"), iss("IS9", "w4", "I5", 2, "التبريد"), iss("IS10", "w5", "I5", 2, "التبريد"));
  return d;
}
const wo = (item, qty, site = "s1") => (op, a) => ({ issue_id: "WOF-" + op + "-" + a, kind: "writeoff", site_id: site, status: "closed", lines: [{ item_id: item, qty }], reason: "تالف" });
const rcpt = (item, qty, site = "s1") => (op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: item, site_id: site, type: "receipt", qty, note: "", ref: "", at: at() });
const issueAll = (id) => withIssue(id, (i) => ({ status: "issued", lines: i.lines.map((l) => ({ ...l, issued_qty: l.qty })) }));
const oldIssue = (id) => async (env, who) => { // OLD UI/server: whole list, no op id
  const g = await env.oldGet(who, "stockissues"); if (g.status !== 200) return g;
  return env.oldPost(who, "stockissues", g.body.value.map((i) => (i.issue_id === id ? { ...i, status: "issued", lines: i.lines.map((l) => ({ ...l, issued_qty: l.qty })) } : i)));
};
const MULTI = {
  M_ISS6: { who: "stw1", effect: "issue-ops:IS6", run: issueAll("IS6") },
  M_ISS7: { who: "stw1", effect: "issue-ops:IS7", run: issueAll("IS7") },
  M_ISS8: { who: "stw2", effect: "issue-ops:IS8", run: issueAll("IS8") },
  M_WO5: { who: "stw1", effect: "issue", run: addIssue(wo("I5", 3)) },
  M_WO5B: { who: "sto1", effect: "issue", run: addIssue(wo("I5", 4)) },
  M_WO6: { who: "stw2", effect: "issue", run: addIssue(wo("I6", 4)) },
  M_WO7: { who: "sto3", effect: "issue", run: addIssue(wo("I7", 3, "s2")) },
  M_RCPT5: { who: "stw1", effect: "ledger", run: addLedger(rcpt("I5", 2)) },
  M_DENY_WH: { who: "stw1", effect: "issue", never: true, run: addIssue(wo("I6", 1)) },          // electrician-of-another-workshop
  M_DENY_SITE: { who: "sto3", effect: "issue", never: true, run: addIssue(wo("I5", 1)) },        // storekeeper of site s2 on a site s1 item
  M_DENY_NEG: { who: "stw2", effect: "ledger", never: true, run: addLedger((op, a) => ({ move_id: "MV-" + op + "-" + a, item_id: "I6", site_id: "s1", type: "adjust", qty: -1, note: "x", at: at() })) },
  // legacy writers (old published server). They carry no op id and send whole lists; a retry after a lost reply is idempotent by state.
  OLD_ISS9: { who: "sto1", legacy: true, stateOnce: true, effect: "legacy", appliedBy: (db) => db.get("stockissues").list.find((i) => i.issue_id === "IS9").status === "issued", run: oldIssue("IS9") },
  OLD_ISS10: { who: "sto1", legacy: true, stateOnce: true, effect: "legacy", appliedBy: (db) => db.get("stockissues").list.find((i) => i.issue_id === "IS10").status === "issued", run: oldIssue("IS10") },
  OLD_RCPT: { who: "sto1", legacy: true, effect: "legacy", appliedBy: (db, op) => db.get("stockledger").list.some((m) => m.move_id === "MV-OLD-" + op), run: async (env, who, op) => {
    const g = await env.oldGet(who, "stockledger"); if (g.status !== 200) return g;
    if (g.body.value.some((m) => m.move_id === "MV-OLD-" + op)) return env.oldPost(who, "stockledger", g.body.value); // retry after a lost reply: the old UI re-sends the list it just read
    return env.oldPost(who, "stockledger", [...g.body.value, { move_id: "MV-OLD-" + op, item_id: "I5", site_id: "s1", type: "receipt", qty: 3, note: "", ref: "", at: at() }]);
  } },
  OLD_EDIT: { who: "sto1", legacy: true, effect: "legacy", appliedBy: (db) => String(db.get("stockitems").list.find((i) => i.item_id === "I3").name).startsWith("قديم-"), run: async (env, who, op) => {
    const g = await env.oldGet(who, "stockitems"); if (g.status !== 200) return g;
    return env.oldPost(who, "stockitems", g.body.value.map((i) => (i.item_id === "I3" ? { ...i, name: "قديم-" + op, active: true } : i)));
  } },
};
const OLD_NEG = { who: "sto1", legacy: true, effect: "legacy", hazard: true, appliedBy: (db, op) => db.get("stockledger").list.some((m) => m.move_id === "MV-ONEG-" + op), run: async (env, who, op) => {
  const g = await env.oldGet(who, "stockledger"); if (g.status !== 200) return g;
  return env.oldPost(who, "stockledger", [...g.body.value, { move_id: "MV-ONEG-" + op, item_id: "I1", site_id: "s1", type: "adjust", qty: -1, note: "x", ref: "", at: at() }]);
} };
const ALL = Object.assign({}, CATALOGUE, MULTI, { OLD_NEG });
// balance delta of an operation that was applied (conservation law)
const DELTA = { RCPT: [["I1", 2]], ADJ_POS: [["I1", 1]], REV_WOF: [["I3", 1]], REV_LEG: [["I2", 1]], REV_RCPT: [["I1", -5]], WO_A: [["I1", -4]], WO_B: [["I1", -3]],
  ISS1: [["I1", -2]], ISS2: [["I1", -2]], ISS3: [["I1", -2]], RET5: [["I2", 1]], RCPT4: [["I4", 1]],
  M_ISS6: [["I5", -4]], M_ISS7: [["I5", -4]], M_ISS8: [["I6", -3]], M_WO5: [["I5", -3]], M_WO5B: [["I5", -4]], M_WO6: [["I6", -4]], M_WO7: [["I7", -3]], M_RCPT5: [["I5", 2]],
  OLD_ISS9: [["I5", -2]], OLD_ISS10: [["I5", -2]], OLD_RCPT: [["I5", 3]], OLD_NEG: [["I1", -1]] };
function wasApplied(db, name, op) { const c = ALL[name]; return c.appliedBy ? (c.appliedBy(db, op) ? 1 : 0) : countOp(db, op); }

// ---------- oracle ----------
function countOp(data, op) {
  let n = 0;
  for (const k of ["stockissues", "stockledger", "stockitems"]) for (const r of data.get(k).list) if ((r.ops || []).includes(op)) n++;
  for (const m of data.get("stockmeta").list) for (const e of m.edits || []) if (e.op_id === op) n++;
  return n;
}


function auditConservation(db, init, runs, v) {
  const b0 = stock.balances(init.stockledger, init.stockissues), exp = new Map();
  for (const it of init.stockitems) exp.set(it.item_id, b0.get(it.item_id) || 0);
  const once = new Set(); // state-based legacy operations (no op id) can be applied by only one of several identical runs
  for (const r of runs) { if (!wasApplied(db, r.name, r.op)) continue; if (ALL[r.name].stateOnce) { if (once.has(r.name)) continue; once.add(r.name); } for (const [item, d] of DELTA[r.name] || []) exp.set(item, (exp.get(item) || 0) + d); }
  const b1 = stock.balances(db.get("stockledger").list, db.get("stockissues").list);
  for (const [item, e] of exp) if (Math.abs((b1.get(item) || 0) - e) > 1e-9) v.push(`conservation broken ${item}: expected ${e}, actual ${b1.get(item) || 0}`);
}
const q3 = (q) => typeof q === "number" && q > 0 && Math.round(q * 1000) === q * 1000;
function auditStructure(db, init, v) {
  const ledger = db.get("stockledger").list, issues = db.get("stockissues").list, items = db.get("stockitems").list;
  const itemBy = new Map(items.map((i) => [i.item_id, i]));
  const oldIs = new Set(init.stockissues.map((i) => i.issue_id)), oldMv = new Set(init.stockledger.map((m) => m.move_id));
  if (new Set(issues.map((i) => i.issue_id)).size !== issues.length) v.push("duplicate issue ids");
  if (new Set(ledger.map((m) => m.move_id)).size !== ledger.length) v.push("duplicate ledger ids");
  for (const r of issues) {
    if (oldIs.has(r.issue_id) || (r.kind !== "writeoff" && r.kind !== "reversal")) continue;
    const id = r.issue_id;
    if (r.status !== "closed") v.push(`debit record not closed ${id}`);
    if (r.wo_id) v.push(`debit record linked to a work order ${id}`);
    if (!String(r.reason || "").trim()) v.push(`debit record without reason ${id}`);
    if (!(r.ops && r.ops.length)) v.push(`debit record without op id ${id}`);
    if (!r.closed_by) v.push(`debit record without closed_by ${id}`);
    if (!Array.isArray(r.lines) || !r.lines.length) { v.push(`debit record without lines ${id}`); continue; }
    const seen = new Set(), whs = new Set();
    for (const l of r.lines) {
      const it = itemBy.get(l.item_id);
      if (!it) { v.push(`debit line on unknown item ${id}`); continue; }
      if (!q3(l.qty)) v.push(`debit line quantity invalid ${id}`);
      if (l.issued_qty !== l.qty || (l.returned_qty || 0) !== 0) v.push(`debit line not fully issued ${id}`);
      if (seen.has(l.item_id)) v.push(`duplicate item in debit record ${id}`); seen.add(l.item_id);
      if (String(it.site_id) !== String(r.site_id)) v.push(`debit record site differs from item site ${id}`);
      whs.add(it.warehouse);
    }
    if (whs.size !== 1 || r.warehouse !== [...whs][0]) v.push(`debit record warehouse mismatch ${id}`);
  }
  for (const m of ledger) {
    if (oldMv.has(m.move_id)) continue;
    if (!["receipt", "adjust", "reversal"].includes(m.type)) v.push(`ledger type ${m.type} ${m.move_id}`);
    if (!q3(m.qty)) v.push(`ledger quantity invalid ${m.move_id}`);
    if ((m.type === "adjust" || m.type === "reversal") && !String(m.note || "").trim()) v.push(`ledger note missing ${m.move_id}`);
    const it = itemBy.get(m.item_id); if (!it || String(it.site_id) !== String(m.site_id)) v.push(`ledger site/item mismatch ${m.move_id}`);
  }
}

function auditFinal(db, init, runs, opts = {}) {
  const v = [];
  (db.putViolations || []).forEach((x) => v.push(x));
  const L = (k) => db.get(k).list;
  const ledger = L("stockledger"), issues = L("stockissues"), items = L("stockitems"), meta = L("stockmeta");
  // I1 no negative balance anywhere
  const bal = stock.balances(ledger, issues);
  for (const it of items) if ((bal.get(it.item_id) || 0) < -1e-9) v.push(`negative balance ${it.item_id}=${bal.get(it.item_id)}`);
  // I2 history: initial ledger lines untouched, every added line positive, only appended
  init.stockledger.forEach((m, i) => { if (JSON.stringify(ledger[i]) !== JSON.stringify(m)) v.push("historical ledger line changed " + m.move_id); });
  ledger.slice(init.stockledger.length).forEach((m) => { if (!(m.qty > 0)) v.push("non-positive ledger line " + m.move_id); });
  // I3 historical issues: immutable fields, legal status path; write-off untouched
  const order = { requested: 0, approved: 1, issued: 2, closed: 3 };
  for (const o of init.stockissues) {
    const n = issues.find((i) => i.issue_id === o.issue_id);
    if (!n) { v.push("issue removed " + o.issue_id); continue; }
    if (o.kind === "writeoff") { if (JSON.stringify(n) !== JSON.stringify(o)) v.push("write-off changed"); continue; }
    if (JSON.stringify(n.lines.map((l) => [l.item_id, l.qty])) !== JSON.stringify(o.lines.map((l) => [l.item_id, l.qty])) || n.wo_id !== o.wo_id || n.requested_by !== o.requested_by) v.push("issue immutable fields changed " + o.issue_id);
    const okPath = n.status === o.status || (order[n.status] !== undefined && order[n.status] > order[o.status]) || (n.status === "cancelled" && (o.status === "requested" || o.status === "approved")) || (n.status === "rejected" && o.status === "requested");
    if (!okPath) v.push(`illegal status path ${o.issue_id}: ${o.status} -> ${n.status}`);
    if (n.status === "issued" && n.lines.some((l) => l.issued_qty <= 0)) v.push("issued without quantity " + o.issue_id);
  }
  // I6 each operation id has at most one effect; I7 each target reversed at most once
  const seenOps = new Map();
  for (const r of runs) { const c = wasApplied(db, r.name, r.op); if (c > 1) v.push(`op applied ${c} times: ${r.name}`); seenOps.set(r.op, c); }
  const rv = new Map();
  [...ledger, ...issues].forEach((r) => ["reverses_move_id", "reverses_issue_id"].forEach((f) => { if (r[f]) { const k = f + ":" + r[f]; rv.set(k, (rv.get(k) || 0) + 1); } }));
  for (const [k, n] of rv) if (n > 1) v.push("duplicate reversal " + k);
  // I4 no silent loss / I5 definitive failure leaves no effect
  for (const r of runs) {
    const applied = (seenOps.get(r.op) || 0) >= 1;
    const cc = ALL[r.name];
    const intentOk = cc.intent ? cc.intent(meta.find((m) => m.item_id === (cc.item || "I1"))) : false; // a no-op success (already archived / same value) is correct
    if (r.res.ok && !applied && !intentOk) v.push(`reported success but no effect: ${r.name}`);
    if (r.res.ok && cc.intent && !intentOk) v.push(`lost meta update (success reported, final state disagrees): ${r.name}`);
    if (r.res.ok && r.name === "DELETE1") { const m1 = meta.find((m) => m.item_id === "I1"); if (!m1 || m1.deleted !== false || m1.archived !== true) v.push("delete of an item with movement was not converted to archive"); }
    if (!r.res.ok && r.res.definitive && applied && !(r.res.error === "item_archived")) v.push(`definitive error ${r.res.error} but effect present: ${r.name}`);
    if (ALL[r.name].never && applied) v.push(`forbidden operation applied: ${r.name}`);
  }
  // items are never physically removed; revisions are strictly sequential
  for (const o of init.stockitems) if (!items.some((i) => i.item_id === o.item_id)) v.push("item removed " + o.item_id);
  for (const m of meta) {
    const revs = (m.edits || []).map((e) => e.rev);
    if (revs.some((r, i) => r !== i + 1 && (m.edits.length < 30))) v.push("meta revisions not sequential " + m.item_id);
    if (m.rev !== (revs[revs.length - 1] || 0)) v.push("meta rev mismatch " + m.item_id);
  }
  // item edits: no lost update (distinct fields per op)
  for (const r of runs) {
    const c = ALL[r.name];
    if (c.effect === "item" && r.res.ok) {
      const it = items.find((i) => i.item_id === "I1");
      const laterSame = runs.some((x) => x !== r && ALL[x.name].field === c.field && x.res.ok);
      if (!laterSame && !String(it[c.field]).endsWith(r.op)) v.push(`lost item update ${r.name}`);
      if (!(it.ops || []).includes(r.op)) v.push(`item edit op missing ${r.name}`);
    }
  }
  // effective state: deleted flag + any movement => archived, never "deleted"; deleted never without the flag
  for (const it of items) {
    const st = stock.effectiveState(it, meta, ledger, issues);
    const m = meta.find((x) => x.item_id === it.item_id);
    if (st === "deleted" && stock.hasMovement(it.item_id, ledger, issues)) v.push("deleted item with movement " + it.item_id);
    if (m && m.deleted && stock.hasMovement(it.item_id, ledger, issues) && st !== "archived") v.push("delete+movement not archived " + it.item_id);
    if (m && m.archived && st === "active") v.push("archived flag lost " + it.item_id);
    if (st === "active" && it.active === false) v.push("inactive item reported active " + it.item_id);
  }
  if (!opts.skipLaws) { auditConservation(db, init, runs, v); auditStructure(db, init, v); }
  return v;
}

// runs one operation like the UI does: read fresh lists, build the change, send it; on a conflict or a lost reply read again and resend the SAME op_id
const RETRY_409 = new Set(["concurrent_change", "stale_item_revision"]);
const STALE_403 = new Set(["delete_not_allowed", "forbidden_transition", "immutable_field_changed"]); // full-list mode only: a stale copy of someone else's record
async function runOp(env, name, op, maxAttempts = 8) {
  const c = ALL[name]; let last = { status: 0, body: {} };
  for (let a = 0; a < maxAttempts; a++) {
    try { last = await c.run(env, c.who, op, a); } catch (_) { last = { status: 599, body: { error: "exception" } }; }
    if (last.status === 200) return { ok: true, duplicate: !!last.body.duplicate, converted: last.body.converted_to_archive };
    const err = last.body && last.body.error;
    if (last.status >= 500 || (last.status === 409 && RETRY_409.has(err)) || (last.status === 403 && (err === "delete_not_allowed" || ((env.mode === "full" || c.legacy) && STALE_403.has(err))))) continue;
    return { ok: false, definitive: true, status: last.status, error: err };
  }
  return { ok: false, definitive: false, status: last.status, error: last.body && last.body.error };
}

module.exports = { prng, labStorage, seedData, seedMulti, makeEnv, CATALOGUE, MULTI, OLD_NEG, ALL, DELTA, wasApplied, runOp, auditFinal, countOp, clone };
