"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const { restore, planRestore } = require("../../scripts/restore-backup.js");
const lab = require("./lab/lab-lib");

function fakePostgrest(initial = []) {
  const rows = new Map(initial.map((r) => [r.key, r])); const methods = [];
  const request = async (_h, p, m, _hd, body) => {
    methods.push(m);
    if (m === "GET") return { statusCode: 200, body: JSON.stringify([...rows.values()].map((r) => ({ key: r.key }))) };
    if (m === "POST") { const b = JSON.parse(body); if (rows.has(b.key)) return { statusCode: 409, body: "" }; rows.set(b.key, b); return { statusCode: 201, body: "" }; }
    return { statusCode: 405, body: "" };
  };
  return { rows, methods, request };
}
const backupOf = (d) => ({ exported_at: "2026-12-29T00:00:00.000Z", rows: Object.entries(d).map(([key, value], i) => ({ key, value, updated_at: `2026-12-28T10:00:0${i % 10}.123456+00:00` })) });

test("full round trip: export file -> openssl encrypt/decrypt (as the weekly workflow) -> restore into an EMPTY target gives identical rows incl. updated_at", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bk-")), f = path.join(dir, "b.json");
  const b = backupOf(lab.seedMulti()); fs.writeFileSync(f, JSON.stringify(b));
  cp.execFileSync("openssl", ["enc", "-aes-256-cbc", "-pbkdf2", "-iter", "1000", "-salt", "-pass", "pass:test-pass", "-in", f, "-out", f + ".enc"]);
  cp.execFileSync("openssl", ["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "1000", "-pass", "pass:test-pass", "-in", f + ".enc", "-out", f + ".dec"]);
  const dec = JSON.parse(fs.readFileSync(f + ".dec", "utf8"));
  const pg = fakePostgrest();
  const dry = await restore({ backup: dec, url: "u", key: "k", request: pg.request }); assert.equal(pg.rows.size, 0); assert.equal(dry.planned.length, b.rows.length, "dry run inserts nothing");
  const out = await restore({ backup: dec, url: "u", key: "k", request: pg.request, apply: true });
  assert.equal(out.inserted.length, b.rows.length);
  for (const r of b.rows) assert.deepEqual(pg.rows.get(r.key), { key: r.key, value: r.value, updated_at: r.updated_at });
  assert.deepEqual([...new Set(pg.methods)].sort(), ["GET", "POST"], "only reads and inserts, never PATCH/DELETE");
});

test("a non-empty target is refused; --only-missing adds absent keys and leaves existing rows byte-identical", async () => {
  const b = backupOf(lab.seedMulti());
  const existing = [{ key: "users", value: [{ user_id: "NEWER" }], updated_at: "2026-12-29T01:00:00.000+00:00" }, { key: "stockledger", value: [{ move_id: "NEWER-MV" }], updated_at: "2026-12-29T01:00:00.000+00:00" }];
  const pg = fakePostgrest(existing); const before = JSON.stringify([...pg.rows.values()]);
  await assert.rejects(() => restore({ backup: b, url: "u", key: "k", request: pg.request, apply: true }), /not empty/);
  assert.equal(JSON.stringify([...pg.rows.values()]), before);
  const out = await restore({ backup: b, url: "u", key: "k", request: pg.request, apply: true, onlyMissing: true });
  assert.deepEqual(out.skipped.sort(), ["stockledger", "users"]);
  assert.deepEqual(pg.rows.get("users"), existing[0]); assert.deepEqual(pg.rows.get("stockledger"), existing[1]);
  assert.equal(pg.rows.size, b.rows.length);
});

test("an incomplete or malformed backup is refused", () => {
  assert.throws(() => planRestore({ rows: [] }, [], false), /no rows/);
  assert.throws(() => planRestore({ rows: [{ key: "workorders", value: [] }] }, [], false), /no users row/);
  assert.throws(() => planRestore({ rows: [{ key: "users", value: [] }, { key: "users", value: [] }] }, [], false), /duplicate/);
});
