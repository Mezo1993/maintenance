"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

test("browser bundle contains no embedded fallback administrator credentials", () => {
  assert.equal(app.includes('password:"admin123"'), false);
  assert.equal(app.includes('username:"admin",password:"admin123"'), false);
});

test("user-load success path uses only records returned by storage", () => {
  assert.equal(app.includes("l(s.length?s:["), false);
});

test("user-load exception path leaves the user list empty", () => {
  assert.match(app, /catch\(s\)=>?\{[^}]*l\(\[\]\)/);
});
