"use strict";
// REAL compare-and-set test against PostgREST of the TEST project only (maintenance-test).
//   Real mode  : CAS_TEST_PROJECT_REF=fjmjvehivjcodevqhihe CAS_HOST=<ref>.supabase.co CAS_SERVICE_KEY=<test project's service key> node real-cas.cjs
//   Self test  : node real-cas.cjs --selftest      (runs the SAME cases against the local throwaway PostgreSQL shim; proves the script logic only)
// Safety: refuses to run unless the host is exactly the approved test project, refuses the production ref, never prints keys, only touches rows whose
// key starts with "zz_cas_lab_" (created by this run; it ADDS rows and never updates or deletes any other row; it deletes nothing at all).
const https = require("https");
const { createStorage, nextStamp } = require("../../netlify/functions/lib/storage");
const TEST_REF = "fjmjvehivjcodevqhihe", PROD_REF = "ccypshhswmzsyevprzyt", PREFIX = "zz_cas_lab_";
const self = process.argv.includes("--selftest");
const RUN = "r" + Date.now().toString(36);
const results = { run: RUN, mode: self ? "selftest(local postgres shim)" : "real PostgREST", cases: [] };
const rec = (name, ok, detail) => { results.cases.push({ name, ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + " — " + JSON.stringify(detail)); };

let host, serviceKey, anonKey, request;
if (self) {
  const { pgRequest, sql } = require("./pg-shim.cjs");
  host = "selftest.local"; serviceKey = "x"; request = async (h, p, m, hd, b) => { const r = await pgRequest(null)(h, p, m, hd, b); return { statusCode: r.statusCode, body: r.body, headers: {} }; };
  (async () => { await sql("create table if not exists app_storage(key text primary key, value jsonb, updated_at timestamptz default now());"); main().catch(die); })();
} else {
  host = process.env.CAS_HOST || ""; serviceKey = process.env.CAS_SERVICE_KEY || ""; anonKey = process.env.CAS_ANON_KEY || "";
  const ref = process.env.CAS_TEST_PROJECT_REF || "";
  if (ref !== TEST_REF || host !== TEST_REF + ".supabase.co") die(new Error("refusing to run: host/ref must be exactly the approved test project"));
  if ([host, ref].some((v) => v.includes(PROD_REF)) || (process.env.SUPABASE_URL || "").includes(PROD_REF)) die(new Error("refusing to run: production reference detected"));
  if (!serviceKey) die(new Error("CAS_SERVICE_KEY (test project's service key) is required"));
  request = (h, p, m, hd, b) => new Promise((resolve, reject) => {
    const req = https.request({ hostname: h, path: p, method: m, headers: hd }, (res) => { const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => resolve({ statusCode: res.statusCode, body: Buffer.concat(c).toString("utf8"), headers: res.headers })); });
    req.setTimeout(10000, () => req.destroy(new Error("timeout"))); req.on("error", reject); if (b) req.write(b); req.end();
  });
  main().catch(die);
}
function die(e) { console.error("STOP:", e.message); process.exit(2); }

const H = (extra = {}, key = serviceKey) => ({ apikey: key, Authorization: "Bearer " + key, ...extra });
const q = (key) => "/rest/v1/app_storage?key=eq." + encodeURIComponent(key);
const JSONH = { "Content-Type": "application/json; charset=utf-8", Prefer: "return=representation" };
const getRow = async (key) => { const r = await request(host, q(key) + "&select=value,updated_at", "GET", H()); return { status: r.statusCode, row: JSON.parse(r.body || "[]")[0] }; };
const patch = (key, tok, value, stamp) => request(host, q(key) + "&updated_at=eq." + encodeURIComponent(tok), "PATCH", H(JSONH), JSON.stringify({ value, updated_at: stamp }));
const insert = (key, value) => request(host, "/rest/v1/app_storage", "POST", H({ ...JSONH, Prefer: "return=minimal" }), JSON.stringify({ key, value }));
const rows = (r) => { try { return JSON.parse(r.body || "[]"); } catch (_) { return null; } };
let n = 0; const fresh = () => PREFIX + RUN + "_" + (++n);

async function main() {
  results.postgrestServerHeader = null;
  // C1 single-row success + token round trip (microsecond default stamp, then millisecond stamps)
  { const k = fresh(); const ins = await insert(k, []); const g = await getRow(k); const stamp = nextStamp(g.row.updated_at, Date.now());
    const r = await patch(k, g.row.updated_at, [{ a: 1 }], stamp); const after = await getRow(k); results.postgrestServerHeader = (r.headers || {}).server || null;
    rec("C1 PATCH with the right token: 200 and exactly one row returned; value stored; token advanced", r.statusCode === 200 && rows(r).length === 1 && JSON.stringify(after.row.value) === '[{"a":1}]' && after.row.updated_at !== g.row.updated_at,
      { insertStatus: ins.statusCode, patchStatus: r.statusCode, returnedRows: (rows(r) || []).length, tokenBefore: g.row.updated_at, tokenAfter: after.row.updated_at });
    // C5 token round trip of the stamp we wrote (ms precision) is accepted as the next token
    const r2 = await patch(k, after.row.updated_at, [{ a: 2 }], nextStamp(after.row.updated_at, 0));
    rec("C5 the token read back (+ and microseconds URL-encoded) is accepted; a slow clock still moves the stamp forward", r2.statusCode === 200 && rows(r2).length === 1, { status: r2.statusCode, rows: (rows(r2) || []).length }); }
  // C2 zero rows: stale token
  { const k = fresh(); await insert(k, []); const g = await getRow(k); await patch(k, g.row.updated_at, [1], nextStamp(g.row.updated_at, Date.now()));
    const stale = await patch(k, g.row.updated_at, [2], nextStamp(g.row.updated_at, Date.now()));
    const shape = { status: stale.statusCode, body: stale.body.slice(0, 80) };
    rec("C2 stale token: status/body shape recorded; storage.put must read it as 'conflict' (false), not as an error", stale.statusCode === 200 && Array.isArray(rows(stale)) && rows(stale).length === 0, shape);
    const st = createStorage({ host, serviceKey, request, clock: () => 0 });
    const cur = await st.get(k); const ok1 = await st.put(k, [3], cur.updatedAt); const ok2 = await st.put(k, [4], cur.updatedAt);
    rec("C2b storage.put(): first true, stale second false (no exception), value from the first writer kept", ok1 === true && ok2 === false && JSON.stringify((await st.get(k)).list) === "[3]", { first: ok1, second: ok2 }); }
  // C3 concurrency: 20 parallel PATCH with one token, 30 rounds
  { let bad = 0; const rounds = 30, N = 20, shapes = new Set();
    for (let i = 0; i < rounds; i++) { const k = fresh(); await insert(k, []); const g = await getRow(k);
      const outs = await Promise.all(Array.from({ length: N }, (_, j) => patch(k, g.row.updated_at, [j], nextStamp(g.row.updated_at, Date.now())))); outs.forEach((o) => shapes.add(o.statusCode));
      const winners = outs.filter((o) => o.statusCode === 200 && rows(o).length === 1).length; const empties = outs.filter((o) => o.statusCode === 200 && rows(o).length === 0).length;
      if (winners !== 1 || winners + empties !== N) bad++; }
    rec("C3 20 parallel PATCH with the same token x 30 rounds: exactly one winner, all others zero rows", bad === 0, { rounds, writers: N, badRounds: bad, statusCodesSeen: [...shapes] }); }
  // C3b the same through storage.put (what the handlers use)
  { const k = fresh(); await insert(k, []); const st = createStorage({ host, serviceKey, request }); const cur = await st.get(k);
    const outs = await Promise.all(Array.from({ length: 15 }, (_, i) => st.put(k, [i], cur.updatedAt).catch((e) => "err:" + e.message)));
    rec("C3b storage.put() x15 in parallel: one true, the rest false, no exceptions", outs.filter((o) => o === true).length === 1 && outs.filter((o) => o === false).length === 14, { trues: outs.filter((o) => o === true).length, falses: outs.filter((o) => o === false).length, errors: outs.filter((o) => typeof o === "string") }); }
  // C4 resend after a lost reply: the committed write is repeated with the old token -> no second effect
  { const k = fresh(); await insert(k, []); const g = await getRow(k); const stamp = nextStamp(g.row.updated_at, Date.now());
    await patch(k, g.row.updated_at, [{ op: "op-lost-0001" }], stamp);                        // reply "lost" (ignored)
    const again = await patch(k, g.row.updated_at, [{ op: "op-lost-0001" }], nextStamp(stamp, Date.now())); const fin = await getRow(k);
    rec("C4 resend of a committed write with its old token: zero rows, stored value unchanged", again.statusCode === 200 && rows(again).length === 0 && JSON.stringify(fin.row.value) === '[{"op":"op-lost-0001"}]' && fin.row.updated_at !== g.row.updated_at,
      { status: again.statusCode, rows: (rows(again) || []).length, value: fin.row.value }); }
  // C6 insert race on one key: exactly one 201/204, the rest 409
  { const k = fresh(); const outs = await Promise.all(Array.from({ length: 10 }, () => insert(k, [])));
    const created = outs.filter((o) => [200, 201, 204].includes(o.statusCode)).length, conflicts = outs.filter((o) => o.statusCode === 409).length;
    const st = createStorage({ host, serviceKey, request }); const dup = await st.put(k, [], null);
    rec("C6 10 parallel inserts of one key: one created, nine 409; storage.put(key, list, null) on an existing key returns false", created === 1 && conflicts === 9 && dup === false, { created, conflicts, statuses: [...new Set(outs.map((o) => o.statusCode))], storagePutNullExisting: dup }); }
  // C7 anon key cannot write (only checks what is configured; changes no policy)
  if (!self) {
    if (!anonKey) rec("C7 anon key write refused (skipped: CAS_ANON_KEY not provided)", true, { skipped: true });
    else { const k = fresh(); await insert(k, []); const g = await getRow(k); const r = await request(host, q(k) + "&updated_at=eq." + encodeURIComponent(g.row.updated_at), "PATCH", H(JSONH, anonKey), JSON.stringify({ value: [9] })); const a = await getRow(k);
      rec("C7 anon key PATCH does not change the row", JSON.stringify(a.row.value) === "[]" && !(r.statusCode === 200 && (rows(r) || []).length), { status: r.statusCode }); }
  }
  const failed = results.cases.filter((c) => !c.ok).length;
  console.log(`\nREAL CAS (${results.mode}): ${results.cases.length - failed}/${results.cases.length} passed`);
  require("fs").writeFileSync(process.env.CAS_OUT || (self ? "/tmp/real-cas-selftest.json" : "real-cas-results.json"), JSON.stringify(results, null, 1));
  process.exit(failed ? 1 : 0);
}
