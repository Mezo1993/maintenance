"use strict";
// Device subscription endpoint for phone/PC notifications.
// Extra env (optional, push stays disabled without them): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:... or https://...).
const { createStorage } = require("./lib/storage");
const { resolveConfig } = require("./lib/config");
const { createPushHandler } = require("./lib/handlers");

let cached;
exports.handler = async (event) => {
  if (!cached) {
    const cfg = resolveConfig(process.env);
    const storage = createStorage({ host: cfg ? cfg.host : "", serviceKey: cfg ? cfg.serviceKey : "" });
    cached = createPushHandler({ env: process.env, storage });
  }
  return cached(event);
};
