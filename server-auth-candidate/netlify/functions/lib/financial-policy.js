"use strict";
// Server-side financial redaction (owner decision 2026-12-27, Phase 2). Authoritative: the UI only hides what the server never sent.
//  - Technician and maintenance supervisor: no money value in ANY collection, no invoice / spare-part images.
//  - Storekeeper: keeps purchase invoices and receipt prices (spareparts / invoices) but never sees work-order cost.
//  - Every other role: unchanged.
// Redaction is applied on the READ path only. Stored values are never deleted or changed: on a write by a redacted actor the
// hidden fields of the stored record are restored from the server copy and any client-supplied value for them is ignored.
const policy = require("./role-policy");

const norm = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, "");
const set = (...names) => new Set(names.map(norm));

// money-like keys removed everywhere (recursively) for fully restricted roles
const GENERIC = set("price", "unit_price", "last_price", "last_price_date", "cost", "unit_cost", "total_cost", "labor_cost", "parts_cost", "material_cost", "repair_cost",
  "purchaseValue", "purchase_value", "purchase_price", "vat", "subtotal", "total_price", "estimated_cost", "estimated_price", "line_total", "grand_total", "total_amount");
// money keys that are only unambiguous inside these collections
const PER_COLLECTION = {
  spareparts: set("total", "amount"),
  invoices: set("total", "amount"),
  purchaserequests: set("total", "amount"),
  workorders: set("total", "amount"),
};
const IMAGE_FIELDS = { spareparts: set("image", "invoice_image", "image_key"), invoices: set("image", "invoice_image", "image_key") };
// the only thing the storekeeper must not see: work-order cost
const WORKORDER_COST = set("cost", "unit_cost", "total_cost", "labor_cost", "parts_cost", "material_cost", "repair_cost");

const isMoneyImageKey = (k) => /^invimg-INV-[A-Z0-9]{7}$/.test(k) || /^spimg-SP-[A-Z0-9]{7}$/.test(k);

// -> Set of normalised keys to hide for this actor and collection, or null when nothing is hidden
function hiddenKeys(role, collection) {
  if (policy.can(role, "finance.view")) return null;
  if (policy.can(role, "finance.receipt_prices")) { // storekeeper
    return collection === "workorders" ? WORKORDER_COST : null;
  }
  return new Set([...GENERIC, ...(PER_COLLECTION[collection] || []), ...(IMAGE_FIELDS[collection] || [])]);
}

function strip(v, keys) {
  if (Array.isArray(v)) return v.map((x) => strip(x, keys));
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v)) if (!keys.has(norm(k))) out[k] = strip(v[k], keys);
    return out;
  }
  return v;
}

// read path: returns the list as the actor may see it (new objects; stored data untouched)
function redactList(actor, collection, list) {
  const keys = hiddenKeys(actor.role, collection);
  return keys ? list.map((r) => strip(r, keys)) : list;
}

// invoice / spare-part images contain prices: closed to anyone without receipt-price visibility
const canReadImageKey = (actor, key) => !isMoneyImageKey(key) || policy.can(actor.role, "finance.receipt_prices");

// write path: re-attach hidden fields from the stored record, ignore client values for them
function reapply(server, client, keys) {
  if (Array.isArray(client)) return client.map((c, i) => (Array.isArray(server) && server.length === client.length ? reapply(server[i], c, keys) : strip(c, keys)));
  if (client && typeof client === "object") {
    const srv = server && typeof server === "object" && !Array.isArray(server) ? server : {};
    const out = {};
    for (const k of Object.keys(client)) if (!keys.has(norm(k))) out[k] = reapply(srv[k], client[k], keys);
    for (const k of Object.keys(srv)) if (keys.has(norm(k))) out[k] = srv[k];
    return out;
  }
  return client;
}
function protectWrite(actor, collection, oldRec, rec) {
  const keys = hiddenKeys(actor.role, collection);
  return keys ? reapply(oldRec || {}, rec, keys) : rec;
}

module.exports = { hiddenKeys, redactList, canReadImageKey, protectWrite, isMoneyImageKey };
