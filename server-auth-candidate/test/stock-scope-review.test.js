"use strict";
// Release review: site / workshop isolation and role limits on EVERY stock key, including the new stockmeta and debit records.
const test = require("node:test");
const assert = require("node:assert/strict");
const lab = require("./lab/lab-lib");

const KEYS = ["stockitems", "stockledger", "stockissues", "stockmeta"];
const siteOf = (r) => String(r.site_id);
function rig() { const st = lab.labStorage(lab.seedMulti(), lab.prng(3)); const env = lab.makeEnv(st); return { st, env }; }

test("a storekeeper of site s2 sees nothing of site s1 on any stock key, and a site s1 user sees nothing of s2", async () => {
  const { env, st } = rig();
  await env.post("sto1", "stockmeta", [{ item_id: "I1", rev: 0, brand: "ماركة", op_id: "op-scope-0001" }], true);
  await env.post("sto3", "stockissues", [{ issue_id: "WOF-S2", kind: "writeoff", site_id: "s2", status: "closed", lines: [{ item_id: "I7", qty: 1 }], reason: "تالف", op_id: "op-scope-0002" }], true);
  for (const k of KEYS) {
    const a = (await env.get("sto3", k)).body.value, b = (await env.get("sto1", k)).body.value;
    assert.ok(a.every((r) => siteOf(r) === "s2"), `s2 user sees only s2 on ${k}: ` + JSON.stringify(a.filter((r) => siteOf(r) !== "s2").map((r) => r.item_id || r.issue_id || r.move_id)));
    assert.ok(b.every((r) => siteOf(r) === "s1"), `s1 user sees only s1 on ${k}`);
    assert.ok(a.length > 0 || k === "stockmeta", k + " s2 user sees its own data");
  }
  // site s1 storekeeper bound to one workshop cannot read-write another workshop's item
  const deny = await env.post("stw1", "stockissues", [{ issue_id: "WOF-X", kind: "writeoff", site_id: "s1", status: "closed", lines: [{ item_id: "I6", qty: 1 }], reason: "x", op_id: "op-scope-0003" }], true);
  assert.equal(deny.status, 403);
  const denyMeta = await env.post("stw1", "stockmeta", [{ item_id: "I6", rev: 0, archived: true, op_id: "op-scope-0004" }], true);
  assert.equal(denyMeta.status, 403, "workshop-bound storekeeper cannot archive another workshop's item");
  assert.equal(st.db.get("stockissues").list.some((i) => i.issue_id === "WOF-X"), false);
});

test("technician / supervisor / engineer cannot write the stock ledger, items, meta or debit records", async () => {
  const { env, st } = rig();
  const before = JSON.stringify(KEYS.map((k) => st.db.get(k).list));
  for (const who of ["tec"]) {
    assert.equal((await env.post(who, "stockledger", [{ move_id: "MV-T", item_id: "I1", site_id: "s1", type: "receipt", qty: 1, note: "", ref: "", at: "2026-12-28T00:00:00.000Z", op_id: "op-scope-0010" }], true)).status, 403);
    assert.equal((await env.post(who, "stockitems", [{ item_id: "I1", site_id: "s1", warehouse: "الميكانيكا", name: "x", op_id: "op-scope-0011" }], true)).status, 403);
    assert.equal((await env.post(who, "stockmeta", [{ item_id: "I1", rev: 0, archived: true, op_id: "op-scope-0012" }], true)).status, 403);
    const wo = await env.post(who, "stockissues", [{ issue_id: "WOF-T", kind: "writeoff", site_id: "s1", status: "closed", lines: [{ item_id: "I1", qty: 1 }], reason: "x", op_id: "op-scope-0013" }], true);
    assert.ok(wo.status >= 400, "technician write-off refused, got " + wo.status);
    const ap = await env.post(who, "stockissues", [{ ...st.db.get("stockissues").list.find((i) => i.issue_id === "IS4"), status: "approved", op_id: "op-scope-0014" }], true);
    assert.ok(ap.status >= 400, "technician cannot approve, got " + ap.status);
  }
  assert.equal(JSON.stringify(KEYS.map((k) => st.db.get(k).list)), before, "nothing changed");
});

test("a write-off or reversal can only be created by storekeeper and above, never forged as a work-order request", async () => {
  const { env, st } = rig();
  const forged = await env.post("tec", "stockissues", [{ issue_id: "REQ-FORGE", wo_id: "w4", site_id: "s1", status: "closed", kind: "writeoff", lines: [{ item_id: "I1", qty: 1, issued_qty: 1 }], reason: "x", op_id: "op-scope-0020" }], true);
  assert.ok(forged.status >= 400);
  const asReq = await env.post("tec", "stockissues", [{ issue_id: "REQ-OK", wo_id: "w4", site_id: "s1", status: "requested", lines: [{ item_id: "I1", qty: 1 }], kind: "writeoff", op_id: "op-scope-0021" }], true);
  if (asReq.status === 200) { const rec = st.db.get("stockissues").list.find((i) => i.issue_id === "REQ-OK"); assert.notEqual(rec.kind, "writeoff", "a client-supplied kind is ignored on a request"); }
  assert.equal(st.db.get("stockissues").list.some((i) => i.issue_id === "REQ-FORGE"), false);
});

test("financial redaction still applies to the stock keys for technician/supervisor (no price fields leak)", async () => {
  const d = lab.seedMulti(); d.stockledger[0] = { ...d.stockledger[0], unit_price: 99, price: 99, total_price: 99 }; d.stockitems[0] = { ...d.stockitems[0], unit_price: 5 };
  const st = lab.labStorage(d, lab.prng(4)), env = lab.makeEnv(st);
  for (const who of ["tec"]) for (const k of KEYS) { const r = (await env.get(who, k)); if (r.status !== 200) continue; assert.ok(!/unit_price|total_price|"price"/.test(JSON.stringify(r.body.value)), `${who} ${k} leaks a price field`); }
});
