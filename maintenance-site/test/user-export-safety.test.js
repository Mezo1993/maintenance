"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const helperStart = appSource.indexOf("function safeUserExport(");
const helperEnd = appSource.indexOf("function Kh(", helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, "user export sanitizer must exist in the shipped bundle");
const helperSource = appSource.slice(helperStart, helperEnd);
const safeUserExport = vm.runInNewContext(`${helperSource}; safeUserExport`);

test("clipboard export removes plaintext and hash password fields but preserves user profile data", () => {
  const users = [
    { user_id: "U-1", username: "tech1", role_name: "الفني", password: "plain-secret" },
    { user_id: "U-2", password_hash: "hash-secret", passwordHash: "legacy-hash", full_name: "Employee" },
  ];
  const exported = safeUserExport(users);
  assert.deepEqual(JSON.parse(JSON.stringify(exported)), [
    { user_id: "U-1", username: "tech1", role_name: "الفني" },
    { user_id: "U-2", full_name: "Employee" },
  ]);
  assert.equal(users[0].password, "plain-secret");
  assert.equal(users[1].password_hash, "hash-secret");
  assert.equal(users[1].passwordHash, "legacy-hash");
});

test("user export sanitizer handles empty, null, and malformed collection entries safely", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(safeUserExport([]))), []);
  assert.deepEqual(JSON.parse(JSON.stringify(safeUserExport([null, "legacy-value"]))), [null, "legacy-value"]);
  assert.deepEqual(JSON.parse(JSON.stringify(safeUserExport(null))), []);
});

test("clipboard export applies the sanitizer and does not claim to export passwords", () => {
  const start = appSource.indexOf("function Kh(");
  const end = appSource.indexOf("function ", start + 15);
  const component = appSource.slice(start, end);
  assert.ok(component.includes("users:safeUserExport(u)"));
  assert.ok(component.includes("\\u0643\\u0644\\u0645\\u0627\\u062A \\u0627\\u0644\\u0645\\u0631\\u0648\\u0631"));
  assert.ok(component.includes("\\u0627\\u0644\\u0635\\u0648\\u0631 \\u0627\\u0644\\u0645\\u0646\\u0641\\u0635\\u0644\\u0629"));
});
