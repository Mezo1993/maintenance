"use strict";
// Race lab, part 2: several warehouses/sites/storekeepers, conservation law, debit-record structure, and the OLD published server writing
// concurrently with the new one. Deterministic (fixed seeds). Synthetic data only.
const test = require("node:test");
const assert = require("node:assert/strict");
const lab = require("./lab/lab-lib");

const BASE = Object.keys(lab.CATALOGUE), MULTI = Object.keys(lab.MULTI).filter((n) => !n.startsWith("OLD_"));
const LEGACY = Object.keys(lab.MULTI).filter((n) => n.startsWith("OLD_"));
const NEW_ALL = [...BASE, ...MULTI];
const SEED0 = 20261229;

async function schedule(seed, names, { lossP = 0.08, preP = 0.04, mode = "partial" } = {}) {
  const rnd = lab.prng(seed);
  const init = lab.seedMulti();
  const storage = lab.labStorage(init, rnd, { lossP, preP });
  const env = lab.makeEnv(storage); env.mode = mode;
  const runs = names.map((name, i) => ({ name, op: `op-${seed}-${i}`, res: null }));
  await Promise.all(runs.map(async (r) => { r.res = await lab.runOp(env, r.name, r.op); }));
  const again = runs.filter((r) => r.res.ok && rnd() < 0.5);
  await Promise.all(again.map((r) => lab.runOp(env, r.name, r.op)));
  return { storage, init, runs, violations: lab.auditFinal(storage.db, init, runs) };
}
const outcome = (out, name) => out.runs.filter((r) => r.name === name).map((r) => (r.res.ok ? "ok" : r.res.error));

test("each multi-warehouse operation behaves as specified when alone (no vacuous lab)", async () => {
  for (const n of MULTI) {
    const out = await schedule(SEED0 + 1, [n], { lossP: 0, preP: 0 });
    assert.deepEqual(out.violations, [], n);
    if (lab.ALL[n].never) assert.equal(out.runs[0].res.ok, false, n + " must be rejected");
    else assert.equal(out.runs[0].res.ok, true, n + " must succeed alone: " + JSON.stringify(out.runs[0].res));
  }
  for (const n of LEGACY) { const out = await schedule(SEED0 + 2, [n], { lossP: 0, preP: 0 }); assert.deepEqual(out.violations, [], n); }
});

test("scope and capacity decisions are the right ones", async () => {
  const wh = await schedule(SEED0 + 3, ["M_DENY_WH"], { lossP: 0, preP: 0 }); assert.equal(wh.runs[0].res.error, "warehouse_scope_denied");
  const site = await schedule(SEED0 + 4, ["M_DENY_SITE"], { lossP: 0, preP: 0 }); assert.ok(["site_scope_denied", "unknown_item", "invalid_lines"].includes(site.runs[0].res.error), site.runs[0].res.error);
  const neg = await schedule(SEED0 + 5, ["M_DENY_NEG"], { lossP: 0, preP: 0 }); assert.equal(neg.runs[0].res.error, "negative_ledger_not_allowed");
  for (let s = 0; s < 30; s++) { // I5 has 6: two issues of 4 -> exactly one; I6 has 4: write-off 4 vs issue 3 -> exactly one
    const a = await schedule(SEED0 + 100 + s, ["M_ISS6", "M_ISS7"]); assert.equal(a.runs.filter((r) => r.res.ok).length, 1, JSON.stringify(a.runs.map((r) => r.res)));
    const b = await schedule(SEED0 + 200 + s, ["M_WO6", "M_ISS8"]); assert.equal(b.runs.filter((r) => r.res.ok).length, 1, JSON.stringify(b.runs.map((r) => r.res)));
    assert.deepEqual(a.violations.concat(b.violations), []);
  }
});

for (const MODE of ["partial", "full"]) test(`[${MODE}] every pair of operations on the multi-warehouse seed, 3 seeds each`, { timeout: 280000 }, async () => {
  let n = 0; const bad = [];
  for (let i = 0; i < NEW_ALL.length; i++) for (let j = i; j < NEW_ALL.length; j++) for (let s = 0; s < 3; s++) {
    const out = await schedule(SEED0 + 1000 + (i * 60 + j) * 10 + s, [NEW_ALL[i], NEW_ALL[j]], { mode: MODE }); n++;
    if (out.violations.length) bad.push({ pair: [NEW_ALL[i], NEW_ALL[j]], v: out.violations });
  }
  console.log(`multi pairs[${MODE}]: ${n} schedules`);
  assert.deepEqual(bad.slice(0, 3), []);
});

for (const MODE of ["partial", "full"]) test(`[${MODE}] 1000 random multi-warehouse schedules (lost replies, pre-commit failures, replays)`, { timeout: 290000 }, async () => {
  const bad = []; let ok = 0, rej = 0;
  for (let s = 0; s < 1000; s++) {
    const rnd = lab.prng((SEED0 + 5000 + s) ^ 0x9e3779b9); const k = 2 + Math.floor(rnd() * 5);
    const names = Array.from({ length: k }, () => NEW_ALL[Math.floor(rnd() * NEW_ALL.length)]);
    const out = await schedule(SEED0 + 5000 + s, names, { mode: MODE });
    ok += out.runs.filter((r) => r.res.ok).length; rej += out.runs.filter((r) => !r.res.ok).length;
    if (out.violations.length) bad.push({ s, names, v: out.violations });
  }
  console.log(`multi random[${MODE}]: ok=${ok} rejected=${rej}`);
  assert.deepEqual(bad.slice(0, 3), []);
});

for (const MODE of ["partial", "full"]) test(`[${MODE}] OLD published server writing concurrently with the new one: 1000 random schedules, all laws hold`, { timeout: 290000 }, async () => {
  const POOL = [...LEGACY, ...LEGACY, ...MULTI.filter((n) => !lab.ALL[n].never || true), "RCPT", "WO_A", "ISS1", "REV_RCPT"];
  const bad = []; let ok = 0, legacyApplied = 0;
  for (let s = 0; s < 1000; s++) {
    const rnd = lab.prng((SEED0 + 9000 + s) ^ 0x51ed270b); const k = 2 + Math.floor(rnd() * 5);
    const names = Array.from({ length: k }, () => POOL[Math.floor(rnd() * POOL.length)]);
    if (!names.some((n) => n.startsWith("OLD_"))) names[0] = LEGACY[s % LEGACY.length];
    const out = await schedule(SEED0 + 9000 + s, names, { mode: MODE });
    ok += out.runs.filter((r) => r.res.ok).length; legacyApplied += out.runs.filter((r) => r.name.startsWith("OLD_") && lab.wasApplied(out.storage.db, r.name, r.op)).length;
    if (out.violations.length) bad.push({ s, names, v: out.violations });
  }
  console.log(`old+new random[${MODE}]: ok=${ok}, legacy operations applied=${legacyApplied}`);
  assert.ok(legacyApplied > 200, "legacy writers must really take part");
  assert.deepEqual(bad.slice(0, 3), []);
});

test("KNOWN HAZARD stays visible: an OLD negative ledger adjustment is applied by the old server and flagged by the new audit", async () => {
  const init = lab.seedMulti(), storage = lab.labStorage(init, lab.prng(5)), env = lab.makeEnv(storage);
  const run = { name: "OLD_NEG", op: "op-oldneg-0001", res: await lab.runOp(env, "OLD_NEG", "op-oldneg-0001") };
  assert.equal(run.res.ok, true);
  const v = lab.auditFinal(storage.db, init, [run]);
  assert.ok(v.some((x) => /non-positive ledger line/.test(x)), JSON.stringify(v));
});

test("the laws are not vacuous: a deliberately wrong final state is reported", async () => {
  const init = lab.seedMulti(), storage = lab.labStorage(init, lab.prng(6)), env = lab.makeEnv(storage);
  const run = { name: "WO_A", op: "op-law-0001", res: await lab.runOp(env, "WO_A", "op-law-0001") };
  assert.deepEqual(lab.auditFinal(storage.db, init, [run]), []);
  const wof = storage.db.get("stockissues").list.find((i) => (i.ops || []).includes("op-law-0001"));
  wof.lines[0].qty = 3; wof.lines[0].issued_qty = 3; // a write-off that silently debited 3 instead of 4
  assert.ok(lab.auditFinal(storage.db, init, [run]).some((x) => /conservation broken I1/.test(x)));
  wof.lines[0].qty = 4; wof.lines[0].issued_qty = 4; wof.reason = "";
  assert.ok(lab.auditFinal(storage.db, init, [run]).some((x) => /without reason/.test(x)));
});
