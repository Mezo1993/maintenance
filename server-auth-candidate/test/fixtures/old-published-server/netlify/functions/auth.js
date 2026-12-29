"use strict";
// POST /.netlify/functions/auth  {username,password} -> {token, user}. Same environment contract as data.js.
const { createStorage } = require("./lib/storage");
const { resolveConfig } = require("./lib/config");
const { createAuthHandler } = require("./lib/handlers");

let cached;
exports.handler = async (event) => {
  if (!cached) {
    const cfg = resolveConfig(process.env);
    const storage = createStorage({ host: cfg ? cfg.host : "", serviceKey: cfg ? cfg.serviceKey : "" });
    cached = createAuthHandler({ env: process.env, storage });
  }
  return cached(event);
};
