"use strict";
// Engines / gearboxes tracked as independent assemblies (by serial number), not as part of an equipment record.
// A component record carries an append-only history; every state change appends exactly the entries the server
// itself builds (actor, time and names are never taken from the client). Nothing is ever deleted.
const COMP_KEY = "components";
const KINDS = ["محرك", "جيربوكس"];
const ST = { WORKSHOP: "في الورشة", READY: "جاهز", INSTALLED: "مركّب", SCRAPPED: "مستبعد" };
const ROLES_WRITE = ["مسؤول الصيانة", "مهندس الصيانة", "مدير الصيانة", "مدير النظام"];
const allSites = (a) => a.role === "مدير الصيانة" || a.role === "مدير النظام";
const mine = (a) => a.siteIds.map(String);
const fail = (status, error) => ({ ok: false, status, error });
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const overhaulStaff = (a, ctx) => { const u = ((ctx && ctx.users) || []).find((x) => x && x.user_id === a.userId); return !!u && u.workshop === "العمرات"; };
const inScope = (a, c, ctx) => allSites(a) || overhaulStaff(a, ctx) || [c.site_id, c.owner_site_id].some((s) => s !== undefined && s !== null && s !== "" && mine(a).includes(String(s)));
const normSerial = (s) => String(s).trim().toLowerCase().replace(/\s+/g, "");

function filterRead(actor, list, ctx) { return list.filter((c) => c && inScope(actor, c, ctx)); }

function nameOf(ctx, actor) { const u = (ctx.users || []).find((x) => x && x.user_id === actor.userId); return u ? String(u.full_name || u.username || actor.userId).slice(0, 80) : actor.userId; }

function mergeWrite({ actor, serverList, clientList, ctx, now = Date.now() }) {
  if (!ROLES_WRITE.includes(actor.role)) return fail(403, "forbidden");
  if (!Array.isArray(clientList)) return fail(400, "value must be an array");
  const server = Array.isArray(serverList) ? serverList : [];
  const byId = new Map(server.map((c) => [c.comp_id, c]));
  const eqSite = new Map((ctx.equipment || []).map((e) => [e.equipment_id, e.site_id]));
  const at = new Date(now).toISOString(), by = actor.userId, by_name = nameOf(ctx, actor);
  const next = new Map(); const seen = new Set();

  const entryOf = (e, extra = {}) => ({ at, by, by_name, type: e.type, note: str(e.note, 300), ...(e.wo_id ? { wo_id: str(e.wo_id, 40) } : {}), ...extra });

  for (const c of clientList) {
    if (!isObj(c) || typeof c.comp_id !== "string" || !c.comp_id || seen.has(c.comp_id)) return fail(400, "invalid record");
    seen.add(c.comp_id);
    const old = byId.get(c.comp_id);
    if (old && !inScope(actor, old, ctx)) return fail(403, "site_scope_denied");
    if (old && JSON.stringify(old) === JSON.stringify(c)) continue;
    const hist = Array.isArray(c.history) ? c.history : null;
    if (!hist) return fail(400, "history_required");

    if (!old) { // ---- create
      if (!KINDS.includes(c.kind)) return fail(400, "invalid_kind");
      const serial = str(c.serial, 60).trim();
      if (serial.length < 2) return fail(400, "serial_required");
      if (server.some((x) => x.kind === c.kind && normSerial(x.serial) === normSerial(serial)) ||
          [...next.values()].some((x) => x.kind === c.kind && normSerial(x.serial) === normSerial(serial))) return fail(409, "duplicate_serial");
      if (![ST.WORKSHOP, ST.READY, ST.INSTALLED].includes(c.status)) return fail(400, "invalid_status");
      if (hist.length !== 1 || hist[0].type !== "created") return fail(400, "bad_history");
      let site = allSites(actor) ? str(c.site_id, 60) : String(actor.siteIds[0] || "");
      let equipment_id = "", owner = site;
      if (c.status === ST.INSTALLED) {
        if (!eqSite.has(c.equipment_id)) return fail(400, "equipment_not_found");
        equipment_id = c.equipment_id; site = owner = String(eqSite.get(c.equipment_id));
        if (!allSites(actor) && !mine(actor).includes(site)) return fail(403, "site_scope_denied");
      }
      if (!site) return fail(400, "site_required");
      next.set(c.comp_id, { comp_id: c.comp_id, kind: c.kind, serial, model: str(c.model, 80), site_id: site, owner_site_id: owner, status: c.status,
        equipment_id, last_equipment_id: "", notes: str(c.notes, 300), history: [entryOf(hist[0], equipment_id ? { equipment_id } : {})] });
      continue;
    }

    // ---- update: identity is immutable, history is append-only
    if (c.kind !== old.kind || c.serial !== old.serial) return fail(400, "immutable_field_changed");
    if (hist.length < old.history.length || JSON.stringify(hist.slice(0, old.history.length)) !== JSON.stringify(old.history)) return fail(400, "history_is_append_only");
    const added = hist.slice(old.history.length);
    if (added.length > 2) return fail(400, "too_many_entries");
    const rec = { ...old, model: str(c.model, 80), notes: str(c.notes, 300) };
    const types = added.map((e) => e && e.type);
    const only = (t) => added.length === 1 && types[0] === t;

    if (c.status === old.status) {
      if (!added.every((e) => ["part_swap", "note"].includes(e && e.type))) return fail(403, "forbidden_transition");
      for (const e of added) {
        if (e.type === "part_swap") {
          const d = isObj(e.detail) ? e.detail : {};
          if (!str(d.part, 120).trim() || !byId.has(d.from_comp) || !byId.has(d.to_comp) || d.from_comp === d.to_comp) return fail(400, "invalid_part_swap");
          rec.history = [...(rec.history), entryOf(e, { detail: { part: str(d.part, 120).trim(), part_serial: str(d.part_serial, 60), qty: Number(d.qty) > 0 ? Number(d.qty) : 1, from_comp: d.from_comp, to_comp: d.to_comp } })];
        } else rec.history = [...rec.history, entryOf(e)];
      }
      next.set(c.comp_id, rec); continue;
    }

    const from = old.status, to = c.status;
    if (from === ST.INSTALLED && to === ST.WORKSHOP && only("received")) {
      rec.status = to; rec.last_equipment_id = old.equipment_id; rec.equipment_id = "";
      rec.site_id = allSites(actor) ? str(c.site_id, 60) || old.site_id : String(actor.siteIds[0] || old.site_id);
      rec.history = [...old.history, entryOf(added[0], { from_equipment_id: old.equipment_id })];
    } else if (from === ST.WORKSHOP && to === ST.READY && only("ready")) {
      rec.status = to; rec.history = [...old.history, entryOf(added[0])];
    } else if (from === ST.READY && to === ST.WORKSHOP && only("reopened")) {
      rec.status = to; rec.history = [...old.history, entryOf(added[0])];
    } else if (from === ST.READY && to === ST.INSTALLED && only("installed")) {
      if (!eqSite.has(c.equipment_id)) return fail(400, "equipment_not_found");
      rec.status = to; rec.equipment_id = c.equipment_id; rec.site_id = rec.owner_site_id = String(eqSite.get(c.equipment_id));
      rec.history = [...old.history, entryOf(added[0], { equipment_id: c.equipment_id, ...(old.last_equipment_id ? { from_equipment_id: old.last_equipment_id } : {}) })];
    } else if ([ST.WORKSHOP, ST.READY, ST.INSTALLED].includes(from) && to === ST.SCRAPPED && only("scrapped")) {
      if (!str(added[0].note, 300).trim()) return fail(400, "scrap_reason_required");
      rec.status = to; rec.last_equipment_id = from === ST.INSTALLED ? old.equipment_id : old.last_equipment_id; rec.equipment_id = "";
      rec.history = [...old.history, entryOf(added[0], from === ST.INSTALLED ? { from_equipment_id: old.equipment_id } : {})];
    } else return fail(403, "forbidden_transition");
    next.set(c.comp_id, rec);
  }
  if (server.some((c) => !seen.has(c.comp_id) && inScope(actor, c))) return fail(403, "delete_not_allowed");

  const merged = server.map((c) => next.get(c.comp_id) || c);
  for (const [id, c] of next) if (!byId.has(id)) merged.push(c);
  // one component per kind per equipment at any time
  const used = new Map();
  for (const c of merged) {
    if (c.status !== ST.INSTALLED) continue;
    const k = c.kind + "|" + c.equipment_id;
    if (used.has(k)) return fail(409, "equipment_already_has_this_component");
    used.set(k, c.comp_id);
  }
  return { ok: true, merged };
}

module.exports = { ROLES_WRITE, COMP_KEY, KINDS, ST, filterRead, mergeWrite };
