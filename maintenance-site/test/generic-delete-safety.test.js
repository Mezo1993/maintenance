"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const start = appSource.indexOf("function dc(");
const end = appSource.indexOf("function ", start + 15);
assert.ok(start >= 0 && end > start, "generic table component must exist");
const genericTable = appSource.slice(start, end);

test("generic operational tables no longer expose permanent-delete controls", () => {
  assert.ok(!genericTable.includes('className:"btn-danger"'));
  assert.ok(!genericTable.includes("onClick:()=>D(G[f])"));
});

test("generic table retains its non-destructive edit control", () => {
  assert.ok(genericTable.includes('className:"icon-btn",onClick:()=>n(G)'));
});
