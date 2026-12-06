"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const helperMatch = appSource.match(/function safeCsvCell\\(t\\)\\{[^}]+\\}/);
assert.ok(helperMatch, "CSV safety helper must exist in the shipped browser bundle");
const safeCsvCell = vm.runInNewContext(`${helperMatch[0]}; safeCsvCell`);

test("CSV export neutralizes formula-leading strings", () => {
  for (const value of ["=1+1", "+SUM(A1:A2)", "-1+cmd|' /C calc'!A0", "@SUM(1,1)", "＝1+1", "＋1+1", "－1+1", "＠SUM(1,1)"]) {
    assert.equal(safeCsvCell(value), "'" + value);
  }
});

test("CSV export neutralizes formula markers after leading whitespace and controls", () => {
  for (const value of [" =1+1", "\t=1+1", "\r=1+1", "\n=1+1", "\u0000@SUM(1,1)", "\u0085+1"]) {
    assert.equal(safeCsvCell(value), "'" + value);
  }
});

test("CSV export preserves ordinary text and numeric values", () => {
  for (const value of ["Normal Arabic نص", "Asset-100", "2026-12-06", "", 0, -12, 1.25, null, undefined]) {
    assert.equal(safeCsvCell(value), value == null ? "" : String(value));
  }
});

test("the CSV builder applies the safety helper to every exported data cell", () => {
  const start = appSource.indexOf("function V0(");
  const end = appSource.indexOf("function K0(", start);
  assert.ok(start >= 0 && end > start, "CSV builder must exist");
  const csvBuilder = appSource.slice(start, end);
  assert.match(csvBuilder, /safeCsvCell\\(No\\(u,n\\)\\)/);
  assert.match(csvBuilder, /safeCsvCell\\(n\\.label\\)/);
  assert.match(csvBuilder, /join\\(\`,\\r\\n\`\\)/);
});
