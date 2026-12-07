"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveCollectionSite } = require("../netlify/functions/lib/site-resolution");

const validSiteIds = ["SITE-A", "SITE-B"];
const equipmentById = {
  EQ1: { equipment_id: "EQ1", site_id: "SITE-A" },
  EQ2: { equipment_id: "EQ2", site_id: "SITE-B" },
};
const accessoryById = {
  ACC1: { acc_id: "ACC1", site_id: "SITE-A" },
};
const resolve = (collection, record, overrides = {}) =>
  resolveCollectionSite({
    collection, record, validSiteIds, equipmentById, accessoryById, ...overrides,
  });

test("equipment requires a canonical site ID", () => {
  assert.deepEqual(resolve("equipment", { equipment_id: "EQ3", site_id: "SITE-A" }), {
    kind: "single_site", siteIds: ["SITE-A"],
  });
  assert.equal(resolve("equipment", { site_id: "Old display name" }).reason, "unknown_site_id");
  assert.equal(resolve("equipment", {}).reason, "missing_site_id");
});

test("equipment-linked records resolve through persisted equipment", () => {
  for (const collection of ["workorders", "pmplans", "purchaserequests", "spareparts", "readings"]) {
    assert.deepEqual(resolve(collection, { equipment_id: "EQ1" }), {
      kind: "single_site", siteIds: ["SITE-A"],
    });
  }
});

test("equipment-linked records may use a valid direct site only when no equipment link exists", () => {
  assert.deepEqual(resolve("purchaserequests", { site_id: "SITE-B" }), {
    kind: "single_site", siteIds: ["SITE-B"],
  });
});

test("missing and dangling equipment relationships fail closed", () => {
  assert.equal(resolve("workorders", {}).reason, "missing_site_id");
  assert.equal(resolve("workorders", { equipment_id: "MISSING" }).reason, "equipment_not_found");
});

test("a linked equipment and record site conflict is not silently resolved", () => {
  assert.deepEqual(resolve("spareparts", {
    equipment_id: "EQ1", site_id: "SITE-B",
  }), { kind: "conflict", reason: "record_site_differs_from_equipment_site" });
});

test("equipment with an invalid canonical site is unresolved", () => {
  assert.equal(resolve("pmplans", { equipment_id: "EQ1" }, {
    equipmentById: { EQ1: { equipment_id: "EQ1", site_id: "STALE" } },
  }).reason, "unknown_linked_equipment_site");
});

test("accessories require a direct site and enforce optional equipment consistency", () => {
  assert.deepEqual(resolve("accessories", { acc_id: "ACC2", site_id: "SITE-A" }), {
    kind: "single_site", siteIds: ["SITE-A"],
  });
  assert.equal(resolve("accessories", { acc_id: "ACC2" }).reason, "missing_site_id");
  assert.deepEqual(resolve("accessories", {
    acc_id: "ACC2", site_id: "SITE-B", equipment_id: "EQ1",
  }), { kind: "conflict", reason: "accessory_site_differs_from_equipment_site" });
});

test("invoice header and every equipment association must resolve to the same site", () => {
  assert.deepEqual(resolve("invoices", {
    invoice_id: "INV1", site_id: "SITE-A", equipment_ids: ["EQ1"],
  }), { kind: "single_site", siteIds: ["SITE-A"] });
  assert.deepEqual(resolve("invoices", {
    invoice_id: "INV2", site_id: "SITE-A", equipment_ids: ["EQ1", "EQ2"],
  }), { kind: "conflict", reason: "invoice_equipment_site_mismatch" });
  assert.equal(resolve("invoices", {
    invoice_id: "INV3", site_id: "SITE-A", equipment_ids: ["MISSING"],
  }).reason, "invoice_equipment_not_found");
  assert.equal(resolve("invoices", {
    invoice_id: "INV4", site_id: "SITE-A", equipment_ids: "EQ1",
  }).reason, "invalid_equipment_ids");
});

test("invoice without equipment associations still resolves by its canonical header site", () => {
  assert.deepEqual(resolve("invoices", { invoice_id: "INV5", site_id: "SITE-B" }), {
    kind: "single_site", siteIds: ["SITE-B"],
  });
});

test("transfers require both valid endpoints and a resolvable asset", () => {
  assert.deepEqual(resolve("transfers", {
    transfer_id: "TR1", equipment_id: "EQ1", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }), { kind: "multi_site", siteIds: ["SITE-A", "SITE-B"] });
  assert.equal(resolve("transfers", {
    transfer_id: "TR2", equipment_id: "EQ1", to_site_id: "SITE-B",
  }).reason, "missing_from_site_id");
  assert.equal(resolve("transfers", {
    transfer_id: "TR3", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }).reason, "transfer_asset_missing_or_ambiguous");
  assert.equal(resolve("transfers", {
    transfer_id: "TR4", equipment_id: "MISSING", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }).reason, "transfer_equipment_not_found");
});

test("transfer site scope deduplicates same-site endpoints", () => {
  assert.deepEqual(resolve("transfers", {
    transfer_id: "TR5", accessory_id: "ACC1", from_site_id: "SITE-A", to_site_id: "SITE-A",
  }), { kind: "multi_site", siteIds: ["SITE-A"] });
});

test("equipment transfer source must match the asset's persisted current site", () => {
  assert.deepEqual(resolve("transfers", {
    transfer_id: "TR6", equipment_id: "EQ1", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }), { kind: "multi_site", siteIds: ["SITE-A", "SITE-B"] });
  assert.deepEqual(resolve("transfers", {
    transfer_id: "TR7", equipment_id: "EQ1", from_site_id: "SITE-B", to_site_id: "SITE-A",
  }), { kind: "conflict", reason: "transfer_source_differs_from_equipment_current_site" });
  assert.equal(resolve("transfers", {
    transfer_id: "TR8", equipment_id: "EQ1", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }, { equipmentById: { EQ1: { equipment_id: "EQ1" } } }).reason, "missing_transfer_asset_current_site");
  assert.equal(resolve("transfers", {
    transfer_id: "TR9", equipment_id: "EQ1", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }, { equipmentById: { EQ1: { equipment_id: "EQ1", site_id: "LEGACY" } } }).reason, "unknown_transfer_asset_current_site");
});

test("accessory transfer source and linked equipment site must be consistent", () => {
  assert.deepEqual(resolve("transfers", {
    transfer_id: "TR10", accessory_id: "ACC1", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }), { kind: "multi_site", siteIds: ["SITE-A", "SITE-B"] });
  assert.deepEqual(resolve("transfers", {
    transfer_id: "TR11", accessory_id: "ACC1", from_site_id: "SITE-B", to_site_id: "SITE-A",
  }), { kind: "conflict", reason: "transfer_source_differs_from_accessory_current_site" });
  assert.deepEqual(resolve("transfers", {
    transfer_id: "TR12", accessory_id: "ACC1", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }, { accessoryById: { ACC1: { acc_id: "ACC1", site_id: "SITE-A", equipment_id: "EQ2" } } }),
  { kind: "conflict", reason: "transfer_accessory_equipment_site_mismatch" });
  assert.equal(resolve("transfers", {
    transfer_id: "TR13", accessory_id: "ACC1", from_site_id: "SITE-A", to_site_id: "SITE-B",
  }, { accessoryById: { ACC1: { acc_id: "ACC1", equipment_id: "EQ1" } } }).reason, "missing_transfer_asset_current_site");
});

test("transfer with both asset references is rejected as ambiguous", () => {
  assert.equal(resolve("transfers", {
    transfer_id: "TR14", equipment_id: "EQ1", accessory_id: "ACC1",
    from_site_id: "SITE-A", to_site_id: "SITE-B",
  }).reason, "transfer_asset_missing_or_ambiguous");
});

test("user membership requires an exact canonical site ID", () => {
  assert.deepEqual(resolve("users", { user_id: "U1", site_id: "SITE-A" }), {
    kind: "single_site", siteIds: ["SITE-A"],
  });
  assert.equal(resolve("users", { user_id: "U2", site_id: "Old site label" }).reason, "unknown_site_id");
});

test("sites and activity log are global restricted resources, not ordinary site rows", () => {
  assert.equal(resolve("sites", { site_id: "SITE-A" }).kind, "global_restricted");
  assert.equal(resolve("activitylog", { action: "update" }).kind, "global_restricted");
});

test("unknown collection and malformed resolver context fail closed", () => {
  assert.equal(resolve("unknown", {}).reason, "unsupported_collection");
  assert.equal(resolve("equipment", { site_id: "SITE-A" }, { validSiteIds: null }).reason, "invalid_context");
  assert.equal(resolveCollectionSite({ collection: "equipment", record: [] }).reason, "invalid_context");
});
