"use strict";
// app_storage access with the SERVICE key (server-side only, from environment). Writes use compare-and-set
// on updated_at so two concurrent writers cannot silently overwrite each other.
const https = require("https");

function defaultRequest(hostname, path, method, headers, body) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname, path, method, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ statusCode: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.setTimeout(8000, () => req.destroy(new Error("storage timeout")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

// Strictly increasing compare-and-set token: never equal to (or older than) the stamp it replaces, even with a slow or skewed app clock,
// so a stale token can never match a later version of the same row (ABA). prev may carry microseconds from the database default now().
function nextStamp(prevUpdatedAt, nowMs) {
  const prevMs = prevUpdatedAt ? Date.parse(prevUpdatedAt) : NaN;
  const ms = Number.isFinite(prevMs) ? Math.max(nowMs, prevMs + 1) : nowMs;
  return new Date(ms).toISOString();
}

function createStorage({ host, serviceKey, request = defaultRequest, clock = () => Date.now() }) {
  const base = (extra) => ({ apikey: serviceKey, Authorization: "Bearer " + serviceKey, ...extra });
  const q = (key) => "/rest/v1/app_storage?key=eq." + encodeURIComponent(key);

  async function get(key) {
    const res = await request(host, q(key) + "&select=value,updated_at", "GET", base({}));
    if (res.statusCode !== 200) throw new Error("storage_read_failed");
    const rows = JSON.parse(res.body || "[]");
    if (!rows.length) return { list: [], updatedAt: null };
    return { list: Array.isArray(rows[0].value) ? rows[0].value : [], updatedAt: rows[0].updated_at };
  }

  // returns true when written, false on a concurrent-change conflict
  async function put(key, list, prevUpdatedAt) {
    const payload = JSON.stringify({ value: list, updated_at: nextStamp(prevUpdatedAt, clock()) });
    const headers = base({ "Content-Type": "application/json; charset=utf-8", Prefer: "return=representation" });
    if (prevUpdatedAt) {
      const res = await request(host, q(key) + "&updated_at=eq." + encodeURIComponent(prevUpdatedAt), "PATCH", headers, payload);
      if (res.statusCode !== 200) throw new Error("storage_write_failed");
      return JSON.parse(res.body || "[]").length === 1;
    }
    const res = await request(host, "/rest/v1/app_storage", "POST",
      base({ "Content-Type": "application/json; charset=utf-8", Prefer: "return=minimal" }),
      JSON.stringify({ key, value: list }));
    if (res.statusCode === 409) return false;
    if (res.statusCode !== 201 && res.statusCode !== 200 && res.statusCode !== 204) throw new Error("storage_write_failed");
    return true;
  }
  // key names only (no values): used by the owner dashboard to count rows
  async function listKeys() {
    const res = await request(host, "/rest/v1/app_storage?select=key,updated_at&order=key.asc&limit=5000", "GET", base({}));
    if (res.statusCode !== 200) throw new Error("storage_list_failed");
    return JSON.parse(res.body || "[]");
  }
  return { get, put, listKeys };
}

module.exports = { createStorage, nextStamp };
