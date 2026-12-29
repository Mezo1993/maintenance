"use strict";
// Phase 3 hardening: JSONB key order, resend after OLD-server writes (rev/ops dropped), archive-vs-request race.
const test = require("node:test");
const assert = require("node:assert/strict");
const lab = require("./lab/lab-lib");
const stock = require("../netlify/functions/lib/stock-guard");

// jsonb does not preserve key order: rebuild every object with keys sorted by (length, alphabetical) like PostgreSQL does
const jsonbOrder = (v) => Array.isArray(v) ? v.map(jsonbOrder) : (v && typeof v === "object") ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((k) => [k, jsonbOrder(v[k])])) : v;
function jsonbStorage(init) {
  const inner = lab.labStorage(init, lab.prng(11));
  return { ...inner, db: inner.db, stats: inner.stats, get: async (k) => { const r = await inner.get(k); return { ...r, list: jsonbOrder(r.list) }; }, put: (k, l, p) => inner.put(k, l, p) };
}
const wof = (id, op, qty = 1) => ({ issue_id: id, kind: "writeoff", wo_id: "", site_id: "s1", status: "closed", lines: [{ item_id: "I1", qty }], reason: "تالف", op_id: op });

test("resend of every kind of operation after a lost reply performs NO second write when the store reorders keys (jsonb)", async () => {
  const st = jsonbStorage(lab.seedMulti()), env = lab.makeEnv(st);
  const send = (who, key, val) => env.post(who, key, val, true);
  const first = await send("sto1", "stockissues", [wof("WOF-J1", "op-jsonb-0001", 2)]); assert.equal(first.status, 200);
  const rcpt = await send("sto1", "stockledger", [{ move_id: "MV-J1", item_id: "I1", site_id: "s1", type: "receipt", qty: 3, note: "", ref: "", at: "2026-12-28T08:00:00.000Z", op_id: "op-jsonb-0002" }]); assert.equal(rcpt.status, 200);
  const puts = st.stats.puts;
  const again1 = await send("sto1", "stockissues", [wof("WOF-J1b", "op-jsonb-0001", 2)]);        // same op, different generated id (a UI retry)
  const again2 = await send("sto1", "stockledger", [{ move_id: "MV-J1b", item_id: "I1", site_id: "s1", type: "receipt", qty: 3, note: "", ref: "", at: "2026-12-28T08:00:00.000Z", op_id: "op-jsonb-0002" }]);
  assert.equal(again1.status, 200); assert.equal(again1.body.duplicate, true);
  assert.equal(again2.status, 200); assert.equal(again2.body.duplicate, true);
  assert.equal(st.stats.puts, puts, "a duplicate must not rewrite the collection (it would bump updated_at and fail concurrent writers)");
  assert.equal(st.db.get("stockissues").list.filter((i) => i.kind === "writeoff" && (i.ops || []).includes("op-jsonb-0001")).length, 1);
  assert.equal(st.db.get("stockledger").list.filter((m) => m.op_id === "op-jsonb-0002" || (m.ops || []).includes("op-jsonb-0002")).length, 1);
});

test("stable() is key-order independent and handlers use it for the no-op test", () => {
  assert.equal(stock.stable({ b: 1, a: [{ y: 1, x: 2 }] }), stock.stable({ a: [{ x: 2, y: 1 }], b: 1 }));
  assert.notEqual(JSON.stringify({ b: 1, a: 2 }), JSON.stringify({ a: 2, b: 1 }));
});

test("OLD server rewrites an item (drops rev/ops), then the lost-reply resend of the earlier NEW edit arrives: must not overwrite the old server's edit", async () => {
  const init = lab.seedMulti(), st = lab.labStorage(init, lab.prng(21)), env = lab.makeEnv(st);
  const items = (await env.get("sto1", "stockitems")).body.value;
  const i3 = items.find((i) => i.item_id === "I3");
  // 1. NEW edit (rev 0 -> 1), reply is "lost"
  const edit1 = { ...i3, location: "رف-جديد", op_id: "op-item-edit-0001" };
  assert.equal((await env.post("sto1", "stockitems", [edit1], true)).status, 200);
  assert.equal(st.db.get("stockitems").list.find((i) => i.item_id === "I3").rev, 1);
  // 2. OLD server edit of the same item: whole list, rebuilds the item from a whitelist (no rev, no ops)
  const cur = (await env.oldGet("sto1", "stockitems")).body.value;
  assert.equal((await env.oldPost("sto1", "stockitems", cur.map((i) => (i.item_id === "I3" ? { ...i, location: "رف-قديم" } : i)))).status, 200);
  const afterOld = st.db.get("stockitems").list.find((i) => i.item_id === "I3");
  assert.equal(afterOld.location, "رف-قديم");
  console.log("after old write: rev=" + afterOld.rev + " ops=" + JSON.stringify(afterOld.ops));
  // 3. the NEW client resends the SAME edit (same op_id, same rev 0)
  const resend = await env.post("sto1", "stockitems", [{ ...i3, location: "رف-جديد", op_id: "op-item-edit-0001" }], true);
  const final = st.db.get("stockitems").list.find((i) => i.item_id === "I3");
  assert.ok(resend.status === 200 && resend.body.duplicate === true, "resend must be recognised as already applied: " + JSON.stringify(resend));
  assert.equal(final.location, "رف-قديم", "the old server's later edit must survive a replay");
});

test("OLD server creates nothing the new server cannot read, and a stale NEW client after an old write gets 409 (never silently overwrites)", async () => {
  const init = lab.seedMulti(), st = lab.labStorage(init, lab.prng(22)), env = lab.makeEnv(st);
  const i1 = (await env.get("sto1", "stockitems")).body.value.find((i) => i.item_id === "I2");
  assert.equal((await env.post("sto1", "stockitems", [{ ...i1, name: "N1", op_id: "op-item-edit-0002" }], true)).status, 200);   // rev 0->1
  assert.equal((await env.post("sto1", "stockitems", [{ ...i1, rev: 1, name: "N2", op_id: "op-item-edit-0003" }], true)).status, 200); // rev 1->2
  const cur = (await env.oldGet("sto1", "stockitems")).body.value;
  await env.oldPost("sto1", "stockitems", cur.map((i) => (i.item_id === "I2" ? { ...i, name: "قديم" } : i)));                         // old write: rev lost (0)
  const stale = await env.post("sto1", "stockitems", [{ ...i1, rev: 2, name: "N3", op_id: "op-item-edit-0004" }], true);               // client still holds rev 2
  assert.equal(stale.status, 409); assert.equal(stale.body.error, "stale_item_revision");
  assert.equal(st.db.get("stockitems").list.find((i) => i.item_id === "I2").name, "قديم");
});

// ---- archive vs. request race ----
const req = (id, op, item = "I1") => ({ issue_id: id, wo_id: "w4", site_id: "s1", status: "requested", lines: [{ item_id: item, qty: 1 }], note: "", op_id: op });

test("archive commits between the validation and the commit of a new request: the request is cancelled by the system, balances untouched", async () => {
  const init = lab.seedMulti(); let env, fired = false;
  const st = lab.labStorage(init, lab.prng(31), { beforePut: async (key) => {
    if (key !== "stockissues" || fired) return; fired = true;
    const a = await env.post("sto1", "stockmeta", [{ item_id: "I1", rev: 0, archived: true, op_id: "op-arch-0001" }], true); assert.equal(a.status, 200);
  } });
  env = lab.makeEnv(st);
  const before = stock.balances(st.db.get("stockledger").list, st.db.get("stockissues").list).get("I1");
  const notesBefore = st.db.get("notifications").list.length;
  const r = await env.post("tec", "stockissues", [req("REQ-RACE-1", "op-req-0001")], true);
  assert.equal(r.status, 409); assert.equal(r.body.error, "item_archived"); assert.equal(r.body.cancelled, true);
  const rec = st.db.get("stockissues").list.find((i) => i.issue_id === "REQ-RACE-1");
  assert.equal(rec.status, "cancelled"); assert.equal(rec.cancelled_by, "system"); assert.equal(rec.cancel_reason, "item_archived");
  assert.equal(stock.balances(st.db.get("stockledger").list, st.db.get("stockissues").list).get("I1"), before);
  assert.equal(st.db.get("notifications").list.filter((n) => JSON.stringify(n).includes("REQ-RACE-1")).length, 0, "nobody is notified about a request that was cancelled at once");
  assert.equal(notesBefore <= st.db.get("notifications").list.length, true);
  assert.equal(st.db.get("stockmeta").list.find((m) => m.item_id === "I1").archived, true);
  assert.deepEqual(lab.auditFinal(st.db, init, [], { skipLaws: false }), []);
});

test("archive AFTER a request was created is a legal order: the open request stays, balances untouched; a NEW request is refused", async () => {
  const init = lab.seedMulti(), st = lab.labStorage(init, lab.prng(32)), env = lab.makeEnv(st);
  assert.equal((await env.post("tec", "stockissues", [req("REQ-RACE-2", "op-req-0002")], true)).status, 200);
  assert.equal((await env.post("sto1", "stockmeta", [{ item_id: "I1", rev: 0, archived: true, op_id: "op-arch-0002" }], true)).status, 200);
  assert.equal(st.db.get("stockissues").list.find((i) => i.issue_id === "REQ-RACE-2").status, "requested");
  const r2 = await env.post("tec", "stockissues", [req("REQ-RACE-3", "op-req-0003")], true);
  assert.equal(r2.status, 400); assert.equal(r2.body.error, "invalid_lines");
});

test("random archive/request interleavings (300 seeds, lost replies): a request on an archived item never survives as 'requested' unless it was created before the archive", async () => {
  for (let s = 0; s < 300; s++) {
    const init = lab.seedMulti(), rnd = lab.prng(7000 + s), st = lab.labStorage(init, rnd, { lossP: 0.08, preP: 0.04 }), env = lab.makeEnv(st);
    const runs = [{ name: "REQ1", op: "op-rq-" + String(s).padStart(6, "0") }, { name: "ARCHIVE", op: "op-ar-" + String(s).padStart(6, "0") }, { name: "REQ1", op: "op-rq2-" + String(s).padStart(6, "0") }];
    await Promise.all(runs.map(async (r) => { r.res = await lab.runOp(env, r.name, r.op); }));
    assert.deepEqual(lab.auditFinal(st.db, init, runs), [], "seed " + s);
    const arch = st.db.get("stockmeta").list.find((m) => m.item_id === "I1");
    for (const i of st.db.get("stockissues").list) if ((i.ops || []).some((o) => o.startsWith("op-rq")) && arch && arch.archived) assert.ok(["requested", "cancelled"].includes(i.status));
  }
});

test("a failed item-op marker write is healed by the resend, so a later OLD-server rewrite cannot make the replay overwrite its edit", async () => {
  const st0 = lab.labStorage(lab.seedMulti(), lab.prng(41)), env0 = lab.makeEnv(st0);
  const i3 = (await env0.get("sto1", "stockitems")).body.value.find((i) => i.item_id === "I3");
  const edit = { ...i3, location: "رف-جديد", op_id: "op-item-heal-0001" };
  // every stockmeta write fails, so the marker cannot be stored on the first request
  const st2 = lab.labStorage(lab.seedMulti(), lab.prng(42), { beforePut: async (key) => { if (key === "stockmeta" && st2.fail) throw new Error("storage timeout"); } }); st2.fail = true;
  const env2 = lab.makeEnv(st2);
  assert.equal((await env2.post("sto1", "stockitems", [edit], true)).status, 200);
  assert.equal(st2.db.get("stockmeta").list.length, 0, "no marker could be written");
  st2.fail = false;                                                                  // storage recovers; the client resends (lost reply)
  const again = await env2.post("sto1", "stockitems", [edit], true);
  assert.equal(again.status, 200); assert.equal(again.body.duplicate, true);
  assert.ok((st2.db.get("stockmeta").list.find((m) => m.item_id === "I3") || {}).item_ops.includes("op-item-heal-0001"), "marker healed by the resend");
  const cur = (await env2.oldGet("sto1", "stockitems")).body.value;                   // the OLD server now rewrites the item (drops ops)
  await env2.oldPost("sto1", "stockitems", cur.map((i) => (i.item_id === "I3" ? { ...i, location: "رف-قديم" } : i)));
  const replay = await env2.post("sto1", "stockitems", [edit], true);
  assert.equal(replay.body.duplicate, true);
  assert.equal(st2.db.get("stockitems").list.find((i) => i.item_id === "I3").location, "رف-قديم");
});

test("service-key fence: SUPABASE_SERVICE_KEY_V2 wins when present, must be valid (no silent fallback), and the old variable still works alone", () => {
  const { resolveConfig } = require("../netlify/functions/lib/config");
  const base = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SESSION_SECRET: "s".repeat(48), ALLOWED_ORIGIN: "https://app.example" };
  assert.equal(resolveConfig({ ...base, SUPABASE_SERVICE_KEY: "a".repeat(30) }).serviceKey, "a".repeat(30));
  assert.equal(resolveConfig({ ...base, SUPABASE_SERVICE_KEY: "a".repeat(30), SUPABASE_SERVICE_KEY_V2: "b".repeat(30) }).serviceKey, "b".repeat(30));
  assert.equal(resolveConfig({ ...base, SUPABASE_SERVICE_KEY: "a".repeat(30), SUPABASE_SERVICE_KEY_V2: "short" }), null);
  assert.equal(resolveConfig({ ...base, SUPABASE_SERVICE_KEY: "a".repeat(30), SUPABASE_SERVICE_KEY_V2: "" }).serviceKey, "a".repeat(30));
  assert.equal(resolveConfig({ ...base, SUPABASE_URL: "https://ccypshhswmzsyevprzyt.supabase.co", SUPABASE_SERVICE_KEY_V2: "b".repeat(30) }), null, "test env still refuses the production URL");
});
