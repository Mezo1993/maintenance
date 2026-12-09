"use strict";
const { authenticateRequest } = require("./auth-boundary");
const { signToken, verifyToken } = require("./session");
const { verifyPassword, verifyLegacyPlain, hashPassword } = require("./password");
const { principalFromUser, findUserById, isDisabled, LEGACY_TO_APPROVED } = require("./legacy-principal");
const guard = require("./legacy-guard");
const { resolveConfig } = require("./config");

const CORE_KEYS = new Set(["users", "equipment", "workorders", "pmplans", "purchaserequests", "transfers", "sites", "spareparts", "activitylog", "invoices", "accessories", "readings"]);
const isAllowedKey = (k) => typeof k === "string" && (CORE_KEYS.has(k) || guard.isImageKey(k));
const MAX_BYTES = 5400000;

function baseHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "null",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    Pragma: "no-cache",
  };
}
const reply = (headers, statusCode, obj) => ({ statusCode, headers, body: JSON.stringify(obj) });

function config(env) { return resolveConfig(env); }

function createDataHandler({ env, storage, now = () => Date.now() }) {
  return async function handler(event) {
    const cfg = config(env);
    const headers = baseHeaders(cfg && cfg.origin);
    if (!cfg) return reply(headers, 500, { error: "server_not_configured" });
    if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers, body: "" };
    try {
      const auth = await authenticateRequest(event, {
        verifyAccessToken: async (t) => verifyToken(t, cfg.secret, now()),
        resolvePrincipal: async (id) => principalFromUser(findUserById((await storage.get("users")).list, id)),
      });
      if (!auth.ok) return reply(headers, auth.statusCode, { error: auth.error });
      const actor = auth.actor;

      const ctxFor = async () => guard.buildContext({
        equipment: (await storage.get("equipment")).list,
        accessories: (await storage.get("accessories")).list,
        transfers: (await storage.get("transfers")).list,
      });

      if (event.httpMethod === "GET") {
        const key = event.queryStringParameters && event.queryStringParameters.key;
        if (!isAllowedKey(key)) return reply(headers, 400, { error: "unsupported key" });
        const { list } = await storage.get(key);
        const out = guard.filterRead(actor, key, list, guard.SCOPED.has(key) ? await ctxFor() : null);
        if (!out.ok) return reply(headers, out.status, { error: out.error });
        return reply(headers, 200, { key, value: out.list });
      }

      if (event.httpMethod === "POST") {
        let parsed;
        try { parsed = JSON.parse(event.body || "{}"); } catch (_) { return reply(headers, 400, { error: "invalid JSON body" }); }
        const { key, value } = parsed || {};
        if (!isAllowedKey(key)) return reply(headers, 400, { error: "unsupported key" });
        if (JSON.stringify(value === undefined ? null : value).length > MAX_BYTES) return reply(headers, 413, { error: "payload too large" });
        for (let attempt = 0; attempt < 3; attempt++) {
          const cur = await storage.get(key);
          const result = await guard.mergeWrite({ actor, collection: key, serverList: cur.list, clientList: value, ctx: guard.SCOPED.has(key) ? await ctxFor() : null });
          if (!result.ok) return reply(headers, result.status, { error: result.error });
          if (await storage.put(key, result.merged, cur.updatedAt)) return reply(headers, 200, { ok: true });
        }
        return reply(headers, 409, { error: "concurrent_change" });
      }
      return reply(headers, 405, { error: "method not allowed" });
    } catch (_) {
      return reply(headers, 500, { error: "internal server error" });
    }
  };
}

function createAuthHandler({ env, storage, now = () => Date.now(), limiter = new Map() }) {
  const WINDOW_MS = 10 * 60 * 1000, MAX_FAILS = 5;
  let dummy;
  return async function handler(event) {
    const cfg = config(env);
    const headers = baseHeaders(cfg && cfg.origin);
    if (!cfg) return reply(headers, 500, { error: "server_not_configured" });
    if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers, body: "" };
    if (event.httpMethod !== "POST") return reply(headers, 405, { error: "method not allowed" });
    try {
      let body; try { body = JSON.parse(event.body || "{}"); } catch (_) { return reply(headers, 400, { error: "invalid JSON body" }); }
      const username = typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!username || !password || username.length > 100 || password.length > 200) return reply(headers, 400, { error: "invalid credentials format" });
      const ip = String((event.headers && (event.headers["x-nf-client-connection-ip"] || event.headers["x-forwarded-for"])) || "unknown").split(",")[0].trim();
      const lk = ip + "|" + username.toLowerCase();
      const t = now();
      const rec = limiter.get(lk);
      if (rec && rec.count >= MAX_FAILS && t - rec.first < WINDOW_MS) return reply(headers, 429, { error: "too_many_attempts" });

      const users = (await storage.get("users")).list;
      const u = users.find((x) => x && x.username === username);
      let ok = false;
      if (u && !isDisabled(u) && LEGACY_TO_APPROVED[u.role_name]) {
        if (u.password_hash) ok = await verifyPassword(password, u.password_hash);
        else ok = verifyLegacyPlain(password, u.password);
      } else {
        dummy = dummy || await hashPassword("dummy-password-for-timing");
        await verifyPassword(password, dummy); // equalise timing for unknown / disabled users
      }
      if (!ok) {
        const fresh = !rec || t - rec.first >= WINDOW_MS ? { count: 0, first: t } : rec;
        fresh.count += 1; limiter.set(lk, fresh);
        return reply(headers, 401, { error: "invalid_credentials" });
      }
      limiter.delete(lk);
      const token = signToken({ sub: u.user_id, now: t }, cfg.secret);
      return reply(headers, 200, {
        token,
        expires_in: 8 * 3600,
        user: { user_id: u.user_id, username: u.username, full_name: u.full_name, role_name: u.role_name, site_id: u.site_id },
      });
    } catch (_) {
      return reply(headers, 500, { error: "internal server error" });
    }
  };
}

module.exports = { createDataHandler, createAuthHandler, isAllowedKey };
