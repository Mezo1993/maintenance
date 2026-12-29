"use strict";
// PostgREST-shaped request shim over a LOCAL throwaway PostgreSQL (psql over a unix socket). Never talks to Supabase.
const { spawn } = require("child_process");
const SOCK = process.env.PGLAB_SOCK || "/tmp/pglab", PSQL = "/usr/lib/postgresql/16/bin/psql";
let sqlCalls = 0;
function sql(q) {
  sqlCalls++;
  return new Promise((resolve, reject) => {
    const p = spawn("runuser", ["-u", "postgres", "--", PSQL, "-h", SOCK, "-d", "postgres", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"]);
    let out = "", err = ""; p.stdout.on("data", (d) => out += d); p.stderr.on("data", (d) => err += d);
    p.on("close", (c) => c ? reject(new Error("psql " + c + ": " + err)) : resolve(out.trim()));
    p.stdin.end(q);
  });
}
const lit = (s) => "$j$" + s + "$j$";
// PostgREST-shaped shim over real PostgreSQL: GET select=value,updated_at ; PATCH with updated_at=eq. + return=representation ; POST insert
function pgRequest(faults) {
  return async (host, path, method, headers, body) => {
    const m = /key=eq\.([^&]+)/.exec(path); const key = m && decodeURIComponent(m[1]);
    if (method === "GET") {
      const out = await sql(`select coalesce(json_agg(json_build_object('value',value,'updated_at',to_jsonb(updated_at))),'[]'::json) from app_storage where key=${lit(key)};`);
      return { statusCode: 200, body: out };
    }
    if (faults && faults.pre()) throw new Error("storage timeout (before commit)");
    let res;
    if (method === "PATCH") {
      const tok = decodeURIComponent(/updated_at=eq\.([^&]+)/.exec(path)[1]); const b = JSON.parse(body);
      let out;
      try { out = await sql(`update app_storage set value=${lit(JSON.stringify(b.value))}::jsonb, updated_at=${lit(b.updated_at)}::timestamptz where key=${lit(key)} and updated_at=${lit(tok)}::timestamptz returning json_build_object('key',key);`); } catch (e) { return { statusCode: 400, body: JSON.stringify({ code: /23514/.test(String(e.message)) || /negative_ledger_not_allowed/.test(String(e.message)) ? "23514" : "error", message: String(e.message).slice(0, 200) }) }; }
      res = { statusCode: 200, body: out ? "[" + out.split("\n").join(",") + "]" : "[]" };
    } else {
      const b = JSON.parse(body);
      try { await sql(`insert into app_storage(key,value) values (${lit(b.key)}, ${lit(JSON.stringify(b.value))}::jsonb);`); res = { statusCode: 201, body: "" }; }
      catch (e) { res = { statusCode: 409, body: "" }; }
    }
    if (faults && faults.lost()) throw new Error("storage timeout (reply lost after commit)");
    return res;
  };
}

module.exports = { sql, lit, pgRequest, calls: () => sqlCalls };
