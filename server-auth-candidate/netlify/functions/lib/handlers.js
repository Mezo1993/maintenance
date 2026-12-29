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
const policy = require("./role-policy");
const fin = require("./financial-policy");
const crypto = require("crypto");

const CORE_KEYS = new Set(["users", "equipment", "workorders", "pmplans", "purchaserequests", "transfers", "sites", "spareparts", "activitylog", "invoices", "accessories", "readings", "stockitems", "stockledger", "stockissues", "stockmeta", "notifications", "components", "equipmentindex", "ownerstats"]);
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

// the acting user's display data, read from the users record (the token only carries the id)
async function actorInfo(storage, actor) {
  const me = ((await storage.get("users")).list || []).find((u) => u && u.user_id === actor.userId) || {};
  return { username: String(me.username || actor.userId).slice(0, 100), name: String(me.full_name || me.username || actor.userId).slice(0, 80) };
}

// server-authored activity log entries (best effort: the record itself already carries who/when)
async function appendActivity(storage, info, now, items) {
  if (!items.length) return;
  const at = new Date(now).toISOString();
  const fresh = items.map((e) => ({ id: "log-" + crypto.randomBytes(6).toString("hex"), at, by: info.username, by_name: info.name, section: e.section || "workorders", action: String(e.action).slice(0, 200), record: String(e.record).slice(0, 200) }));
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await storage.get("activitylog");
    if (await storage.put("activitylog", [...fresh, ...cur.list].slice(0, 500), cur.updatedAt)) return;
  }
}

// Dedicated close action. Only the closing fields change; the work order is never rewritten from client data.
async function handleCloseWorkOrder({ headers, actor, parsed, storage, now, ctxFor }) {
  if (!policy.can(actor.role, "workorder.close")) return reply(headers, 403, { error: "forbidden" });
  const woId = typeof parsed.wo_id === "string" ? parsed.wo_id : "";
  if (!woId || woId.length > 80) return reply(headers, 400, { error: "wo_id_required" });
  const note = typeof parsed.note === "string" ? parsed.note.slice(0, 300) : "";
  const info = await actorInfo(storage, actor);
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await storage.get("workorders");
    const wo = cur.list.find((w) => w && w.wo_id === woId);
    // a missing order and an order outside the actor's scope look the same (no existence leak)
    if (!wo || !guard.inScope(actor, "workorders", wo, await ctxFor())) return reply(headers, 404, { error: "work_order_not_found" });
    if (wo.status === "مكتمل") return reply(headers, 409, { error: "already_closed" });
    const open = ((await storage.get("stockissues")).list || []).filter((i) => i && i.wo_id === woId && (i.status === "requested" || i.status === "approved"));
    if (open.length && parsed.acknowledge_open_issues !== true) {
      return reply(headers, 409, { error: "open_issue_requests", open_issues: open.map((i) => ({ issue_id: i.issue_id, status: i.status })) });
    }
    const closedAt = new Date(now()).toISOString();
    const next = { ...wo, status: "مكتمل", closed_at: closedAt, closed_by: actor.userId, closed_by_name: info.name };
    if (note) next.close_note = note; else delete next.close_note;
    if (open.length) next.closed_with_open_issues = open.map((i) => i.issue_id); else delete next.closed_with_open_issues;
    if (await storage.put("workorders", cur.list.map((w) => (w === wo ? next : w)), cur.updatedAt)) {
      try { await appendActivity(storage, info, now(), [{ action: open.length ? "إغلاق أمر عمل (مع طلب صرف غير منفذ)" : "إغلاق أمر عمل", record: woId }]); } catch (_) { /* ignore */ }
      return reply(headers, 200, { ok: true, closed_at: closedAt, closed_by: actor.userId, closed_by_name: info.name });
    }
  }
  return reply(headers, 409, { error: "concurrent_change" });
}

// Durable "this item operation was applied" markers. Kept in stockmeta (a key the OLD server never rewrites) so a lost-reply resend is still
// recognised after the old server rebuilt the item record without its `ops`. Best effort: the primary record of the operation is the item itself.
async function writeItemOpMarkers(storage, marks) {
  if (!marks.length) return;
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const cur = await storage.get("stockmeta");
      const list = cur.list.map((m) => ({ ...m })); let changed = false;
      for (const mk of marks) {
        let m = list.find((x) => x.item_id === mk.item_id);
        if (!m) { m = { item_id: mk.item_id, site_id: mk.site_id, rev: 0, archived: false, deleted: false, brand: "", origin_country: "", description: "", alt_part_nos: [], edits: [] }; list.push(m); }
        const ops = Array.isArray(m.item_ops) ? m.item_ops : [];
        if (!ops.includes(mk.op)) { m.item_ops = [...ops, mk.op].slice(-30); changed = true; }
      }
      if (!changed || (await storage.put("stockmeta", list, cur.updatedAt))) return;
    }
  } catch (_) { /* best effort */ }
}

async function handleStockWrite({ headers, actor, key, value, partial, storage, now, env, pushRequest }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await storage.get(key); // the written key is pinned by compare-and-set; the others are read AFTER it
    const [items, ledger, workorders, equipment, users0, issues0, meta] = await Promise.all(["stockitems", "stockledger", "workorders", "equipment", "users", "stockissues", "stockmeta"].map(async (k) => (await storage.get(k)).list));
    const equipmentSite = new Map(equipment.map((e) => [e.equipment_id, e.site_id]));
    const result = stock.mergeWrite({ actor, key, serverList: cur.list, clientList: value, ctx: { items, ledger, workorders, equipmentSite, users: users0, issues: issues0, meta }, now: now(), partial });
    if (!result.ok) return reply(headers, result.status, { error: result.error });
    const extra = {};
    if (result.converted && result.converted.length) extra.converted_to_archive = result.converted;
    if (result.dups) extra.duplicate = true;
    // nothing new to write (every operation was already applied): a retry after a lost reply ends here with no second effect
    // canonical comparison: JSONB does not keep key order, so a plain JSON.stringify of equal data can differ
    if (stock.stable(result.merged) === stock.stable(cur.list)) {
      // a resend of an item edit that is already stored: make sure its durable marker exists too (heals a marker write that failed the first time)
      if (key === "stockitems" && result.dups && Array.isArray(value)) {
        const byId = new Map(cur.list.map((r) => [r && r.item_id, r]));
        await writeItemOpMarkers(storage, value.filter((r) => r && typeof r.op_id === "string" && byId.has(r.item_id) && (byId.get(r.item_id).ops || []).includes(r.op_id)).map((r) => ({ item_id: r.item_id, site_id: String(byId.get(r.item_id).site_id), op: r.op_id })));
      }
      return reply(headers, 200, { ok: true, ...extra });
    }
    if (!(await storage.put(key, result.merged, cur.updatedAt))) continue;
    if (key === "stockitems") await writeItemOpMarkers(storage, stock.itemOpMarkers(cur.list, result.merged));
    // an item archived between validation and commit must not keep a brand-new request (the two keys cannot be changed in one step)
    let toNotify = result.merged;
    if (key === "stockissues") {
      const oldIds = new Set(cur.list.map((r) => r && r.issue_id));
      const fresh0 = result.merged.filter((r) => r && !oldIds.has(r.issue_id) && r.status === "requested" && r.kind !== "writeoff" && r.kind !== "reversal");
      if (fresh0.length) {
        const meta1 = (await storage.get("stockmeta")).list, byItem = new Map(items.map((i) => [i.item_id, i]));
        const bad = fresh0.filter((r) => r.lines.some((l) => !stock.isActiveItem(byItem.get(l.item_id), meta1)));
        if (bad.length) {
          const badIds = new Set(bad.map((r) => r.issue_id));
          toNotify = result.merged.filter((r) => !badIds.has(r.issue_id));
          for (let a2 = 0; a2 < 3; a2++) {
            const c2 = await storage.get("stockissues"); const iso = new Date(now()).toISOString();
            const next = c2.list.map((r) => (r && badIds.has(r.issue_id) && r.status === "requested" ? { ...r, status: "cancelled", cancelled_by: "system", cancelled_at: iso, cancel_reason: "item_archived", updated_at: iso } : r));
            if (JSON.stringify(next) === JSON.stringify(c2.list) || (await storage.put("stockissues", next, c2.updatedAt))) break;
          }
          return reply(headers, 409, { error: "item_archived", cancelled: true, issue_ids: [...badIds] });
        }
      }
    }
    if (key === "stockissues" || key === "stockledger") {
      try { // best effort: a notification failure must never fail or roll back the stock operation
        const users = users0;
        const issues = key === "stockissues" ? result.merged : issues0;
        const led = key === "stockledger" ? result.merged : ledger;
        const fresh = [...(key === "stockissues" ? stock.deriveNotifications(cur.list, toNotify, users, items, now()) : []), ...stock.lowStockNotifications(issues, led, items, users, now())];
        await appendNotifications(storage, fresh);
        await pushNotifications({ env, storage, notes: fresh, pushRequest });
      } catch (_) { /* ignore */ }
    }
    return reply(headers, 200, { ok: true, ...extra });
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
        if (stock.isStockKey(key)) return reply(headers, 200, { key, value: fin.redactList(actor, key, stock.filterRead(actor, key, list)) });
        if (key === comp.COMP_KEY) return reply(headers, 200, { key, value: fin.redactList(actor, key, comp.filterRead(actor, list, { users: (await storage.get("users")).list })) });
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
        if (parsed && parsed.op === "close_workorder") return handleCloseWorkOrder({ headers, actor, parsed, storage, now, ctxFor });
        const { key, value } = parsed || {};
        const partial = !!(parsed && parsed.partial === true && stock.isStockKey(key));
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
        if (stock.isStockKey(key)) return handleStockWrite({ headers, actor, key, value, partial, storage, now, env, pushRequest });
        const info = key === "workorders" ? await actorInfo(storage, actor) : null;
        for (let attempt = 0; attempt < 3; attempt++) {
          const cur = await storage.get(key);
          const result = await guard.mergeWrite({ actor, collection: key, serverList: cur.list, clientList: value, ctx: guard.SCOPED.has(key) ? await ctxFor() : null, now: now(), actorName: info ? info.name : "" });
          if (!result.ok) return reply(headers, result.status, { error: result.error });
          if (await storage.put(key, result.merged, cur.updatedAt)) {
            if (info && result.events && result.events.length) { try { await appendActivity(storage, info, now(), result.events.map((e) => ({ ...e, section: "workorders" }))); } catch (_) { /* ignore */ } }
            return reply(headers, 200, { ok: true });
          }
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
        user: { user_id: u.user_id, username: u.username, full_name: u.full_name, role_name: u.role_name, site_id: u.site_id, workshop: u.workshop || "", caps: policy.capsFor(LEGACY_TO_APPROVED[u.role_name]) },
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
