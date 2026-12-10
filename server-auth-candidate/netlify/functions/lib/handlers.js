"use strict";
const { authenticateRequest } = require("./auth-boundary");
const { signToken, verifyToken } = require("./session");
const { verifyPassword, verifyLegacyPlain, hashPassword } = require("./password");
const { principalFromUser, findUserById, isDisabled, LEGACY_TO_APPROVED } = require("./legacy-principal");
const guard = require("./legacy-guard");
const stock = require("./stock-guard");
const webpush = require("./webpush");
const comp = require("./comp-guard");
const { ownerStats } = require("./owner-stats");
const { resolveConfig } = require("./config");

const CORE_KEYS = new Set(["users", "equipment", "workorders", "pmplans", "purchaserequests", "transfers", "sites", "spareparts", "activitylog", "invoices", "accessories", "readings", "stockitems", "stockledger", "stockissues", "notifications", "components", "equipmentindex", "ownerstats"]);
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

async function appendNotifications(storage, fresh) {
  if (!fresh.length) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await storage.get("notifications");
    const have = new Set(cur.list.filter((n) => n && n.dedupe && !(n.read_by || []).includes(n.to_user_id)).map((n) => n.to_user_id + "|" + n.dedupe));
    const add = fresh.filter((n) => !(n.dedupe && have.has(n.to_user_id + "|" + n.dedupe)));
    if (!add.length) return;
    const cutoff = Date.now() - 60 * 24 * 3600 * 1000;
    const merged = [...add, ...cur.list.filter((n) => n && Date.parse(n.created_at) > cutoff)].slice(0, 800);
    if (await storage.put("notifications", merged, cur.updatedAt)) return;
  }
}

// best effort, bounded: delivers fresh notifications to each recipient's subscribed devices (phone/PC)
async function pushNotifications({ env, storage, notes, pushRequest }) {
  const vapid = webpush.vapidFromEnv(env);
  if (!vapid || !notes.length) return;
  const cur = await storage.get("pushsubs");
  if (!cur.list.length) return;
  const gone = new Set();
  const jobs = [];
  for (const n of notes) {
    for (const sub of cur.list.filter((s) => s && s.user_id === n.to_user_id)) {
      jobs.push(webpush.sendPush(sub, { title: n.title, body: n.body, tag: n.note_id, url: "/" }, vapid, pushRequest)
        .then((r) => { if (r.gone) gone.add(sub.endpoint); }).catch(() => {}));
    }
  }
  await Promise.race([Promise.allSettled(jobs), new Promise((res) => setTimeout(res, 4000))]);
  if (gone.size) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const c = await storage.get("pushsubs");
      if (await storage.put("pushsubs", c.list.filter((s) => !gone.has(s.endpoint)), c.updatedAt)) break;
    }
  }
}

async function handleStockWrite({ headers, actor, key, value, storage, now, env, pushRequest }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await storage.get(key);
    const [items, ledger, workorders, equipment, users0] = await Promise.all(["stockitems", "stockledger", "workorders", "equipment", "users"].map(async (k) => (await storage.get(k)).list));
    const equipmentSite = new Map(equipment.map((e) => [e.equipment_id, e.site_id]));
    const result = stock.mergeWrite({ actor, key, serverList: cur.list, clientList: value, ctx: { items, ledger, workorders, equipmentSite, users: users0 }, now: now() });
    if (!result.ok) return reply(headers, result.status, { error: result.error });
    if (!(await storage.put(key, result.merged, cur.updatedAt))) continue;
    if (key === "stockissues" || key === "stockledger") {
      try { // best effort: a notification failure must never fail or roll back the stock operation
        const users = users0;
        const issues = key === "stockissues" ? result.merged : (await storage.get("stockissues")).list;
        const led = key === "stockledger" ? result.merged : ledger;
        const fresh = [...(key === "stockissues" ? stock.deriveNotifications(cur.list, result.merged, users, items, now()) : []), ...stock.lowStockNotifications(issues, led, items, users, now())];
        await appendNotifications(storage, fresh);
        await pushNotifications({ env, storage, notes: fresh, pushRequest });
      } catch (_) { /* ignore */ }
    }
    return reply(headers, 200, { ok: true });
  }
  return reply(headers, 409, { error: "concurrent_change" });
}

function createDataHandler({ env, storage, now = () => Date.now(), pushRequest }) {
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
        if (stock.isStockKey(key)) return reply(headers, 200, { key, value: stock.filterRead(actor, key, list) });
        if (key === comp.COMP_KEY) return reply(headers, 200, { key, value: comp.filterRead(actor, list, { users: (await storage.get("users")).list }) });
        if (key === "ownerstats") {
          if (actor.role !== "مدير النظام") return reply(headers, 403, { error: "forbidden" });
          return reply(headers, 200, { key, value: [await ownerStats(storage, now())] });
        }
        if (key === "equipmentindex") { // minimal, non-sensitive list so the workshop can pick any machine when installing/receiving
          if (!comp.ROLES_WRITE.includes(actor.role)) return reply(headers, 403, { error: "forbidden" });
          const eq = (await storage.get("equipment")).list;
          return reply(headers, 200, { key, value: eq.map((e) => ({ equipment_id: e.equipment_id, name: e.name, type: e.type, site_id: e.site_id, status: e.status })) });
        }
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
        if (key === "equipmentindex" || key === "ownerstats") return reply(headers, 405, { error: "read_only" });
        if (key === comp.COMP_KEY) {
          for (let attempt = 0; attempt < 3; attempt++) {
            const cur = await storage.get(key);
            const [equipment, users] = await Promise.all(["equipment", "users"].map(async (k) => (await storage.get(k)).list));
            const result = comp.mergeWrite({ actor, serverList: cur.list, clientList: value, ctx: { equipment, users }, now: now() });
            if (!result.ok) return reply(headers, result.status, { error: result.error });
            if (await storage.put(key, result.merged, cur.updatedAt)) return reply(headers, 200, { ok: true });
          }
          return reply(headers, 409, { error: "concurrent_change" });
        }
        if (stock.isStockKey(key)) return handleStockWrite({ headers, actor, key, value, storage, now, env, pushRequest });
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
        user: { user_id: u.user_id, username: u.username, full_name: u.full_name, role_name: u.role_name, site_id: u.site_id, workshop: u.workshop || "" },
      });
    } catch (_) {
      return reply(headers, 500, { error: "internal server error" });
    }
  };
}

// Device subscriptions for phone/PC notifications. Stored server-side only (not reachable through the data API).
function createPushHandler({ env, storage, now = () => Date.now() }) {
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
      const me = auth.actor.userId;
      const vapid = webpush.vapidFromEnv(env);
      if (event.httpMethod === "GET") {
        const subs = (await storage.get("pushsubs")).list.filter((s) => s && s.user_id === me);
        return reply(headers, 200, { enabled: !!vapid, publicKey: vapid ? vapid.publicKey : null, subscribed: subs.length });
      }
      if (event.httpMethod !== "POST") return reply(headers, 405, { error: "method not allowed" });
      let body; try { body = JSON.parse(event.body || "{}"); } catch (_) { return reply(headers, 400, { error: "invalid JSON body" }); }
      if (!vapid) return reply(headers, 503, { error: "push_not_configured" });
      for (let attempt = 0; attempt < 3; attempt++) {
        const cur = await storage.get("pushsubs");
        let list = cur.list;
        if (body.unsubscribe) {
          list = list.filter((s) => !(s.user_id === me && s.endpoint === body.unsubscribe));
        } else {
          if (!webpush.validSubscription(body.subscription)) return reply(headers, 400, { error: "invalid_subscription" });
          const s = body.subscription;
          list = list.filter((x) => x.endpoint !== s.endpoint); // an endpoint belongs to exactly one user (the latest login)
          const mine = list.filter((x) => x.user_id === me);
          if (mine.length >= 5) { const drop = new Set(mine.slice(0, mine.length - 4).map((x) => x.endpoint)); list = list.filter((x) => !drop.has(x.endpoint)); }
          list.push({ sub_id: "PS-" + require("crypto").randomBytes(6).toString("hex"), user_id: me, endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, created_at: new Date(now()).toISOString() });
        }
        if (await storage.put("pushsubs", list, cur.updatedAt)) return reply(headers, 200, { ok: true });
      }
      return reply(headers, 409, { error: "concurrent_change" });
    } catch (_) {
      return reply(headers, 500, { error: "internal server error" });
    }
  };
}

module.exports = { createDataHandler, createAuthHandler, createPushHandler, isAllowedKey };
