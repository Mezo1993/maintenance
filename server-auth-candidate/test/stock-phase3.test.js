"use strict";
// Phase 3 unit tests: monotonic CAS stamp, op_id idempotency, design A' (debits in stockissues, credit-only ledger), stockmeta.
const test = require("node:test");
const assert = require("node:assert/strict");
const lab = require("./lab/lab-lib");
const { createStorage, nextStamp } = require("../netlify/functions/lib/storage");
const stock = require("../netlify/functions/lib/stock-guard");

const mk = () => { const st = lab.labStorage(lab.seedData(), () => 0.3); const env = lab.makeEnv(st); return { st, env, db: st.db }; };
const L = (m, k) => m.db.get(k).list;
const issueRec = (id, extra) => ({ issue_id: id, site_id: "s1", status: "closed", kind: "writeoff", reason: "تالف", ...extra });

test("CAS stamp is strictly increasing even with a slow or skewed clock (no ABA)", () => {
  assert.ok(nextStamp("2026-12-28T08:00:00.500Z", Date.parse("2026-12-28T07:00:00Z")) > "2026-12-28T08:00:00.500Z");
  assert.equal(nextStamp("2026-12-28T08:00:00.500Z", Date.parse("2026-12-28T08:00:00.500Z")), "2026-12-28T08:00:00.501Z");
  assert.ok(Date.parse(nextStamp("2026-12-10T08:00:00.123456+00:00", 0)) > Date.parse("2026-12-10T08:00:00.123Z")); // microseconds from the database default
  assert.equal(nextStamp(null, 5), new Date(5).toISOString());
});
test("storage.put: a stale token never matches a later version, even when the app clock stands still", async () => {
  const row = { value: [], updated_at: "2026-12-28T08:00:00.000Z" };
  const request = async (host, path, method, headers, body) => {
    if (method === "GET") return { statusCode: 200, body: JSON.stringify([{ ...row }]) };
    const want = decodeURIComponent((path.match(/updated_at=eq\.([^&]+)/) || [])[1] || "");
    if (want && want !== row.updated_at) return { statusCode: 200, body: "[]" }; // 0 rows: CAS lost
    Object.assign(row, JSON.parse(body)); return { statusCode: 200, body: JSON.stringify([{ ...row }]) };
  };
  const s = createStorage({ host: "h", serviceKey: "k", request, clock: () => Date.parse("2026-12-28T08:00:00.000Z") }); // frozen, equal to the row's stamp
  const t0 = (await s.get("k")).updatedAt;
  assert.equal(await s.put("k", [1], t0), true);
  const t1 = (await s.get("k")).updatedAt;
  assert.ok(t1 > t0, "stamp must move forward");
  assert.equal(await s.put("k", [2], t0), false, "stale token must lose");
  assert.equal(await s.put("k", [3], t1), true);
  assert.deepEqual(row.value, [3]);
});

test("A': a negative ledger line is rejected; reductions are stockissues write-offs with a reason and an op_id", async () => {
  const m = mk();
  const bad = await m.env.post("sto1", "stockledger", [...L(m, "stockledger"), { move_id: "MV-X1", item_id: "I1", site_id: "s1", type: "adjust", qty: -1, note: "x" }]);
  assert.equal(bad.status, 400); assert.equal(bad.body.error, "negative_ledger_not_allowed");
  const zero = await m.env.post("sto1", "stockledger", [{ move_id: "MV-X2", item_id: "I1", site_id: "s1", type: "adjust", qty: 0, note: "x" }], true);
  assert.equal(zero.status, 400);
  assert.equal(L(m, "stockledger").length, 4);
  const noReason = await m.env.post("sto1", "stockissues", [issueRec("W-1", { reason: "", lines: [{ item_id: "I1", qty: 1 }], op_id: "op-aaaaaaaa1" })], true);
  assert.equal(noReason.body.error, "reason_required");
  const noOp = await m.env.post("sto1", "stockissues", [issueRec("W-1", { lines: [{ item_id: "I1", qty: 1 }] })], true);
  assert.equal(noOp.body.error, "op_id_required");
  const ok = await m.env.post("sto1", "stockissues", [issueRec("W-1", { lines: [{ item_id: "I1", qty: 2 }], op_id: "op-aaaaaaaa2" })], true);
  assert.equal(ok.status, 200);
  const rec = L(m, "stockissues").find((i) => i.issue_id === "W-1");
  assert.equal(rec.kind, "writeoff"); assert.equal(rec.status, "closed"); assert.equal(rec.lines[0].issued_qty, 2); assert.deepEqual(rec.ops, ["op-aaaaaaaa2"]);
  assert.equal(stock.balances(L(m, "stockledger"), L(m, "stockissues")).get("I1"), 3);
});
test("A': a write-off or reversal can never take the balance below zero", async () => {
  const m = mk();
  const over = await m.env.post("sto1", "stockissues", [issueRec("W-2", { lines: [{ item_id: "I1", qty: 6 }], op_id: "op-bbbbbbbb1" })], true);
  assert.equal(over.status, 409); assert.equal(over.body.error, "insufficient_stock");
  const two = await m.env.post("sto1", "stockissues", [issueRec("W-3", { lines: [{ item_id: "I1", qty: 3 }], op_id: "op-bbbbbbbb2" }), issueRec("W-4", { lines: [{ item_id: "I1", qty: 3 }], op_id: "op-bbbbbbbb3" })], true);
  assert.equal(two.status, 409, "two debits in ONE write are checked against a running balance"); // nothing from that write is applied
  assert.equal(L(m, "stockissues").length, 6);
  const rev = await m.env.post("sto1", "stockissues", [issueRec("R-1", { kind: "reversal", reverses_move_id: "MV-1", lines: [{ item_id: "I1", qty: 5 }], op_id: "op-bbbbbbbb4" })], true);
  assert.equal(rev.status, 200); // 5 - 5 = 0
  const rev2 = await m.env.post("sto1", "stockissues", [issueRec("R-2", { kind: "reversal", reverses_move_id: "MV-1", lines: [{ item_id: "I1", qty: 5 }], op_id: "op-bbbbbbbb5" })], true);
  assert.equal(rev2.status, 409); assert.equal(rev2.body.error, "already_reversed");
  const wrongQty = await m.env.post("sto1", "stockissues", [issueRec("R-3", { kind: "reversal", reverses_move_id: "MV-2", lines: [{ item_id: "I2", qty: 2 }], op_id: "op-bbbbbbbb6" })], true);
  assert.equal(wrongQty.body.error, "invalid_reversal_target");
  const reversalOfDebit = await m.env.post("sto1", "stockissues", [issueRec("R-4", { kind: "reversal", reverses_move_id: "MV-LEG", lines: [{ item_id: "I2", qty: 1 }], op_id: "op-bbbbbbbb7" })], true);
  assert.equal(reversalOfDebit.body.error, "invalid_reversal_target", "a debit can only be undone by a ledger credit");
});
test("A': credits that undo a write-off or a legacy negative line are ledger entries, exactly once and for the exact quantity", async () => {
  const m = mk();
  const base = { site_id: "s1", type: "reversal", note: "عكس", at: "2026-12-28T08:00:00.000Z" };
  assert.equal((await m.env.post("sto1", "stockledger", [{ ...base, move_id: "C-1", item_id: "I3", qty: 1, reverses_issue_id: "WOF1", op_id: "op-cccccccc1" }], true)).status, 200);
  assert.equal((await m.env.post("sto1", "stockledger", [{ ...base, move_id: "C-2", item_id: "I3", qty: 1, reverses_issue_id: "WOF1", op_id: "op-cccccccc2" }], true)).body.error, "already_reversed");
  assert.equal((await m.env.post("sto1", "stockledger", [{ ...base, move_id: "C-3", item_id: "I2", qty: 2, reverses_move_id: "MV-LEG", op_id: "op-cccccccc3" }], true)).body.error, "invalid_reversal_target");
  assert.equal((await m.env.post("sto1", "stockledger", [{ ...base, move_id: "C-4", item_id: "I2", qty: 1, reverses_move_id: "MV-LEG", op_id: "op-cccccccc4" }], true)).status, 200);
  assert.equal((await m.env.post("sto1", "stockledger", [{ ...base, move_id: "C-5", item_id: "I2", qty: 1, op_id: "op-cccccccc5" }], true)).body.error, "reversal_target_required");
  assert.equal((await m.env.post("sto1", "stockledger", [{ ...base, move_id: "C-6", item_id: "I1", qty: 1, reverses_move_id: "MV-1", op_id: "op-cccccccc6" }], true)).body.error, "invalid_reversal_target", "cannot 'reverse' a credit with a credit");
  const hist = L(m, "stockledger").slice(0, 4); assert.deepEqual(hist, lab.seedData().stockledger, "historical lines are untouched");
});
test("the ledger stays append-only: editing a historical line is refused", async () => {
  const m = mk(); const led = L(m, "stockledger");
  const r = await m.env.post("sto1", "stockledger", [{ ...led[0], qty: 99 }], true);
  assert.equal(r.status, 403); assert.equal(r.body.error, "ledger_is_append_only");
});

test("op_id: the same operation sent twice is applied once (lost reply), for ledger, issues, transitions and items", async () => {
  const m = mk();
  const rcpt = { move_id: "MV-R1", item_id: "I1", site_id: "s1", type: "receipt", qty: 2, at: "2026-12-28T08:00:00.000Z", op_id: "op-dddddddd1" };
  assert.equal((await m.env.post("sto1", "stockledger", [rcpt], true)).status, 200);
  const again = await m.env.post("sto1", "stockledger", [{ ...rcpt, move_id: "MV-R2" }], true); // a new click: new move_id, same op
  assert.equal(again.status, 200); assert.equal(again.body.duplicate, true);
  assert.equal(L(m, "stockledger").length, 5);
  const ap = { ...L(m, "stockissues").find((i) => i.issue_id === "IS4"), status: "approved", op_id: "op-dddddddd2" };
  assert.equal((await m.env.post("eng", "stockissues", [ap], true)).status, 200);
  const ap2 = await m.env.post("eng", "stockissues", [ap], true);
  assert.equal(ap2.status, 200); assert.equal(ap2.body.duplicate, true);
  const is4 = L(m, "stockissues").find((i) => i.issue_id === "IS4"); assert.equal(is4.status, "approved"); assert.deepEqual(is4.ops, ["op-dddddddd2"]);
  const it = { ...L(m, "stockitems")[0], location: "رف 1", op_id: "op-dddddddd3" };
  assert.equal((await m.env.post("sto1", "stockitems", [it], true)).status, 200);
  const it2 = await m.env.post("sto1", "stockitems", [it], true); // retry carries the OLD rev but the same op: success, not a stale-revision error
  assert.equal(it2.status, 200); assert.equal(it2.body.duplicate, true);
  assert.equal(L(m, "stockitems")[0].rev, 1);
  const notes = L(m, "notifications").length; await m.env.post("eng", "stockissues", [ap], true); assert.equal(L(m, "notifications").length, notes, "a duplicate sends no second notification");
});
test("op_id: a different operation that reuses nothing is NOT mistaken for a duplicate", async () => {
  const m = mk();
  const mkR = (id, op) => ({ move_id: id, item_id: "I1", site_id: "s1", type: "receipt", qty: 1, at: "2026-12-28T08:00:00.000Z", op_id: op });
  await m.env.post("sto1", "stockledger", [mkR("A-1", "op-eeeeeeee1")], true);
  await m.env.post("sto1", "stockledger", [mkR("A-2", "op-eeeeeeee2")], true);
  assert.equal(L(m, "stockledger").length, 6);
});

test("stockitems: concurrent edits of one item serialize by revision; the loser never overwrites", async () => {
  const m = mk(); const base = L(m, "stockitems")[0];
  assert.equal((await m.env.post("sto1", "stockitems", [{ ...base, name: "الأول", op_id: "op-ffffffff1" }], true)).status, 200);
  const stale = await m.env.post("sto2", "stockitems", [{ ...base, location: "رف", op_id: "op-ffffffff2" }], true); // still holds rev 0
  assert.equal(stale.status, 409); assert.equal(stale.body.error, "stale_item_revision");
  const cur = L(m, "stockitems")[0]; assert.equal(cur.name, "الأول"); assert.equal(cur.location, ""); assert.equal(cur.rev, 1);
  assert.equal((await m.env.post("sto2", "stockitems", [{ ...cur, location: "رف", op_id: "op-ffffffff2" }], true)).status, 200);
  assert.deepEqual([L(m, "stockitems")[0].name, L(m, "stockitems")[0].location, L(m, "stockitems")[0].rev], ["الأول", "رف", 2]);
});

test("stockmeta: archive / unarchive / delete, audit trail, revision conflicts, idempotency, roles", async () => {
  const m = mk();
  const send = (who, rec) => m.env.post(who, "stockmeta", [rec], true);
  assert.equal((await send("tec", { item_id: "I1", archived: true, op_id: "op-gggggggg0" })).status, 403);
  assert.equal((await send("sto1", { item_id: "I1", archived: true })).body.error, "op_id_required");
  assert.equal((await send("sto1", { item_id: "NOPE", archived: true, op_id: "op-gggggggg1" })).body.error, "unknown_item");
  assert.equal((await send("sto1", { item_id: "I1", archived: true, op_id: "op-gggggggg2" })).status, 200);
  let meta = L(m, "stockmeta")[0];
  assert.equal(meta.archived, true); assert.equal(meta.rev, 1); assert.equal(meta.edits.length, 1); assert.equal(meta.state_changed_by, "sto1");
  assert.equal((await send("sto1", { item_id: "I1", archived: true, op_id: "op-gggggggg2" })).body.duplicate, true);
  assert.equal((await send("sto2", { item_id: "I1", archived: false, rev: 0, op_id: "op-gggggggg3" })).body.error, "stale_item_revision");
  assert.equal((await send("sto2", { item_id: "I1", archived: false, rev: 1, op_id: "op-gggggggg3" })).status, 200);
  meta = L(m, "stockmeta")[0]; assert.equal(meta.archived, false); assert.equal(meta.rev, 2); assert.deepEqual(meta.edits.map((e) => e.rev), [1, 2]);
  // new descriptive fields live here, validated
  assert.equal((await send("sto1", { item_id: "I1", rev: 2, brand: "ب".repeat(500), alt_part_nos: ["A-1", "A-1", "B-2"], op_id: "op-gggggggg4" })).status, 200);
  meta = L(m, "stockmeta")[0]; assert.equal(meta.brand.length, 80); assert.deepEqual(meta.alt_part_nos, ["A-1", "B-2"]);
  assert.equal((await send("sto1", { item_id: "I1", rev: 3, alt_part_nos: "x", op_id: "op-gggggggg5" })).body.error, "invalid_alt_part_nos");
  // delete: an item with movement is converted to archive, a clean item is flagged deleted and stays in the list
  const d1 = await send("sto1", { item_id: "I1", rev: 3, deleted: true, op_id: "op-gggggggg6" });
  assert.equal(d1.status, 200); assert.deepEqual(d1.body.converted_to_archive, ["I1"]);
  meta = L(m, "stockmeta").find((x) => x.item_id === "I1"); assert.equal(meta.deleted, false); assert.equal(meta.archived, true);
  const d4 = await send("sto1", { item_id: "I4", deleted: true, op_id: "op-gggggggg7" });
  assert.equal(d4.status, 200); assert.equal(d4.body.converted_to_archive, undefined);
  assert.equal(L(m, "stockmeta").find((x) => x.item_id === "I4").deleted, true);
  assert.equal(L(m, "stockitems").length, 4, "items are never physically removed");
  assert.equal((await send("sto1", { item_id: "I4", rev: 1, deleted: false, op_id: "op-gggggggg8" })).body.error, "deleted_is_final");
  // derived effective state
  const st = (id) => stock.effectiveState(L(m, "stockitems").find((i) => i.item_id === id), L(m, "stockmeta"), L(m, "stockledger"), L(m, "stockissues"));
  assert.deepEqual([st("I1"), st("I2"), st("I4")], ["archived", "active", "deleted"]);
  await m.env.post("sto1", "stockledger", [{ move_id: "MV-N4", item_id: "I4", site_id: "s1", type: "receipt", qty: 1, at: "2026-12-28T08:00:00.000Z", op_id: "op-gggggggg9" }], true);
  assert.equal(st("I4"), "archived", "a movement that arrives after the delete flag turns the item into an archived one — nothing is lost");
});
test("an archived item: old clients cannot re-activate it; new requests are refused; an already approved request can still be issued", async () => {
  const m = mk();
  await m.env.post("sto1", "stockmeta", [{ item_id: "I1", archived: true, op_id: "op-hhhhhhhh1" }], true);
  const it = { ...L(m, "stockitems")[0], active: true, op_id: "op-hhhhhhhh2" }; // an old UI always sends active:true
  assert.equal((await m.env.post("sto1", "stockitems", [it], true)).status, 200);
  assert.equal(L(m, "stockitems")[0].active, false, "stays inactive");
  const req = await m.env.post("tec", "stockissues", [{ issue_id: "ISS-N", wo_id: "w4", site_id: "s1", status: "requested", lines: [{ item_id: "I1", qty: 1 }], op_id: "op-hhhhhhhh3" }], true);
  assert.equal(req.status, 400); assert.equal(req.body.error, "invalid_lines");
  const is1 = { ...L(m, "stockissues").find((i) => i.issue_id === "IS1"), status: "issued", lines: [{ item_id: "I1", qty: 2, issued_qty: 2, returned_qty: 0 }], op_id: "op-hhhhhhhh4" };
  assert.equal((await m.env.post("sto1", "stockissues", [is1], true)).status, 200);
});
test("write-off / reversal records raise no work-order notification and are final", async () => {
  const m = mk();
  await m.env.post("sto1", "stockissues", [issueRec("W-9", { lines: [{ item_id: "I1", qty: 1 }], op_id: "op-iiiiiiii1" })], true);
  assert.equal(L(m, "notifications").filter((n) => /طلب صرف/.test(n.title)).length, 0);
  const edited = { ...L(m, "stockissues").find((i) => i.issue_id === "W-9"), status: "cancelled", op_id: "op-iiiiiiii2" };
  assert.equal((await m.env.post("sto1", "stockissues", [edited], true)).status, 403);
});
test("a technician cannot create write-offs or ledger lines; unchanged records in a full-list write are ignored", async () => {
  const m = mk();
  assert.equal((await m.env.post("tec", "stockissues", [issueRec("W-7", { lines: [{ item_id: "I1", qty: 1 }], op_id: "op-jjjjjjjj1" })], true)).status, 403);
  assert.equal((await m.env.post("tec", "stockledger", [{ move_id: "Z", item_id: "I1", site_id: "s1", type: "receipt", qty: 1, op_id: "op-jjjjjjjj2" }], true)).status, 403);
  const full = await m.env.post("sto1", "stockissues", [...L(m, "stockissues"), issueRec("W-8", { lines: [{ item_id: "I1", qty: 1 }], op_id: "op-jjjjjjjj3" })], false);
  assert.equal(full.status, 200);
});
test("old-protocol full-list writes still refuse deletion; the partial protocol never deletes either", async () => {
  const m = mk();
  const missing = L(m, "stockissues").slice(1);
  assert.equal((await m.env.post("sto1", "stockissues", missing, false)).body.error, "delete_not_allowed");
  assert.equal((await m.env.post("sto1", "stockissues", missing, true)).status, 200);
  assert.equal(L(m, "stockissues").length, 6, "omitted records are kept");
});


test("owner statistics warn about a negative ledger line / negative balance and stay quiet on clean data (counts only, no record content)", async () => {
  const { ownerStats } = require("../netlify/functions/lib/owner-stats");
  const lab = require("./lab/lab-lib");
  const clean = lab.seedMulti(); clean.stockledger = clean.stockledger.map((m) => (m.move_id === "MV-LEG" ? { ...m, qty: 1 } : m)); // no negative line
  const mk = (d) => lab.labStorage(d, lab.prng(1));
  const st = (d) => { const s = mk(d); return { get: s.get, put: s.put, listKeys: async () => [] }; };
  const ok = await ownerStats(st(clean), Date.now());
  assert.deepEqual(ok.stock_integrity, { negative_ledger_lines: 0, negative_balances: 0 });
  assert.ok(!ok.warnings.some((w) => /سلامة المخزون/.test(w.text)));
  const bad = lab.seedMulti(); bad.stockledger.push({ move_id: "MV-BAD", item_id: "I1", site_id: "s1", type: "adjust", qty: -9, note: "x", at: "2026-12-05T00:00:00.000Z" });
  const r = await ownerStats(st(bad), Date.now());
  assert.equal(r.stock_integrity.negative_balances, 1); assert.equal(r.stock_integrity.negative_ledger_lines, 2); // legacy MV-LEG + MV-BAD
  assert.ok(r.warnings.some((w) => w.level === "high" && /سلامة المخزون/.test(w.text)));
  assert.ok(!JSON.stringify(r).includes("MV-BAD"), "counts only");
});
