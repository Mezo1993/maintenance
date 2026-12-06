"use strict";

// Synthetic/design-stage transfer lifecycle reference.
// NOT wired to the production UI, Netlify handler, database, or RLS.
// Production callers must authenticate the actor and authorize site scope
// using trusted server-side identity/membership data.
const MANAGER = "مدير الصيانة";

function fail(reason) {
  return { ok: false, reason };
}

function event(type, actor, at, details = {}) {
  return { type, actorId: actor.userId, at, ...details };
}

function requestTransfer({ asset, destinationSiteId, reason, actor, at, transferId } = {}) {
  if (!asset || typeof asset.assetId !== "string" || !asset.assetId ||
      typeof asset.siteId !== "string" || !asset.siteId ||
      typeof asset.version !== "number" || !Number.isInteger(asset.version) ||
      typeof destinationSiteId !== "string" || !destinationSiteId ||
      destinationSiteId === asset.siteId ||
      typeof reason !== "string" || !reason.trim() ||
      !actor || typeof actor.userId !== "string" || !actor.userId ||
      typeof at !== "string" || !at || typeof transferId !== "string" || !transferId) {
    return fail("invalid_request");
  }
  return {
    ok: true,
    asset, // deliberately unchanged
    transfer: {
      transferId, assetId: asset.assetId, fromSiteId: asset.siteId,
      toSiteId: destinationSiteId, sourceAssetVersion: asset.version,
      reason: reason.trim(), status: "requested",
      events: [event("requested", actor, at)],
    },
  };
}

function approveTransfer({ transfer, actor, at } = {}) {
  if (!transfer || transfer.status !== "requested") return fail("invalid_state");
  if (!actor || actor.role !== MANAGER || !actor.userId || !at) return fail("manager_approval_required");
  return {
    ok: true,
    transfer: {
      ...transfer, status: "approved",
      events: [...transfer.events, event("approved", actor, at)],
    },
  };
}

function recordHandover({ transfer, actor, at, notes = "" } = {}) {
  if (!transfer || transfer.status !== "approved") return fail("invalid_state");
  if (!actor || !actor.userId || actor.siteId !== transfer.fromSiteId || !at) {
    return fail("source_handover_scope_denied");
  }
  return {
    ok: true,
    transfer: {
      ...transfer, status: "in_transit",
      events: [...transfer.events, event("source_handover", actor, at, { notes })],
    },
  };
}

function recordReceipt({ transfer, actor, at, notes = "", accepted = true } = {}) {
  if (!transfer || transfer.status !== "in_transit") return fail("invalid_state");
  if (!actor || !actor.userId || actor.siteId !== transfer.toSiteId || !at) {
    return fail("destination_receipt_scope_denied");
  }
  if (accepted !== true) return fail("destination_receipt_not_accepted");
  return {
    ok: true,
    transfer: {
      ...transfer, status: "received",
      events: [...transfer.events, event("destination_receipt", actor, at, { notes, accepted: true })],
    },
  };
}

function completeTransfer({ transfer, asset, actor, at } = {}) {
  if (!transfer || transfer.status !== "received") return fail("receipt_required");
  if (!asset || asset.assetId !== transfer.assetId ||
      asset.siteId !== transfer.fromSiteId ||
      asset.version !== transfer.sourceAssetVersion) {
    return fail("stale_or_mismatched_asset");
  }
  if (!actor || !actor.userId || !at) return fail("invalid_completion_actor");
  const updatedAsset = { ...asset, siteId: transfer.toSiteId, version: asset.version + 1 };
  const completedTransfer = {
    ...transfer, status: "completed",
    events: [...transfer.events, event("completed", actor, at, {
      fromSiteId: transfer.fromSiteId, toSiteId: transfer.toSiteId,
      resultingAssetVersion: updatedAsset.version,
    })],
  };
  return { ok: true, asset: updatedAsset, transfer: completedTransfer };
}

module.exports = {
  requestTransfer, approveTransfer, recordHandover, recordReceipt, completeTransfer,
};
