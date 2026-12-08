"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const headers = fs.readFileSync(path.join(__dirname, "..", "_headers"), "utf8");

test("static site config includes baseline browser security headers", () => {
  for (const header of [
    "X-Content-Type-Options: nosniff",
    "Referrer-Policy: strict-origin-when-cross-origin",
    "X-Frame-Options: DENY",
    "Permissions-Policy: camera=(), microphone=(), geolocation=()",
    "Strict-Transport-Security: max-age=31536000",
  ]) assert.ok(headers.includes(header), `missing header: ${header}`);
});
