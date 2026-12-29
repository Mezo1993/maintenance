"use strict";
// Phase 3 race lab: all operation pairs + 1000 random schedules with a fixed seed. Deterministic and reproducible.
const test = require("node:test");
const assert = require("node:assert/strict");
const lab = require("./lab/lab-lib");

const NAMES = Object.keys(lab.CATALOGUE);
const SEED0 = 20261228;

async function schedule(seed, names, { lossP = 0.08, preP = 0.04, replay = true, mode = "partial" } = {}) {
  const rnd = lab.prng(seed);
  const init = lab.seedData();
  const storage = lab.labStorage(init, rnd, { lossP, preP });
  const env = lab.makeEnv(storage); env.mode = mode;
  const runs = names.map((name, i) => ({ name, op: `op-${seed}-${i}`, res: null }));
  await Promise.all(runs.map(async (r) => { r.res = await lab.runOp(env, r.name, r.op); }));
  // lost-reply replay: the client re-sends an operation it already completed (same op_id) — must not apply twice
  if (replay) {
    const again = runs.filter((r) => r.res.ok && rnd() < 0.5);
    await Promise.all(again.map((r) => lab.runOp(env, r.name, r.op)));
  }
  return { storage, init, runs, violations: lab.auditFinal(storage.db, init, runs) };
}

for (const MODE of ["partial", "full"]) test(`[${MODE}] every unordered pair of operations (incl. each operation against itself), 4 seeds each, no violation`, { timeout: 280000 }, async () => {
  let n = 0; const bad = []; let applied = 0;
  for (let i = 0; i < NAMES.length; i++) for (let j = i; j < NAMES.length; j++) for (let s = 0; s < 4; s++) {
    const seed = SEED0 + 100000 + (i * 40 + j) * 10 + s;
    const out = await schedule(seed, [NAMES[i], NAMES[j]], { mode: MODE });
    n++; applied += out.runs.filter((r) => r.res.ok).length;
    if (out.violations.length) bad.push({ seed, pair: [NAMES[i], NAMES[j]], v: out.violations });
  }
  console.log(`pairs[${MODE}]: ${n} schedules, ${applied} successful operations`);
  assert.deepEqual(bad.slice(0, 3), [], `${bad.length} violating schedules`);
});

for (const MODE of ["partial", "full"]) test(`[${MODE}] 1000 random schedules (2-6 concurrent operations, lost replies, replays), fixed seeds, no violation`, { timeout: 290000 }, async () => {
  const stats = { n: 0, ok: 0, rejected: 0, lost: 0, pre: 0, casFail: 0 }; const bad = [];
  for (let s = 0; s < 1000; s++) {
    const seed = SEED0 + s;
    const rnd = lab.prng(seed ^ 0x9e3779b9);
    const k = 2 + Math.floor(rnd() * 5);
    const names = Array.from({ length: k }, () => NAMES[Math.floor(rnd() * NAMES.length)]);
    const out = await schedule(seed, names, { mode: MODE });
    stats.n++; stats.ok += out.runs.filter((r) => r.res.ok).length; stats.rejected += out.runs.filter((r) => !r.res.ok).length;
    stats.lost += out.storage.stats.lost; stats.pre += out.storage.stats.pre; stats.casFail += out.storage.stats.casFail;
    if (out.violations.length) bad.push({ seed, names, v: out.violations });
  }
  console.log(`random[${MODE}]: ` + JSON.stringify(stats));
  assert.deepEqual(bad.slice(0, 3), [], `${bad.length} violating schedules`);
});

test("determinism: the same seed produces byte-identical final data", async () => {
  const names = ["WO_A", "ISS1", "ISS2", "RCPT", "EDIT_NAME", "ARCHIVE"];
  const a = await schedule(777001, names), b = await schedule(777001, names);
  const dump = (o) => JSON.stringify([...o.storage.db.entries()]).replace(/"note_id":"N-[0-9A-F]+"/g, '"note_id":"N"'); // notification ids are random by design
  assert.equal(dump(a), dump(b));
});

test("capacity conflicts are resolved safely: three issues of 2 against a balance of 5 -> at most two succeed", async () => {
  for (let s = 0; s < 40; s++) {
    const out = await schedule(500000 + s, ["ISS1", "ISS2", "ISS3"], { replay: false });
    assert.deepEqual(out.violations, []);
    const issued = out.storage.db.get("stockissues").list.filter((i) => ["IS1", "IS2", "IS3"].includes(i.issue_id) && i.status === "issued").length;
    assert.ok(issued <= 2, "issued " + issued);
  }
});

test("a negative ledger line is rejected under every interleaving", async () => {
  for (let s = 0; s < 30; s++) {
    const out = await schedule(600000 + s, ["ADJ_NEG", "ADJ_POS", "RCPT", "WO_A"]);
    assert.deepEqual(out.violations, []);
    const neg = out.runs.find((r) => r.name === "ADJ_NEG");
    assert.equal(neg.res.ok, false); assert.equal(neg.res.error, "negative_ledger_not_allowed");
    assert.ok(out.storage.db.get("stockledger").list.slice(4).every((m) => m.qty > 0));
  }
});

test("sanity: every operation in the catalogue succeeds when run alone (the lab is not vacuous); only the forbidden one is rejected", async () => {
  for (const name of NAMES) {
    const out = await schedule(900000 + NAMES.indexOf(name), [name], { lossP: 0, preP: 0, replay: false });
    const r = out.runs[0];
    if (lab.CATALOGUE[name].never) assert.equal(r.res.ok, false, name);
    else assert.equal(r.res.ok, true, name + " -> " + JSON.stringify(r.res));
    assert.deepEqual(out.violations, [], name);
  }
});
test("sanity: the interesting conflicts really occur (both outcomes are seen for contended pairs)", async () => {
  const seen = {};
  for (const [a, b] of [["WO_A", "ISS1"], ["WO_A", "WO_B"], ["REV_RCPT", "ISS1"], ["ISS2", "CANCEL2"], ["EDIT_NAME", "EDIT_NAME"]]) {
    for (let s = 0; s < 40; s++) {
      const out = await schedule(950000 + s, [a, b], { lossP: 0, preP: 0, replay: false });
      const k = a + "+" + b + ": " + out.runs.map((r) => (r.res.ok ? "ok" : r.res.error)).join("/");
      seen[k] = (seen[k] || 0) + 1;
    }
  }
  console.log(JSON.stringify(seen, null, 1));
  for (const pair of ["WO_A+ISS1", "WO_A+WO_B", "REV_RCPT+ISS1"]) assert.ok(Object.keys(seen).some((k) => k.startsWith(pair) && k.includes("insufficient_stock")), pair + " never conflicted");
});
