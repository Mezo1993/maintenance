"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const helperStart = appSource.indexOf("function safeCsvCell(");
const helperEnd = appSource.indexOf("}function V0(", helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, "CSV safety helper must exist in the shipped browser bundle");
const helperSource = appSource.slice(helperStart, helperEnd + 1);
const safeCsvCell = vm.runInNewContext(`${helperSource}; safeCsvCell`);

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

test("the CSV builder applies the safety helper to exported headers and data cells", () => {
  const start = appSource.indexOf("function V0(");
  const end = appSource.indexOf("function K0(", start);
  assert.ok(start >= 0 && end > start, "CSV builder must exist");
  const csvBuilder = appSource.slice(start, end);
  assert.ok(csvBuilder.includes("safeCsvCell(n.label)"));
  assert.ok(csvBuilder.includes("safeCsvCell(No(u,n))"));
  assert.ok(csvBuilder.includes(".join(`\\r\\n`)"));
});


test("the actual CSV builder emits formula-safe cells with UTF-8 BOM and CRLF rows", () => {
  const start = appSource.indexOf("function V0(");
  const end = appSource.indexOf("function K0(", start);
  const csvSource = appSource.slice(start, end);
  const buildCsv = vm.runInNewContext(`${helperSource}
    function No(column, row) { const value = column.text ? column.text(row) : row[column.key]; return value == null ? "" : value; }
    ${csvSource}
    V0
  `);
  const output = buildCsv([{ label: "Asset", key: "asset" }], [
    { asset: "=1+1" },
    { asset: "Normal" },
  ]);
  assert.ok(output.startsWith("\\uFEFF"));
  assert.ok(output.includes("\\r\\n"));
  assert.ok(output.includes("\"'=1+1\""));
  assert.ok(output.includes("\"Normal\""));
});
