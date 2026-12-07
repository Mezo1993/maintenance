"use strict";

// Design-stage equipment-transfer lifecycle reference only.
// NOT wired to the production UI, Netlify handler, database, or RLS.
// Production callers must derive actor.role and actor.siteIds from a verified
// identity and trusted server-side memberships, never from request payloads.
const { ROLE } = require("./authorization-policy");

const KNOWN_ROLES = new Set(Object.values(ROLE));

function fail(reason) {
  return { ok: false, reason };
}

function validActor(actor) {
  return !!actor &&
    typeof actor.userId === "string" && actor.userId.trim() !== "" &&
    KNOWN_ROLES.has(actor.role) &&
    Array.isArray(actor.siteIds) &&
    actor.siteIds.length > 0 &&
    actor.siteIds.every((id) => typeof id === "string" && id.trim() !== "");
}

function hasSite(actor, siteId) {
  return validActor(actor) && typeof siteId === "string" &&
    siteId.length > 0 && actor.siteIds.includes(siteId);
}

function validTime(value) {
  return typeof value === "string" && value.trim() !== "" &&
    !Number.isNaN(Date.parse(value));
}

function eventTimeFollowsHistory(transfer, at) {
  if (!validTime(at) || !Array.isArray(transfer?.events) || transfer.events.length === 0) {
    return false;
  }
  const previous = transfer.events[transfer.events.length - 1];
  return !!previous && validTime(previous.at) && Date.parse(at) >= Date.parse(previous.at);
}

function validTransfer(transfer) {
  if (!transfer || typeof transfer !== "object" || Array.isArray(transfer) ||
      typeof transfer.transferId !== "string" || !transfer.transferId.trim() ||
      typeof transfer.assetId !== "string" || !transfer.assetId.trim() ||
      typeof transfer.fromSiteId !== "string" || !transfer.fromSiteId.trim() ||
      typeof transfer.toSiteId !== "string" || !transfer.toSiteId.trim() ||
      transfer.fromSiteId === transfer.toSiteId ||
      !Number.isInteger(transfer.sourceAssetVersion) || transfer.sourceAssetVersion < 0 ||
      typeof transfer.reason !== "string" || !transfer.reason.trim() ||
      !Array.isArray(transfer.events)) return false;

  const sequences = {
    requested: ["requested"],
    approved: ["requested", "approved"],
    in_transit: ["requested", "approved", "source_handover"],
    received: ["requested", "approved", "source_handover", "destination_receipt"],
    completed: ["requested", "approved", "source_handover", "destination_receipt", "completed"],
  };
  const expected = sequences[transfer.status];
  if (!expected || transfer.events.length !== expected.length) return false;
  const eventsValid = transfer.events.every((item, index) =>
    item && typeof item === "object" && !Array.isArray(item) &&
    item.type === expected[index] &&
    typeof item.actorId === "string" && item.actorId.trim() !== "" &&
    KNOWN_ROLES.has(item.actorRole) && validTime(item.at) &&
    (index === 0 ? item.siteId === transfer.fromSiteId : true) &&
    (index === 1 ? item.fromSiteId === transfer.fromSiteId && item.toSiteId === transfer.toSiteId : true) &&
    (index === 2 ? item.siteId === transfer.fromSiteId : true) &&
    (index === 3 ? item.siteId === transfer.toSiteId : true) &&
    (index === 0 || Date.parse(item.at) >= Date.parse(transfer.events[index - 1].at))
  );
  if (!eventsValid) return false;

  // Approval is a reserved decision: a forged history must not bypass the
  // manager-only check merely by presenting an "approved" status.
  if (expected.includes("approved") &&
      transfer.events[1].actorRole !== ROLE.MAINTENANCE_MANAGER) return false;

  // A received/completed transfer must contain an explicitly accepted receipt.
  if (expected.includes("destination_receipt")) {
    const receipt = transfer.events[3];
    if (receipt.accepted !== true) return false;
  }

  // Completion must be attributable to the same receiver and preserve the
  // exact asset version transition represented by this transfer.
  if (transfer.status === "completed") {
    const receipt = transfer.events[3];
    const completed = transfer.events[4];
    if (completed.actorId !== receipt.actorId ||
        completed.actorRole !== receipt.actorRole ||
        completed.fromSiteId !== transfer.fromSiteId ||
        completed.toSiteId !== transfer.toSiteId ||
        completed.resultingAssetVersion !== transfer.sourceAssetVersion + 1) return false;
  }
  return true;
}

function appendEvent(transfer, type, actor, at, details = {}) {
  return {
    ...transfer,
    events: [...transfer.events, {
      type, actorId: actor.userId, actorRole: actor.role, at, ...details,
    }],
  };
}

function requestTransfer({ asset, destinationSiteId, reason, actor, at, transferId } = {}) {
  if (!asset || typeof asset !== "object" || Array.isArray(asset) ||
      typeof asset.assetId !== "string" || !asset.assetId.trim() ||
      typeof asset.siteId !== "string" || !asset.siteId.trim() ||
      !Number.isInteger(asset.version) || asset.version < 0 ||
      typeof destinationSiteId !== "string" || !destinationSiteId.trim() ||
      destinationSiteId === asset.siteId ||
      typeof reason !== "string" || !reason.trim() ||
      !validActor(actor) || !hasSite(actor, asset.siteId) ||
      !validTime(at) || typeof transferId !== "string" || !transferId.trim()) {
    return fail("invalid_request_or_source_scope");
  }

  const transfer = {
    transferId: transferId.trim(),
    assetId: asset.assetId,
    fromSiteId: asset.siteId,
    toSiteId: destinationSiteId,
    sourceAssetVersion: asset.version,
    reason: reason.trim(),
    status: "requested",
    events: [{
      type: "requested", actorId: actor.userId, actorRole: actor.role, at, siteId: asset.siteId,
    }],
  };
  return { ok: true, asset, transfer };
}

function sourceAssetIsCurrent(transfer, asset) {
  return !!asset && typeof asset === "object" && !Array.isArray(asset) &&
    asset.assetId === transfer.assetId &&
    asset.siteId === transfer.fromSiteId &&
    asset.version === transfer.sourceAssetVersion;
}

function approveTransfer({ transfer, asset, actor, at } = {}) {
  if (!validTransfer(transfer)) return fail("invalid_transfer");
  if (transfer.status !== "requested") return fail("invalid_state");
  if (!validActor(actor) || actor.role !== ROLE.MAINTENANCE_MANAGER) {
    return fail("manager_approval_required");
  }
  if (!hasSite(actor, transfer.fromSiteId) || !hasSite(actor, transfer.toSiteId)) {
    return fail("manager_scope_must_cover_both_sites");
  }
  if (!eventTimeFollowsHistory(transfer, at)) return fail("invalid_event_time");
  if (!sourceAssetIsCurrent(transfer, asset)) return fail("stale_or_mismatched_asset");

  return {
    ok: true,
    transfer: appendEvent({ ...transfer, status: "approved" }, "approved", actor, at, {
      fromSiteId: transfer.fromSiteId, toSiteId: transfer.toSiteId,
    }),
  };
}

function recordHandover({ transfer, asset, actor, at, notes = "" } = {}) {
  if (!validTransfer(transfer)) return fail("invalid_transfer");
  if (transfer.status !== "approved") return fail("invalid_state");
  if (!hasSite(actor, transfer.fromSiteId)) return fail("source_handover_scope_denied");
  if (!eventTimeFollowsHistory(transfer, at) || typeof notes !== "string") return fail("invalid_handover_evidence");
  if (!sourceAssetIsCurrent(transfer, asset)) return fail("stale_or_mismatched_asset");

  return {
    ok: true,
    transfer: appendEvent({ ...transfer, status: "in_transit" },
      "source_handover", actor, at, { notes: notes.trim(), siteId: transfer.fromSiteId }),
  };
}

function recordReceipt({ transfer, asset, actor, at, notes = "", accepted = true } = {}) {
  if (!validTransfer(transfer)) return fail("invalid_transfer");
  if (transfer.status !== "in_transit") return fail("invalid_state");
  if (!hasSite(actor, transfer.toSiteId)) return fail("destination_receipt_scope_denied");
  if (!eventTimeFollowsHistory(transfer, at) || typeof notes !== "string") return fail("invalid_receipt_evidence");
  if (accepted !== true) return fail("destination_receipt_not_accepted");
  if (!sourceAssetIsCurrent(transfer, asset)) return fail("stale_or_mismatched_asset");

  return {
    ok: true,
    transfer: appendEvent({ ...transfer, status: "received" },
      "destination_receipt", actor, at, { notes: notes.trim(), accepted: true, siteId: transfer.toSiteId }),
  };
}

function completeTransfer({ transfer, asset, actor, at } = {}) {
  if (!validTransfer(transfer)) return fail("invalid_transfer");
  if (transfer.status !== "received") return fail("receipt_required");
  if (!sourceAssetIsCurrent(transfer, asset)) return fail("stale_or_mismatched_asset");
  const receiptEvent = transfer.events[transfer.events.length - 1];
  if (!receiptEvent || receiptEvent.type !== "destination_receipt" ||
      !receiptEvent.accepted || typeof receiptEvent.actorId !== "string") {
    return fail("valid_destination_receipt_required");
  }
  if (!validActor(actor) || actor.userId !== receiptEvent.actorId ||
      !hasSite(actor, transfer.toSiteId)) {
    return fail("completion_must_match_destination_receiver");
  }
  if (!eventTimeFollowsHistory(transfer, at)) return fail("invalid_event_time");

  const updatedAsset = { ...asset, siteId: transfer.toSiteId, version: asset.version + 1 };
  const completedTransfer = appendEvent({ ...transfer, status: "completed" },
    "completed", actor, at, {
      fromSiteId: transfer.fromSiteId,
      toSiteId: transfer.toSiteId,
      resultingAssetVersion: updatedAsset.version,
    });
  return { ok: true, asset: updatedAsset, transfer: completedTransfer };
}

module.exports = {
  requestTransfer, approveTransfer, recordHandover, recordReceipt, completeTransfer,
};
