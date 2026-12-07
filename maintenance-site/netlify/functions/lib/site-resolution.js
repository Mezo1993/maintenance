"use strict";

// Design-stage collection/site resolver.
// Pure helper only: not wired to the live Netlify handler.
// Callers must supply authoritative persisted relationship maps and canonical site IDs.
// Never pass request-body identity, role, membership, or unverified relationship data.
const EQUIPMENT_LINKED = new Set([
  "workorders",
  "pmplans",
  "purchaserequests",
  "spareparts",
  "readings",
]);

const GLOBAL_RESTRICTED = new Set(["sites", "activitylog"]);

function lookup(map, id) {
  if (!map || typeof id !== "string" || !id) return null;
  if (map instanceof Map) return map.get(id) || null;
  if (typeof map === "object" && Object.prototype.hasOwnProperty.call(map, id)) {
    return map[id] || null;
  }
  return null;
}

function unresolved(reason) {
  return { kind: "unresolved", reason };
}

function conflict(reason) {
  return { kind: "conflict", reason };
}

function single(siteId) {
  return { kind: "single_site", siteIds: [siteId] };
}

function resolveCollectionSite({
  collection,
  record,
  validSiteIds,
  equipmentById,
  accessoryById,
} = {}) {
  if (typeof collection !== "string" || !collection ||
      !record || typeof record !== "object" || Array.isArray(record) ||
      !Array.isArray(validSiteIds) ||
      !validSiteIds.every((id) => typeof id === "string" && id.length > 0)) {
    return unresolved("invalid_context");
  }

  if (GLOBAL_RESTRICTED.has(collection)) {
    return { kind: "global_restricted", reason: "global_resource_requires_separate_permission" };
  }

  const validSites = new Set(validSiteIds);
  const recordSite = typeof record.site_id === "string" && record.site_id
    ? record.site_id : null;
  const requireValidSite = (siteId, field) => {
    if (!siteId) return unresolved("missing_" + field);
    if (!validSites.has(siteId)) return unresolved("unknown_" + field);
    return null;
  };

  if (collection === "equipment") {
    return requireValidSite(recordSite, "site_id") || single(recordSite);
  }

  if (EQUIPMENT_LINKED.has(collection)) {
    const equipmentId = typeof record.equipment_id === "string" ? record.equipment_id : "";
    if (equipmentId) {
      const equipment = lookup(equipmentById, equipmentId);
      if (!equipment) return unresolved("equipment_not_found");
      const linkedSite = typeof equipment.site_id === "string" ? equipment.site_id : "";
      const invalidLinkedSite = requireValidSite(linkedSite, "linked_equipment_site");
      if (invalidLinkedSite) return invalidLinkedSite;
      if (recordSite && recordSite !== linkedSite) {
        return conflict("record_site_differs_from_equipment_site");
      }
      return single(linkedSite);
    }
    return requireValidSite(recordSite, "site_id") || single(recordSite);
  }

  if (collection === "accessories") {
    const direct = requireValidSite(recordSite, "site_id");
    if (direct) return direct;
    if (record.equipment_id) {
      const equipment = lookup(equipmentById, record.equipment_id);
      if (!equipment) return unresolved("equipment_not_found");
      if (equipment.site_id !== recordSite) {
        return conflict("accessory_site_differs_from_equipment_site");
      }
    }
    return single(recordSite);
  }

  if (collection === "invoices") {
    const direct = requireValidSite(recordSite, "site_id");
    if (direct) return direct;
    if (record.equipment_ids !== undefined && !Array.isArray(record.equipment_ids)) {
      return unresolved("invalid_equipment_ids");
    }
    const equipmentIds = record.equipment_ids || [];
    if (!equipmentIds.every((id) => typeof id === "string" && id.length > 0)) {
      return unresolved("invalid_equipment_ids");
    }
    for (const equipmentId of equipmentIds) {
      const equipment = lookup(equipmentById, equipmentId);
      if (!equipment) return unresolved("invoice_equipment_not_found");
      if (equipment.site_id !== recordSite) {
        return conflict("invoice_equipment_site_mismatch");
      }
    }
    return single(recordSite);
  }

  if (collection === "transfers") {
    const fromSite = typeof record.from_site_id === "string" ? record.from_site_id : "";
    const toSite = typeof record.to_site_id === "string" ? record.to_site_id : "";
    const invalidFrom = requireValidSite(fromSite, "from_site_id");
    if (invalidFrom) return invalidFrom;
    const invalidTo = requireValidSite(toSite, "to_site_id");
    if (invalidTo) return invalidTo;
    if (Boolean(record.equipment_id) === Boolean(record.accessory_id)) {
      return unresolved("transfer_asset_missing_or_ambiguous");
    }
    if (record.equipment_id) {
      const equipment = lookup(equipmentById, record.equipment_id);
      if (!equipment) return unresolved("transfer_equipment_not_found");
      const currentSite = typeof equipment.site_id === "string" ? equipment.site_id : "";
      const invalidCurrentSite = requireValidSite(currentSite, "transfer_asset_current_site");
      if (invalidCurrentSite) return invalidCurrentSite;
      if (currentSite !== fromSite) {
        return conflict("transfer_source_differs_from_equipment_current_site");
      }
    }
    if (record.accessory_id) {
      const accessory = lookup(accessoryById, record.accessory_id);
      if (!accessory) return unresolved("transfer_accessory_not_found");
      const currentSite = typeof accessory.site_id === "string" ? accessory.site_id : "";
      const invalidCurrentSite = requireValidSite(currentSite, "transfer_asset_current_site");
      if (invalidCurrentSite) return invalidCurrentSite;
      if (currentSite !== fromSite) {
        return conflict("transfer_source_differs_from_accessory_current_site");
      }
      if (accessory.equipment_id) {
        const equipment = lookup(equipmentById, accessory.equipment_id);
        if (!equipment) return unresolved("transfer_accessory_equipment_not_found");
        const equipmentSite = typeof equipment.site_id === "string" ? equipment.site_id : "";
        const invalidEquipmentSite = requireValidSite(equipmentSite, "transfer_linked_equipment_site");
        if (invalidEquipmentSite) return invalidEquipmentSite;
        if (equipmentSite !== currentSite) {
          return conflict("transfer_accessory_equipment_site_mismatch");
        }
      }
    }
    return { kind: "multi_site", siteIds: [...new Set([fromSite, toSite])] };
  }

  if (collection === "users") {
    return requireValidSite(recordSite, "site_id") || single(recordSite);
  }

  return unresolved("unsupported_collection");
}

module.exports = { resolveCollectionSite };
