"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ROLE } = require("../netlify/functions/lib/authorization-policy");
const {
  requestTransfer, approveTransfer, recordHandover, recordReceipt, completeTransfer,
} = require("../netlify/functions/lib/equipment-transfer-policy");

const asset = () => ({ assetId: "ASSET-1", siteId: "SITE-A", version: 7, barcode: "BC-1" });
const requester = { userId: "U-1", role: ROLE.MAINTENANCE_OFFICER, siteIds: ["SITE-A"] };
const manager = { userId: "M-1", role: ROLE.MAINTENANCE_MANAGER, siteIds: ["SITE-A", "SITE-B"] };
const managerWrongScope = { ...manager, siteIds: ["SITE-A"] };
const source = { userId: "S-1", role: ROLE.MAINTENANCE_SUPERVISOR, siteIds: ["SITE-A"] };
const destination = { userId: "D-1", role: ROLE.MAINTENANCE_OFFICER, siteIds: ["SITE-B"] };
const makeRequest = (overrides = {}) => requestTransfer({
  asset: asset(), destinationSiteId: "SITE-B", reason: "Operational move",
  actor: requester, at: "2026-12-06T10:00:00Z", transferId: "TR-1", ...overrides,
}).transfer;
const approve = (transfer = makeRequest(), actor = manager, currentAsset = asset()) =>
  approveTransfer({ transfer, asset: currentAsset, actor, at: "2026-12-06T11:00:00Z" });
const handover = (transfer = approve().transfer, actor = source, currentAsset = asset()) =>
  recordHandover({ transfer, asset: currentAsset, actor, at: "2026-12-06T12:00:00Z", notes: "Source check" });
const receipt = (transfer = handover().transfer, actor = destination, currentAsset = asset()) =>
  recordReceipt({ transfer, asset: currentAsset, actor, at: "2026-12-06T13:00:00Z", notes: "Received" });

test("request requires a valid actor, source-site membership, distinct destination, reason, and timestamp", () => {
  const original = asset();
  const result = requestTransfer({
    asset: original, destinationSiteId: "SITE-B", reason: "move",
    actor: requester, at: "2026-12-06T10:00:00Z", transferId: "TR-1",
  });
  assert.equal(result.ok, true);
  assert.equal(result.asset, original);
  assert.equal(result.transfer.status, "requested");
  assert.equal(requestTransfer({
    asset: original, destinationSiteId: "SITE-B", reason: "move",
    actor: destination, at: "2026-12-06T10:00:00Z", transferId: "TR-2",
  }).reason, "invalid_request_or_source_scope");
});

test("malformed requests and invalid timestamps fail closed", () => {
  assert.equal(requestTransfer({
    asset: asset(), destinationSiteId: "SITE-A", reason: "same site",
    actor: requester, at: "2026-12-06T10:00:00Z", transferId: "TR-1",
  }).reason, "invalid_request_or_source_scope");
  assert.equal(requestTransfer({
    asset: asset(), destinationSiteId: "SITE-B", reason: "x",
    actor: requester, at: "not-a-date", transferId: "TR-1",
  }).reason, "invalid_request_or_source_scope");
  assert.equal(requestTransfer({
    asset: asset(), destinationSiteId: "SITE-B", reason: "x",
    actor: { userId: "U-1", role: "unknown", siteIds: ["SITE-A"] },
    at: "2026-12-06T10:00:00Z", transferId: "TR-1",
  }).reason, "invalid_request_or_source_scope");
});

test("only maintenance manager can approve and must have both site memberships", () => {
  const pending = makeRequest();
  assert.equal(approveTransfer({ transfer: pending, actor: requester, at: "2026-12-06T11:00:00Z" }).reason,
    "manager_approval_required");
  assert.equal(approve(pending, managerWrongScope).reason, "manager_scope_must_cover_both_sites");
  assert.equal(approve(pending).ok, true);
});

test("source handover requires prior approval and trusted source-site membership", () => {
  const pending = makeRequest();
  assert.equal(recordHandover({
    transfer: pending, actor: source, at: "2026-12-06T12:00:00Z",
  }).reason, "invalid_state");
  const approved = approve().transfer;
  assert.equal(handover(approved, destination).reason, "source_handover_scope_denied");
  assert.equal(handover(approved).transfer.status, "in_transit");
});

test("destination receipt requires prior handover and trusted destination-site membership", () => {
  const moving = handover().transfer;
  assert.equal(receipt(moving, source).reason, "destination_receipt_scope_denied");
  assert.equal(recordReceipt({
    transfer: moving, actor: destination, at: "2026-12-06T13:00:00Z", accepted: false,
  }).reason, "destination_receipt_not_accepted");
  assert.equal(receipt(moving).transfer.status, "received");
});

test("asset location cannot change before accepted destination receipt", () => {
  const original = asset();
  const result = completeTransfer({
    transfer: handover().transfer, asset: original, actor: destination,
    at: "2026-12-06T14:00:00Z",
  });
  assert.equal(result.reason, "receipt_required");
  assert.equal(original.siteId, "SITE-A");
});

test("completion changes location only for the authenticated destination receiver", () => {
  const original = asset();
  const received = receipt().transfer;
  assert.equal(completeTransfer({
    transfer: received, asset: original, actor: source, at: "2026-12-06T14:00:00Z",
  }).reason, "completion_must_match_destination_receiver");
  assert.equal(completeTransfer({
    transfer: received, asset: original,
    actor: { ...destination, userId: "OTHER" }, at: "2026-12-06T14:00:00Z",
  }).reason, "completion_must_match_destination_receiver");
  const result = completeTransfer({
    transfer: received, asset: original, actor: destination, at: "2026-12-06T14:00:00Z",
  });
  assert.equal(result.ok, true);
  assert.equal(result.asset.siteId, "SITE-B");
  assert.equal(result.asset.version, 8);
  assert.equal(result.asset.assetId, original.assetId);
  assert.equal(result.asset.barcode, original.barcode);
  assert.equal(result.transfer.status, "completed");
  assert.equal(original.siteId, "SITE-A");
});

test("asset location and version are revalidated at approval, handover, and receipt", () => {
  const pending = makeRequest();
  const staleVersions = [
    { ...asset(), version: 8 },
    { ...asset(), siteId: "SITE-C" },
    { ...asset(), assetId: "ASSET-OTHER" },
  ];
  for (const stale of staleVersions) {
    assert.equal(approve(pending, manager, stale).reason, "stale_or_mismatched_asset");
  }

  const approved = approve(pending).transfer;
  for (const stale of staleVersions) {
    assert.equal(handover(approved, source, stale).reason, "stale_or_mismatched_asset");
  }

  const moving = handover(approved).transfer;
  for (const stale of staleVersions) {
    assert.equal(receipt(moving, destination, stale).reason, "stale_or_mismatched_asset");
  }
  assert.equal(approved.status, "approved");
  assert.equal(moving.status, "in_transit");
});

test("request, approval, handover, and receipt events bind their canonical site scope", () => {
  const pending = makeRequest();
  assert.equal(pending.events[0].siteId, "SITE-A");

  const approved = approve(pending).transfer;
  assert.equal(approved.events[1].fromSiteId, "SITE-A");
  assert.equal(approved.events[1].toSiteId, "SITE-B");

  const moving = handover(approved).transfer;
  assert.equal(moving.events[2].siteId, "SITE-A");

  const received = receipt(moving).transfer;
  assert.equal(received.events[3].siteId, "SITE-B");
});

test("request and approval history with forged site scope is rejected", () => {
  const pending = makeRequest();
  const forgedRequest = {
    ...pending,
    events: pending.events.map((event, index) =>
      index === 0 ? { ...event, siteId: "SITE-X" } : event),
  };
  assert.equal(approveTransfer({
    transfer: forgedRequest, asset: asset(), actor: manager,
    at: "2026-12-06T11:00:00Z",
  }).reason, "invalid_transfer");

  const approved = approve().transfer;
  const forgedApproval = {
    ...approved,
    events: approved.events.map((event, index) =>
      index === 1 ? { ...event, toSiteId: "SITE-X" } : event),
  };
  assert.equal(recordHandover({
    transfer: forgedApproval, asset: asset(), actor: source,
    at: "2026-12-06T12:00:00Z",
  }).reason, "invalid_transfer");
});

test("transfer history with missing or forged handover/receipt site attribution is rejected", () => {
  const validMoving = handover().transfer;
  const missingHandoverSite = {
    ...validMoving,
    events: validMoving.events.map((event, index) =>
      index === 2 ? (({ siteId, ...rest }) => rest)(event) : event),
  };
  assert.equal(recordReceipt({
    transfer: missingHandoverSite, asset: asset(), actor: destination,
    at: "2026-12-06T13:00:00Z",
  }).reason, "invalid_transfer");

  const validReceived = receipt().transfer;
  const forgedReceiptSite = {
    ...validReceived,
    events: validReceived.events.map((event, index) =>
      index === 3 ? { ...event, siteId: "SITE-A" } : event),
  };
  assert.equal(completeTransfer({
    transfer: forgedReceiptSite, asset: asset(), actor: destination,
    at: "2026-12-06T14:00:00Z",
  }).reason, "invalid_transfer");
});

test("stale asset version, changed site, or wrong asset blocks completion", () => {
  const transfer = receipt().transfer;
  for (const changed of [
    { ...asset(), version: 8 },
    { ...asset(), siteId: "SITE-C" },
    { ...asset(), assetId: "ASSET-OTHER" },
  ]) {
    assert.equal(completeTransfer({
      transfer, asset: changed, actor: destination, at: "2026-12-06T14:00:00Z",
    }).reason, "stale_or_mismatched_asset");
  }
});

test("every transition rejects timestamps earlier than its immediately preceding event", () => {
  const pending = makeRequest();
  assert.equal(approveTransfer({
    transfer: pending, asset: asset(), actor: manager,
    at: "2026-12-06T09:59:59Z",
  }).reason, "invalid_event_time");

  const approved = approve().transfer;
  assert.equal(recordHandover({
    transfer: approved, asset: asset(), actor: source,
    at: "2026-12-06T10:59:59Z",
  }).reason, "invalid_handover_evidence");

  const moving = handover().transfer;
  assert.equal(recordReceipt({
    transfer: moving, asset: asset(), actor: destination,
    at: "2026-12-06T11:59:59Z",
  }).reason, "invalid_receipt_evidence");

  const received = receipt().transfer;
  assert.equal(completeTransfer({
    transfer: received, asset: asset(), actor: destination,
    at: "2026-12-06T12:59:59Z",
  }).reason, "invalid_event_time");
});

test("invalid timestamps and malformed actor context are rejected at each transition", () => {
  const approved = approve().transfer;
  assert.equal(recordHandover({
    transfer: approved, actor: source, at: "bad-date",
  }).reason, "invalid_handover_evidence");
  const moving = handover().transfer;
  assert.equal(recordReceipt({
    transfer: moving, actor: { userId: "D-1", role: ROLE.MAINTENANCE_OFFICER, siteIds: [] },
    at: "2026-12-06T13:00:00Z",
  }).reason, "destination_receipt_scope_denied");
  assert.equal(completeTransfer({
    transfer: receipt().transfer, asset: asset(), actor: destination, at: "bad-date",
  }).reason, "invalid_event_time");
});

test("out-of-order and replayed transitions are rejected", () => {
  const pending = makeRequest();
  assert.equal(approveTransfer({
    transfer: pending, asset: asset(), actor: manager, at: "2026-12-06T11:00:00Z",
  }).ok, true);
  const done = completeTransfer({
    transfer: receipt().transfer, asset: asset(), actor: destination,
    at: "2026-12-06T14:00:00Z",
  });
  assert.equal(approveTransfer({
    transfer: done.transfer, actor: manager, at: "2026-12-06T15:00:00Z",
  }).reason, "invalid_state");
  assert.equal(recordHandover({
    transfer: done.transfer, actor: source, at: "2026-12-06T15:00:00Z",
  }).reason, "invalid_state");
});

test("events are appended without mutating prior transfer and asset snapshots", () => {
  const originalAsset = asset();
  const pending = requestTransfer({
    asset: originalAsset, destinationSiteId: "SITE-B", reason: "move",
    actor: requester, at: "2026-12-06T10:00:00Z", transferId: "TR-1",
  }).transfer;
  const approved = approve(pending).transfer;
  const moving = handover(approved).transfer;
  const received = receipt(moving).transfer;
  const completed = completeTransfer({
    transfer: received, asset: originalAsset, actor: destination,
    at: "2026-12-06T14:00:00Z",
  }).transfer;
  assert.deepEqual(pending.events.map((e) => e.type), ["requested"]);
  assert.deepEqual(approved.events.map((e) => e.type), ["requested", "approved"]);
  assert.deepEqual(completed.events.map((e) => e.type), [
    "requested", "approved", "source_handover", "destination_receipt", "completed",
  ]);
  assert.equal(originalAsset.siteId, "SITE-A");
});

test("forged approval, unaccepted receipt, non-monotonic timestamps, and altered completion evidence fail closed", () => {
  const approved = approve().transfer;
  const forgedApproval = {
    ...approved,
    events: approved.events.map((event, index) =>
      index === 1 ? { ...event, actorRole: ROLE.MAINTENANCE_ENGINEER } : event),
  };
  assert.equal(recordHandover({
    transfer: forgedApproval, actor: source, at: "2026-12-06T12:00:00Z",
  }).reason, "invalid_transfer");

  const moving = handover().transfer;
  const unacceptedReceipt = {
    ...moving,
    status: "received",
    events: [...moving.events, {
      type: "destination_receipt", actorId: destination.userId,
      actorRole: destination.role, at: "2026-12-06T13:00:00Z", accepted: false,
    }],
  };
  assert.equal(completeTransfer({
    transfer: unacceptedReceipt, asset: asset(), actor: destination,
    at: "2026-12-06T14:00:00Z",
  }).reason, "invalid_transfer");

  const reversedTime = {
    ...moving,
    events: moving.events.map((event, index) =>
      index === 2 ? { ...event, at: "2026-12-06T09:00:00Z" } : event),
  };
  assert.equal(recordReceipt({
    transfer: reversedTime, actor: destination, at: "2026-12-06T13:00:00Z",
  }).reason, "invalid_transfer");

  const completed = completeTransfer({
    transfer: receipt().transfer, asset: asset(), actor: destination,
    at: "2026-12-06T14:00:00Z",
  }).transfer;
  const forgedCompletion = {
    ...completed,
    events: completed.events.map((event, index) =>
      index === 4 ? { ...event, resultingAssetVersion: 99 } : event),
  };
  assert.equal(completeTransfer({
    transfer: forgedCompletion, asset: asset(), actor: destination,
    at: "2026-12-06T15:00:00Z",
  }).reason, "invalid_transfer");
});

test("missing or corrupted transfer history fails closed", () => {
  assert.equal(approveTransfer({
    transfer: { ...makeRequest(), events: null }, actor: manager,
    at: "2026-12-06T11:00:00Z",
  }).reason, "invalid_transfer");
});


test("forged status or reordered, incomplete, or invalid event evidence is rejected", () => {
  const validReceived = receipt().transfer;
  const forged = {
    ...validReceived,
    events: [{ type: "destination_receipt", actorId: destination.userId,
      actorRole: destination.role, at: "2026-12-06T13:00:00Z", accepted: true }],
  };
  assert.equal(completeTransfer({
    transfer: forged, asset: asset(), actor: destination,
    at: "2026-12-06T14:00:00Z",
  }).reason, "invalid_transfer");
  const reordered = {
    ...validReceived,
    events: [...validReceived.events].reverse(),
  };
  assert.equal(completeTransfer({
    transfer: reordered, asset: asset(), actor: destination,
    at: "2026-12-06T14:00:00Z",
  }).reason, "invalid_transfer");
  const badActor = {
    ...validReceived,
    events: validReceived.events.map((event, index) =>
      index === 3 ? { ...event, actorRole: "unknown" } : event),
  };
  assert.equal(completeTransfer({
    transfer: badActor, asset: asset(), actor: destination,
    at: "2026-12-06T14:00:00Z",
  }).reason, "invalid_transfer");
});
