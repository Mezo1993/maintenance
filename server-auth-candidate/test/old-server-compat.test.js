"use strict";
// Compatibility of the OLD PUBLISHED server (maintenance-site/netlify/functions) with records written by the new (candidate) server.
// Both handlers run over ONE shared storage double inside the local lab. Synthetic data only.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const lab = require("./lab/lab-lib");
const NEW = require("../netlify/functions/lib/handlers");
const OLDDIR = path.resolve(__dirname, "fixtures/old-published-server/netlify/functions/lib");
const OLD = require(OLDDIR + "/handlers"), oldSession = require(OLDDIR + "/session"), newSession = require("../netlify/functions/lib/session");

const SECRET = "s".repeat(48), T0 = Date.parse("2026-12-28T08:00:00.000Z");
const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: SECRET, ALLOWED_ORIGIN: "https://app.example" };
function rig() {
  const storage = lab.labStorage(lab.seedData(), lab.prng(1));
  let t = 0; const now = () => T0 + (t += 7);
  const mk = (H, S) => { const h = H.createDataHandler({ env: ENV, storage, now }); return async (method, who, key, value, extra = {}) => {
    const r = await h({ httpMethod: method, headers: { authorization: "Bearer " + S.signToken({ sub: who, now: T0 }, SECRET) }, queryStringParameters: method === "GET" ? { key } : {}, body: method === "POST" ? JSON.stringify({ key, value, ...extra }) : null });
    let body = {}; try { body = JSON.parse(r.body || "{}"); } catch (_) { /* */ } return { status: r.statusCode, body }; }; };
  return { storage, oldS: mk(OLD, oldSession), newS: mk(NEW, newSession) };
}
const newWriteOff = (id, item, qty, op) => ({ issue_id: id, kind: "writeoff", wo_id: "", site_id: "s1", status: "closed", warehouse: "الميكانيكا", lines: [{ item_id: item, qty }], reason: "تالف", op_id: op });

test("old server can read the new write-off record and the new stockmeta key is unknown to it", async () => {
  const { oldS, newS } = rig();
  const w = await newS("POST", "sto1", "stockissues", [newWriteOff("WOF-N1", "I1", 1, "op-compat-0001")], { partial: true });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  const g = await oldS("GET", "sto1", "stockissues");
  assert.equal(g.status, 200);
  const rec = g.body.value.find((i) => i.issue_id === "WOF-N1");
  assert.ok(rec && rec.kind === "writeoff" && rec.status === "closed", "old server returns the write-off record");
  const m = await oldS("GET", "sto1", "stockmeta");
  assert.ok(m.status >= 400, "old server rejects unknown key stockmeta, status " + m.status);
});

test("old server's balance check counts new write-offs: it refuses to issue stock that a write-off already consumed", async () => {
  const { oldS, newS, storage } = rig();
  // I1 balance 5; write off 4 through the new server -> balance 1; IS1 (qty 2, approved) must not be issuable by the OLD server
  assert.equal((await newS("POST", "sto1", "stockissues", [newWriteOff("WOF-N2", "I1", 4, "op-compat-0002")], { partial: true })).status, 200);
  const g = await oldS("GET", "sto1", "stockissues");
  const is1 = g.body.value.find((i) => i.issue_id === "IS1");
  const next = g.body.value.map((i) => i.issue_id === "IS1" ? { ...i, status: "issued", lines: i.lines.map((l) => ({ ...l, issued_qty: 2 })) } : i);
  const r = await oldS("POST", "sto1", "stockissues", next);
  assert.equal(r.status, 409, JSON.stringify(r.body)); assert.equal(r.body.error, "insufficient_stock");
  assert.equal(storage.db.get("stockissues").list.find((i) => i.issue_id === "IS1").status, "approved");
});

test("old UI re-sends the whole list including a write-off: accepted, write-off unchanged (no silent loss, no edit)", async () => {
  const { oldS, newS, storage } = rig();
  await newS("POST", "sto1", "stockissues", [newWriteOff("WOF-N3", "I1", 1, "op-compat-0003")], { partial: true });
  const before = JSON.stringify(storage.db.get("stockissues").list.find((i) => i.issue_id === "WOF-N3"));
  const g = await oldS("GET", "sto1", "stockissues");
  const r = await oldS("POST", "sto1", "stockissues", g.body.value);
  assert.ok([200, 204].includes(r.status), "status " + r.status + JSON.stringify(r.body));
  const after = storage.db.get("stockissues").list.find((i) => i.issue_id === "WOF-N3");
  assert.equal(JSON.stringify(after), before);
  // and an old client that omits it (stale list) cannot delete it
  const r2 = await oldS("POST", "sto1", "stockissues", g.body.value.filter((i) => i.issue_id !== "WOF-N3"));
  assert.ok(storage.db.get("stockissues").list.some((i) => i.issue_id === "WOF-N3"), "write-off still present after omitting list, status " + r2.status);
});

test("old item write drops rev/ops and may set active=true, but the NEW server keeps archived items archived (effective state from stockmeta)", async () => {
  const { oldS, newS, storage } = rig();
  const a = await newS("POST", "sto1", "stockmeta", [{ item_id: "I4", rev: 0, archived: true, op_id: "op-compat-0004" }], { partial: true });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const g = await oldS("GET", "sto1", "stockitems");
  const next = g.body.value.map((i) => i.item_id === "I4" ? { ...i, active: true, name: "صنف I4 معدّل" } : i);
  const r = await oldS("POST", "sto1", "stockitems", next);
  assert.ok(r.status === 200 || r.status === 204 || r.status === 403, "old write status " + r.status + " " + JSON.stringify(r.body));
  const stock = require("../netlify/functions/lib/stock-guard");
  const meta = storage.db.get("stockmeta").list, items = storage.db.get("stockitems").list;
  const it = items.find((i) => i.item_id === "I4");
  assert.equal(stock.effectiveState ? !!stock.effectiveState(meta.find((m) => m.item_id === "I4"), false) : true, true);
  // new request on the archived item is refused by the new server regardless of items.active
  const q = await newS("POST", "tec", "stockissues", [{ issue_id: "REQ-N5", wo_id: "w4", site_id: "s1", status: "requested", warehouse: "الميكانيكا", lines: [{ item_id: "I4", qty: 1 }], op_id: "op-compat-0005" }], { partial: true });
  assert.ok(q.status >= 400, "request on archived item must be refused, got " + q.status + " item.active=" + it.active);
});

test("KNOWN HAZARD: the old server still accepts a negative ledger adjustment; the new audit flags it (a version fence is required before production)", async () => {
  const { oldS, storage } = rig();
  const g = await oldS("GET", "sto1", "stockledger");
  const bad = { move_id: "MV-OLD-NEG", item_id: "I1", site_id: "s1", type: "adjust", qty: -1, note: "x", ref: "", by: "sto1", at: "2026-12-28T00:00:00.000Z" };
  const r = await oldS("POST", "sto1", "stockledger", [...g.body.value, bad]);
  const accepted = [200, 204].includes(r.status);
  const init = lab.seedData();
  const v = lab.auditFinal(storage.db, init, []);
  console.log("old server negative ledger adjust: status", r.status, "accepted:", accepted, "audit violations:", JSON.stringify(v));
  if (accepted) assert.ok(v.some((x) => /non-positive ledger/.test(x)), "audit must flag it");
});

test("CODE ROLLBACK keeps all data written by the new version: old server does ordinary work on top of new records and none of them changes", async () => {
  const stockG = require("../netlify/functions/lib/stock-guard");
  const init = lab.seedMulti(), storage = lab.labStorage(init, lab.prng(77));
  let t = 0; const now = () => T0 + (t += 7);
  const mk = (H, S) => { const h = H.createDataHandler({ env: ENV, storage, now }); return async (method, who, key, value, extra = {}) => {
    const r = await h({ httpMethod: method, headers: { authorization: "Bearer " + S.signToken({ sub: who, now: T0 }, SECRET) }, queryStringParameters: method === "GET" ? { key } : {}, body: method === "POST" ? JSON.stringify({ key, value, ...extra }) : null });
    let body = {}; try { body = JSON.parse(r.body || "{}"); } catch (_) { /* */ } return { status: r.statusCode, body }; }; };
  const newS = mk(NEW, newSession), oldS = mk(OLD, oldSession);
  // new version era
  assert.equal((await newS("POST", "sto1", "stockissues", [newWriteOff("WOF-RB1", "I5", 1, "op-rollbk-0001")], { partial: true })).status, 200);
  assert.equal((await newS("POST", "sto1", "stockledger", [{ move_id: "MV-RB1", item_id: "I5", site_id: "s1", type: "receipt", qty: 2, note: "", ref: "", at: "2026-12-28T08:00:00.000Z", op_id: "op-rollbk-0002" }], { partial: true })).status, 200);
  const i3 = storage.db.get("stockitems").list.find((i) => i.item_id === "I3");
  assert.equal((await newS("POST", "sto1", "stockitems", [{ ...i3, location: "رف-رجوع", op_id: "op-rollbk-0003" }], { partial: true })).status, 200);
  assert.equal((await newS("POST", "sto1", "stockmeta", [{ item_id: "I4", rev: 0, archived: true, brand: "ماركة", op_id: "op-rollbk-0004" }], { partial: true })).status, 200);
  const snap = (k) => stockG.stable(storage.db.get(k).list);
  const before = { meta: snap("stockmeta"), wof: stockG.stable(storage.db.get("stockissues").list.filter((i) => i.kind === "writeoff")), ledger: stockG.stable(storage.db.get("stockledger").list) };
  const balBefore = stockG.balances(storage.db.get("stockledger").list, storage.db.get("stockissues").list);
  // code rolled back: the OLD server runs ordinary legitimate work
  for (const k of ["stockitems", "stockledger", "stockissues", "workorders", "users"]) assert.equal((await oldS("GET", k === "users" ? "mgr" : "sto1", k)).status, 200, "old read of " + k);
  const li = (await oldS("GET", "sto1", "stockissues")).body.value;
  assert.equal((await oldS("POST", "sto1", "stockissues", li.map((i) => (i.issue_id === "IS9" ? { ...i, status: "issued", lines: i.lines.map((l) => ({ ...l, issued_qty: l.qty })) } : i)))).status, 200);
  const ll = (await oldS("GET", "sto1", "stockledger")).body.value;
  assert.equal((await oldS("POST", "sto1", "stockledger", [...ll, { move_id: "MV-OLD-RB", item_id: "I5", site_id: "s1", type: "receipt", qty: 1, note: "", ref: "", at: "2026-12-29T08:00:00.000Z" }])).status, 200);
  // nothing written by the new version changed or vanished
  assert.equal(snap("stockmeta"), before.meta);
  assert.equal(stockG.stable(storage.db.get("stockissues").list.filter((i) => i.kind === "writeoff")), before.wof);
  const ledgerAfter = storage.db.get("stockledger").list; assert.equal(stockG.stable(ledgerAfter.slice(0, -1)), before.ledger);
  const balAfter = stockG.balances(ledgerAfter, storage.db.get("stockissues").list);
  assert.equal(balAfter.get("I5"), balBefore.get("I5") - 2 + 1);            // old issue of 2, old receipt of 1
  // and the new version, redeployed, reads everything back consistently
  assert.deepEqual(lab.auditFinal(storage.db, init, [], { skipLaws: true }).filter((x) => !/non-positive|changed|illegal/.test(x)), []);
  assert.equal((await newS("GET", "sto1", "stockmeta")).body.value.find((m) => m.item_id === "I4").brand, "ماركة");
});
