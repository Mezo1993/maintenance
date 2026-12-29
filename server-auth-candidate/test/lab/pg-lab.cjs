"use strict";
// Local PostgreSQL 16 lab (throwaway cluster on a unix socket, synthetic data only, no Supabase/Netlify).
// Proves SQL-level atomicity of the compare-and-set used by storage.js and runs the real storage.js + handlers + race lab operations
// against a real database through a PostgREST-shaped request shim. It does NOT prove PostgREST/Supabase behaviour.
const lab = require("./lab-lib");
const { createStorage, nextStamp } = require("../../netlify/functions/lib/storage");
const { sql, lit, pgRequest, calls } = require("./pg-shim.cjs");
const results = { started: new Date().toISOString(), pg: null, tests: [] };
const rec = (name, ok, detail) => { results.tests.push({ name, ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + " — " + JSON.stringify(detail)); };

async function reset(seed) {
  await sql("truncate app_storage;");
  for (const [k, v] of Object.entries(seed)) await sql(`insert into app_storage(key,value) values (${lit(k)}, ${lit(JSON.stringify(v))}::jsonb);`);
}
async function snapshot() {
  const rows = JSON.parse(await sql("select coalesce(json_agg(json_build_object('key',key,'value',value)),'[]'::json) from app_storage;"));
  return new Map(rows.map((r) => [r.key, { list: r.value }]));
}

(async () => {
  results.pg = await sql("select version();");
  await sql("drop trigger if exists app_storage_guard_negative_ledger on public.app_storage;"); // a previous aborted run may have left the fence installed
  // ---- T1: N concurrent writers, same token, real concurrent connections: exactly one winner per round ----
  {
    let bad = 0, rounds = 30, N = 12;
    for (let r = 0; r < rounds; r++) {
      await sql(`truncate app_storage; insert into app_storage(key,value) values ('k','[]');`);
      const tok = await sql("select to_jsonb(updated_at) #>> '{}' from app_storage where key='k';");
      const outs = await Promise.all(Array.from({ length: N }, (_, i) => sql(`update app_storage set value='[${i}]'::jsonb, updated_at=${lit(nextStamp(tok, Date.now()))}::timestamptz where key='k' and updated_at=${lit(tok)}::timestamptz returning 1;`)));
      const winners = outs.filter((o) => o === "1").length; if (winners !== 1) bad++;
    }
    rec("T1 same token, 12 concurrent connections x 30 rounds: exactly one winner each round", bad === 0, { rounds, writers: N, roundsWithNotExactlyOneWinner: bad });
  }
  // ---- T2: ABA / stale token with microsecond default stamp and nextStamp (slow clock) ----
  {
    await sql(`truncate app_storage; insert into app_storage(key,value) values ('k','[]');`);
    const t0 = await sql("select to_jsonb(updated_at) #>> '{}' from app_storage where key='k';");
    const t1 = nextStamp(t0, 0);       // clock far in the past: must still move forward
    const a = await sql(`update app_storage set value='[1]', updated_at=${lit(t1)}::timestamptz where key='k' and updated_at=${lit(t0)}::timestamptz returning 1;`);
    const stale = await sql(`update app_storage set value='[2]', updated_at=${lit(nextStamp(t0, 0))}::timestamptz where key='k' and updated_at=${lit(t0)}::timestamptz returning 1;`);
    const t2 = nextStamp(t1, 0);
    const b = await sql(`update app_storage set value='[3]', updated_at=${lit(t2)}::timestamptz where key='k' and updated_at=${lit(t1)}::timestamptz returning 1;`);
    const stale2 = await sql(`update app_storage set value='[4]', updated_at=${lit(nextStamp(t0, 0))}::timestamptz where key='k' and updated_at=${lit(t0)}::timestamptz returning 1;`);
    const v = await sql("select value from app_storage where key='k';");
    rec("T2 stale token (incl. ABA with a slow clock) never matches a later version", a === "1" && stale === "" && b === "1" && stale2 === "" && v === "[3]", { first: a, stale, second: b, stale2, final: v, stamps: [t0, t1, t2] });
  }
  // ---- T3: real storage.js (createStorage) over PostgreSQL: 10 concurrent put() with same token -> 1 true, 9 false ----
  {
    await sql(`truncate app_storage; insert into app_storage(key,value) values ('k','[]');`);
    const st = createStorage({ host: "x", serviceKey: "x", request: pgRequest(null) });
    const { updatedAt } = await st.get("k");
    const outs = await Promise.all(Array.from({ length: 10 }, (_, i) => st.put("k", [{ i }], updatedAt)));
    const fin = await st.get("k");
    rec("T3 real storage.js: 10 concurrent put() with one token -> exactly one true; 0-row PATCH reads as false", outs.filter(Boolean).length === 1 && fin.list.length === 1, { trues: outs.filter(Boolean).length, final: fin.list, tokenAdvanced: fin.updatedAt !== updatedAt });
  }
  // ---- T4: real handlers + storage.js + race-lab operations against real PostgreSQL (fixed seeds, lost replies / pre-commit failures) ----
  {
    const NAMES = Object.keys(lab.CATALOGUE); const SEED0 = 20261228; const SCHED = +(process.env.PGLAB_SCHEDULES || 60);
    let bad = [], okOps = 0, rej = 0, stats = { lost: 0, pre: 0 };
    for (let s = 0; s < SCHED; s++) {
      const seed = SEED0 + 500000 + s; const rnd = lab.prng(seed ^ 0x9e3779b9); const k = 2 + Math.floor(rnd() * 4);
      const names = s < 4 ? ["ISS1", "ISS2", "ISS3", "WO_A"].slice(0, 2 + s % 3) : Array.from({ length: k }, () => NAMES[Math.floor(rnd() * NAMES.length)]);
      await reset(lab.seedData()); const init = Object.fromEntries([...(await snapshot())].map(([k, v]) => [k, v.list])); // baseline read back from PG (jsonb normalises key order)
      const fr = lab.prng(seed);
      const faults = { pre: () => fr() < 0.04 && (stats.pre++, true), lost: () => fr() < 0.08 && (stats.lost++, true) };
      const env = lab.makeEnv(createStorage({ host: "x", serviceKey: "x", request: pgRequest(faults) })); env.mode = "partial";
      const runs = names.map((name, i) => ({ name, op: `op-${seed}-${i}`, res: null }));
      await Promise.all(runs.map(async (r) => { r.res = await lab.runOp(env, r.name, r.op); }));
      const again = runs.filter((r) => r.res.ok && fr() < 0.5);
      await Promise.all(again.map((r) => lab.runOp(env, r.name, r.op)));
      okOps += runs.filter((r) => r.res.ok).length; rej += runs.filter((r) => !r.res.ok).length;
      const v = lab.auditFinal(await snapshot(), init, runs);
      if (v.length) bad.push({ seed, names, v });
    }
    rec(`T4 real handlers+storage.js on real PostgreSQL, ${SCHED} concurrent schedules with lost replies/pre-commit failures/replays: audit invariants hold`, bad.length === 0, { schedules: SCHED, successfulOps: okOps, rejectedOps: rej, injected: stats, violations: bad.slice(0, 2) });
  }

  // ---- T5: the proposed negative-ledger fence (docs/runbooks/sql-proposed) installed on the LOCAL throwaway database only ----
  {
    const fs = require("fs"), path = require("path");
    const DIR = path.resolve(__dirname, "../../../docs/runbooks/sql-proposed");
    const UP = fs.readFileSync(DIR + "/negative_ledger_guard.up.sql", "utf8"), DOWN = fs.readFileSync(DIR + "/negative_ledger_guard.down.sql", "utf8");
    await sql(DOWN);                                                 // clean start even after an aborted earlier run
    await reset(lab.seedMulti());                                    // legacy negative line MV-LEG is already stored BEFORE the fence exists
    await sql(UP);
    const st = createStorage({ host: "x", serviceKey: "x", request: pgRequest(null) });
    const env = lab.makeEnv(st);
    const ledger = async () => (await st.get("stockledger")).list;
    const n0 = (await ledger()).length;
    const a = await lab.runOp(env, "OLD_RCPT", "op-fence-0001");                     // OLD server, positive receipt: must still work
    const b = await lab.runOp(env, "OLD_NEG", "op-fence-0002", 1);                    // OLD server, negative adjust: must be refused by the database
    const afterNeg = await ledger();
    const c = await lab.runOp(env, "RCPT", "op-fence-0003");                          // NEW server receipt: unaffected
    const d = await lab.runOp(env, "REV_LEG", "op-fence-0004");                       // NEW server credit that reverses the legacy negative line: unaffected
    const fin = await ledger();
    const legacyKept = fin.some((m) => m.move_id === "MV-LEG" && m.qty === -1);
    let direct = ""; try { await sql(`update app_storage set value = value || '[{"move_id":"X-NEG","item_id":"I1","qty":-2,"type":"adjust"}]'::jsonb where key='stockledger';`); } catch (e) { direct = /negative_ledger_not_allowed|23514/.test(String(e.message)) ? "rejected" : String(e.message).slice(0, 80); }
    let ins = ""; try { await sql(`insert into app_storage(key,value) values ('stockledger_copy','[]');`); await sql(`update app_storage set key=key where key='stockledger_copy';`); ins = "other key unaffected"; } catch (e) { ins = "unexpected"; }
    await sql(`update app_storage set value = '[{"move_id":"Z","qty":-5}]'::jsonb where key='stockledger_copy';`);   // another key with a negative qty is not the fence's business
    const other = (await sql(`select value->0->>'qty' from app_storage where key='stockledger_copy';`)) === "-5";
    // concurrency with the trigger in place: still exactly one winner per token
    await sql(`truncate app_storage; insert into app_storage(key,value) values ('stockledger','[]');`);
    const tok = await sql("select to_jsonb(updated_at) #>> '{}' from app_storage where key='stockledger';");
    const outs = await Promise.all(Array.from({ length: 12 }, (_, i) => sql(`update app_storage set value='[{"move_id":"C${i}","qty":${i + 1}}]'::jsonb, updated_at=${lit(nextStamp(tok, Date.now()))}::timestamptz where key='stockledger' and updated_at=${lit(tok)}::timestamptz returning 1;`)));
    await sql(DOWN); await reset(lab.seedMulti());                                   // rollback script: afterwards the old negative write succeeds again (proves it only removed the fence)
    const e2 = lab.makeEnv(createStorage({ host: "x", serviceKey: "x", request: pgRequest(null) }));
    const afterDown = await lab.runOp(e2, "OLD_NEG", "op-fence-0005");
    const triggers = await sql("select count(*) from pg_trigger where tgname='app_storage_guard_negative_ledger';");
    rec("T5 negative-ledger fence (local DB): old positive write ok, old negative write refused, new server unaffected, legacy line kept, rollback restores previous behaviour",
      a.ok && !b.ok && afterNeg.length === n0 + 1 && c.ok && d.ok && legacyKept && direct === "rejected" && other && outs.filter((o) => o === "1").length === 1 && afterDown.ok && triggers === "0",
      { oldPositive: a.ok, oldNegative: { ok: b.ok, status: b.status }, ledgerLengthAfterRefusedWrite: afterNeg.length, newReceipt: c.ok, newReversalOfLegacy: d.ok, legacyKept, directSql: direct, otherKeyUnaffected: other, casWinnersWithTrigger: outs.filter((o) => o === "1").length, afterRollbackOldNegativeOk: afterDown.ok, triggersLeft: triggers });
  }
  results.finished = new Date().toISOString(); results.psqlCalls = calls();
  require("fs").writeFileSync(process.env.PGLAB_OUT || "/tmp/pg-lab-results.json", JSON.stringify(results, null, 1));
  const failed = results.tests.filter((t) => !t.ok).length;
  console.log(`\nPG LAB: ${results.tests.length - failed}/${results.tests.length} passed; psql calls ${calls()}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("LAB ERROR", e); process.exit(2); });
