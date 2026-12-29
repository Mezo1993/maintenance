"use strict";
// Restores a decrypted weekly export (scripts/backup-export.js format) into an EMPTY app_storage table, or adds ONLY the keys that are missing.
// It never updates, replaces or deletes an existing row, so an old backup can never overwrite current data (standing rule).
// Default is a dry run. Usage:
//   node scripts/restore-backup.js backup.json --url https://<ref>.supabase.co --confirm-ref <ref> [--only-missing] [--apply]
// Needs SUPABASE_SERVICE_KEY in the environment (never pass it on the command line).
const fs = require("node:fs");

function planRestore(backup, existingKeys, onlyMissing) {
  if (!backup || !Array.isArray(backup.rows) || !backup.rows.length) throw new Error("backup has no rows");
  const seen = new Set();
  for (const r of backup.rows) {
    if (!r || typeof r.key !== "string" || !r.key || r.value === undefined) throw new Error("invalid row in backup");
    if (seen.has(r.key)) throw new Error("duplicate key in backup: " + r.key); seen.add(r.key);
  }
  if (!backup.rows.some((r) => r.key === "users")) throw new Error("backup looks incomplete (no users row)");
  const present = new Set(existingKeys);
  if (present.size && !onlyMissing) throw new Error(`target is not empty (${present.size} rows): refusing to restore over existing data; use --only-missing to add absent keys only`);
  const toInsert = backup.rows.filter((r) => !present.has(r.key)), skipped = backup.rows.filter((r) => present.has(r.key)).map((r) => r.key);
  return { toInsert, skipped };
}

async function restore({ backup, url, key, request, apply = false, onlyMissing = false }) {
  const H = { apikey: key, Authorization: "Bearer " + key };
  const g = await request(url, "/rest/v1/app_storage?select=key&limit=5000", "GET", H);
  if (g.statusCode !== 200) throw new Error("cannot list target keys (HTTP " + g.statusCode + ")");
  const { toInsert, skipped } = planRestore(backup, JSON.parse(g.body || "[]").map((r) => r.key), onlyMissing);
  const out = { planned: toInsert.map((r) => r.key), skipped, inserted: [] };
  if (!apply) return out;
  for (const r of toInsert) {
    const body = JSON.stringify({ key: r.key, value: r.value, ...(r.updated_at ? { updated_at: r.updated_at } : {}) });
    const res = await request(url, "/rest/v1/app_storage", "POST", { ...H, "Content-Type": "application/json; charset=utf-8", Prefer: "return=minimal" }, body);
    if (![200, 201, 204].includes(res.statusCode)) throw new Error(`insert of ${r.key} failed (HTTP ${res.statusCode}); already inserted: ${out.inserted.join(",") || "none"}`);
    out.inserted.push(r.key);
  }
  return out;
}
module.exports = { planRestore, restore };

if (require.main === module) {
  const a = process.argv.slice(2), arg = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : ""; };
  const file = a[0], url = (arg("--url") || "").replace(/\/+$/, ""), ref = arg("--confirm-ref"), key = process.env.SUPABASE_SERVICE_KEY || "";
  const m = /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(url);
  if (!file || !m || m[1] !== ref || !key) { console.error("usage: restore-backup.js backup.json --url https://<ref>.supabase.co --confirm-ref <ref> [--only-missing] [--apply]  (SUPABASE_SERVICE_KEY in env; --confirm-ref must equal the url's ref)"); process.exit(2); }
  const https = require("https");
  const request = (h, p, method, headers, body) => new Promise((resolve, reject) => { const r = https.request({ hostname: new URL(url).hostname, path: p, method, headers }, (res) => { const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => resolve({ statusCode: res.statusCode, body: Buffer.concat(c).toString("utf8") })); }); r.on("error", reject); if (body) r.write(body); r.end(); });
  restore({ backup: JSON.parse(fs.readFileSync(file, "utf8")), url, key, request, apply: a.includes("--apply"), onlyMissing: a.includes("--only-missing") })
    .then((o) => { console.log(a.includes("--apply") ? `inserted ${o.inserted.length} rows` : `DRY RUN: would insert ${o.planned.length} rows, skip ${o.skipped.length} existing (add --apply)`); }).catch((e) => { console.error("restore stopped: " + e.message); process.exit(1); });
}
