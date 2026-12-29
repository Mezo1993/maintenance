"use strict";
// Authenticated data API. Secrets come ONLY from environment variables (never from source):
//   MAINTENANCE_ENV (test|production), SUPABASE_URL (https://<ref>.supabase.co, must match the environment),
//   SUPABASE_SERVICE_KEY, SESSION_SECRET (>=32 chars), ALLOWED_ORIGIN.
// Without all four the function refuses every request (fail closed).
const { createStorage } = require("./lib/storage");
const { resolveConfig } = require("./lib/config");
const { createDataHandler } = require("./lib/handlers");

let cached;
exports.handler = async (event) => {
  if (!cached) {
    const cfg = resolveConfig(process.env);
    const storage = createStorage({ host: cfg ? cfg.host : "", serviceKey: cfg ? cfg.serviceKey : "" });
    cached = createDataHandler({ env: process.env, storage });
  }
  return cached(event);
};
