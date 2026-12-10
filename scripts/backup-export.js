"use strict";
// Exports every row of app_storage to a JSON file (path given as argv[2]).
// Needs SUPABASE_URL and SUPABASE_SERVICE_KEY in the environment (GitHub Actions secrets).
// The output contains users and password hashes: it MUST be encrypted before being stored anywhere.
const fs = require("node:fs");
const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const key = process.env.SUPABASE_SERVICE_KEY || "";
const out = process.argv[2];
if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) || !key || !out) { console.error("missing or invalid SUPABASE_URL / SUPABASE_SERVICE_KEY / output path"); process.exit(2); }
(async () => {
  const rows = [];
  for (let from = 0; ; from += 20) {
    const r = await fetch(`${url}/rest/v1/app_storage?select=key,value,updated_at&order=key.asc`, { headers: { apikey: key, authorization: `Bearer ${key}`, range: `${from}-${from + 19}`, "range-unit": "items" } });
    if (!r.ok) { console.error("export failed: HTTP " + r.status); process.exit(1); }
    const part = await r.json(); rows.push(...part);
    if (part.length < 20) break;
  }
  if (!rows.length || !rows.some((x) => x.key === "users")) { console.error("export looks incomplete (no users row); refusing to produce a backup"); process.exit(1); }
  fs.writeFileSync(out, JSON.stringify({ exported_at: new Date().toISOString(), rows }), { mode: 0o600 });
  console.log(`exported ${rows.length} rows`);
})().catch((e) => { console.error("export failed: " + e.message); process.exit(1); });
