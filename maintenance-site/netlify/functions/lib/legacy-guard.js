"use strict";
// Compatibility-mode authorization for the legacy whole-collection data API.
// It reproduces what the shipped UI enforces today (site isolation, rank gates) on the SERVER, and adds the
// owner decisions of 2026-12-09: deletion only for «مدير الصيانة»; role changes only by «مدير النظام».
// Clients send the list THEY can see; the server merges it into the full list and never trusts scope claims.
const { RANK } = require("./legacy-principal");
const { hashPassword } = require("./password");
const fin = require("./financial-policy");

const ID_FIELD = {
  users: "user_id", equipment: "equipment_id", workorders: "wo_id", pmplans: "pm_id",
  purchaserequests: "pr_id", transfers: "transfer_id", spareparts: "part_id", accessories: "acc_id",
  readings: "reading_id", invoices: "invoice_id", sites: "site_id", activitylog: "id",
};
const SCOPED = new Set(["equipment", "workorders", "pmplans", "purchaserequests", "transfers", "spareparts", "accessories", "readings", "invoices"]);
const DELETE_ROLE = "مدير الصيانة";
const ADMIN_ROLE = "مدير النظام";
const LOG_FIELDS = ["id", "at", "by", "by_name", "section", "action", "record"];
const MAX_LOG = 500;
const MAX_NEW_LOG = 50;

const isImageKey = (k) => /^invimg-INV-[A-Z0-9]{7}$/.test(k) || /^spimg-SP-[A-Z0-9]{7}$/.test(k);
const rankOf = (actor) => (RANK[actor.role] === undefined ? 0 : RANK[actor.role]);
const isAdminUser = (u) => u && (u.role_name === "أدمن" || u.role_name === ADMIN_ROLE);

function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}

function buildContext({ equipment = [], accessories = [], transfers = [] } = {}) {
  const equipmentSite = new Map(); equipment.forEach((e) => e && e.equipment_id && equipmentSite.set(e.equipment_id, e.site_id));
  const accessorySite = new Map(); accessories.forEach((a) => a && a.acc_id && accessorySite.set(a.acc_id, a.site_id));
  return { equipmentSite, accessorySite, transfers };
}

const present = (s) => s !== undefined && s !== null && s !== "";

function inScope(actor, collection, rec, ctx) {
  if (rankOf(actor) >= 3) return true;
  const mine = actor.siteIds.map(String);
  const is = (s) => present(s) && mine.includes(String(s));
  if (collection === "transfers") {
    return [rec.from_site_id, rec.to_site_id, ctx.equipmentSite.get(rec.equipment_id), ctx.accessorySite.get(rec.accessory_id)].some(is);
  }
  if (collection === "equipment" || collection === "accessories" || collection === "invoices") return is(rec.site_id);
  const es = rec.equipment_id ? ctx.equipmentSite.get(rec.equipment_id) : undefined;
  return present(es) ? is(es) : is(rec.site_id);
}

function sanitizeUser(u) { const { password, password_hash, passwordHash, ...rest } = u; return rest; }

// ---------- READ ----------
function filterRead(actor, collection, list, ctx) {
  const rank = rankOf(actor);
  if (isImageKey(collection)) return fin.canReadImageKey(actor, collection) ? { ok: true, list } : { ok: false, status: 403, error: "forbidden" };
  if (collection === "users") {
    if (rank < 3) return { ok: false, status: 403, error: "forbidden" };
    const visible = actor.role === ADMIN_ROLE ? list : list.filter((u) => !isAdminUser(u));
    return { ok: true, list: visible.map(sanitizeUser) };
  }
  if (collection === "sites") return { ok: true, list };
  if (collection === "activitylog") return { ok: true, list: rank >= 3 ? list : [] };
  if (SCOPED.has(collection)) return { ok: true, list: fin.redactList(actor, collection, rank >= 3 ? list : list.filter((r) => inScope(actor, collection, r, ctx))) };
  return { ok: false, status: 400, error: "unsupported key" };
}

// ---------- WRITE ----------
const fail = (status, error) => ({ ok: false, status, error });

function validateShape(collection, clientList) {
  const idf = ID_FIELD[collection];
  if (!Array.isArray(clientList)) return "value must be an array";
  const seen = new Set();
  for (const r of clientList) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return "records must be objects";
    const id = r[idf];
    if (typeof id !== "string" || !id) return "record id missing";
    if (seen.has(id)) return "duplicate record id";
    seen.add(id);
  }
  return "";
}

// Closing identity is written by the SERVER only. Whatever the client sends in these fields is ignored.
const CLOSE_FIELDS = ["closed_at", "closed_by", "closed_by_name", "close_note", "closed_with_open_issues"];
const WO_CLOSED = "مكتمل";

// Applies server-owned closing fields to a work order that came from the client.
// - transition to closed (or created as closed): stamp closed_at / closed_by / closed_by_name with server values
// - already closed on the server: keep the server's closing fields untouched (client cannot forge or erase them)
// - not closed: closing fields are removed (reopen)
function stampWorkOrder(rec, old, { actor, actorName, now }) {
  const out = { ...rec };
  for (const f of CLOSE_FIELDS) delete out[f];
  const wasClosed = !!old && old.status === WO_CLOSED;
  if (rec.status !== WO_CLOSED) return { rec: out, event: wasClosed ? "إعادة فتح أمر عمل" : "" };
  if (wasClosed) { for (const f of CLOSE_FIELDS) if (old[f] !== undefined) out[f] = old[f]; return { rec: out, event: "" }; }
  out.closed_at = new Date(now).toISOString();
  out.closed_by = actor.userId;
  out.closed_by_name = String(actorName || actor.userId).slice(0, 80);
  return { rec: out, event: "إغلاق أمر عمل" };
}

async function mergeWrite({ actor, collection, serverList, clientList, ctx, now = Date.now(), actorName = "" }) {
  const rank = rankOf(actor);
  const server = Array.isArray(serverList) ? serverList : [];

  // Owner decision 2026-12-10: no new images in the system (invoice number and details are the record; paper copies are kept by the storekeeper).
  // Existing images stay readable and are included in backups; nothing can be uploaded or overwritten any more.
  if (isImageKey(collection)) return fail(403, "images_disabled");

  if (collection === "activitylog") {
    if (!Array.isArray(clientList)) return fail(400, "value must be an array");
    const have = new Set(server.map((e) => e && e.id));
    const fresh = [];
    for (const e of clientList) {
      if (!e || typeof e !== "object" || typeof e.id !== "string" || !e.id || have.has(e.id)) continue;
      const clean = {}; LOG_FIELDS.forEach((f) => { if (typeof e[f] === "string") clean[f] = e[f].slice(0, 200); });
      fresh.push(clean);
    }
    if (fresh.length > MAX_NEW_LOG) return fail(400, "too many new log entries");
    return { ok: true, merged: [...fresh, ...server].slice(0, MAX_LOG) };
  }

  const shape = validateShape(collection, clientList);
  if (shape) return fail(400, shape);
  const idf = ID_FIELD[collection];
  // a redacted actor never overwrites hidden financial fields: stored values are re-attached, client values ignored
  const srvById0 = new Map(server.map((r) => [r[idf], r]));
  clientList = clientList.map((r) => fin.protectWrite(actor, collection, srvById0.get(r[idf]), r));
  const clientById = new Map(clientList.map((r) => [r[idf], r]));

  if (collection === "sites") {
    if (rank < 3) return fail(403, "forbidden");
    const removed = server.some((r) => !clientById.has(r[idf]));
    if (removed && actor.role !== DELETE_ROLE) return fail(403, "delete_not_allowed");
    return { ok: true, merged: clientList };
  }

  if (collection === "users") return mergeUsers({ actor, rank, server, clientList, clientById, idf });

  if (!SCOPED.has(collection)) return fail(400, "unsupported key");
  if (rank < 1 || actor.role === "أمين المستودع") return fail(403, "forbidden");

  const visible = server.filter((r) => inScope(actor, collection, r, ctx));
  const visibleIds = new Set(visible.map((r) => r[idf]));
  const serverById = new Map(server.map((r) => [r[idf], r]));

  for (const [id, rec] of clientById) {
    const old = serverById.get(id);
    if (old && !visibleIds.has(id)) return fail(403, "site_scope_denied");
    if (old && stable(old) === stable(rec)) continue;
    if (inScope(actor, collection, rec, ctx)) continue;
    // allowed only as the completion of a recorded transfer to another site
    const movable = collection === "equipment" || collection === "accessories";
    const key = collection === "equipment" ? "equipment_id" : "accessory_id";
    const moved = movable && old && ctx.transfers.some((t) => t && t[key] === id && String(t.to_site_id) === String(rec.site_id));
    if (!moved) return fail(403, "site_scope_denied");
  }
  const deleted = visible.filter((r) => !clientById.has(r[idf]));
  if (deleted.length && actor.role !== DELETE_ROLE) return fail(403, "delete_not_allowed");

  const merged = [];
  for (const r of server) {
    if (!visibleIds.has(r[idf])) merged.push(r);
    else if (clientById.has(r[idf])) merged.push(clientById.get(r[idf]));
  }
  for (const r of clientList) if (!serverById.has(r[idf])) merged.push(r);
  if (collection !== "workorders") return { ok: true, merged };

  // work orders: the server owns the closing fields and reports close / reopen events for the activity log
  const events = [];
  const stamped = merged.map((r) => {
    if (clientById.get(r[idf]) !== r) return r; // records the client could not see or did not send stay exactly as stored
    const { rec, event } = stampWorkOrder(r, serverById.get(r[idf]), { actor, actorName, now });
    if (event) events.push({ action: event, record: r[idf] });
    return rec;
  });
  return { ok: true, merged: stamped, events };
}

async function mergeUsers({ actor, rank, server, clientList, clientById, idf }) {
  if (rank < 3) return fail(403, "forbidden");
  const isAdmin = actor.role === ADMIN_ROLE;
  const hidden = isAdmin ? [] : server.filter(isAdminUser);
  const hiddenIds = new Set(hidden.map((u) => u[idf]));
  const serverById = new Map(server.map((u) => [u[idf], u]));
  const out = new Map();

  for (const [id, rec] of clientById) {
    if (hiddenIds.has(id)) return fail(403, "forbidden");
    const old = serverById.get(id);
    const { password, password_hash, passwordHash, ...profile } = rec;
    const role = profile.role_name;
    if (!isAdmin && isAdminUser(profile)) return fail(403, "role_change_denied");
    if (old) {
      if (old.role_name !== role && !isAdmin) return fail(403, "role_change_denied");
      const next = { ...profile };
      if (old.password !== undefined) next.password = old.password;
      if (old.password_hash !== undefined) next.password_hash = old.password_hash;
      if (typeof password === "string" && password.length > 0) {
        if (password.length < 8) return fail(400, "password_too_short");
        next.password_hash = await hashPassword(password);
        delete next.password; // new credentials are never stored in plaintext
      }
      out.set(id, next);
    } else {
      if (!isAdmin && (RANK[require("./legacy-principal").LEGACY_TO_APPROVED[role]] === undefined || RANK[require("./legacy-principal").LEGACY_TO_APPROVED[role]] >= 3)) {
        return fail(403, "role_change_denied");
      }
      if (typeof password !== "string" || password.length < 8) return fail(400, "password_too_short");
      const next = { ...profile, password_hash: await hashPassword(password) };
      out.set(id, next);
    }
  }
  const deleted = server.filter((u) => !hiddenIds.has(u[idf]) && !clientById.has(u[idf]));
  if (deleted.length && actor.role !== DELETE_ROLE) return fail(403, "delete_not_allowed");
  if (deleted.some((u) => u[idf] === actor.userId)) return fail(403, "cannot_delete_self");

  const merged = [];
  for (const u of server) {
    if (hiddenIds.has(u[idf])) merged.push(u);
    else if (out.has(u[idf])) merged.push(out.get(u[idf]));
  }
  for (const [id, rec] of out) if (!serverById.has(id)) merged.push(rec);
  if (server.some(isAdminUser) && !merged.some(isAdminUser)) return fail(403, "last_admin_protected");
  return { ok: true, merged };
}

module.exports = { ID_FIELD, SCOPED, DELETE_ROLE, buildContext, filterRead, mergeWrite, inScope, isImageKey };
