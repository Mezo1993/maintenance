"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  requestTransfer, approveTransfer, recordHandover, recordReceipt, completeTransfer,
} = require("../netlify/functions/lib/equipment-transfer-policy");

const asset = () => ({ assetId: "ASSET-1", siteId: "SITE-A", version: 7, barcode: "BC-1" });
const requester = { userId: "U-1", role: "مسؤول الصيانة", siteId: "SITE-A" };
const manager = { userId: "M-1", role: "مدير الصيانة" };
const source = { userId: "S-1", role: "مشرف الصيانة", siteId: "SITE-A" };
const destination = { userId: "D-1", role: "مسؤول الصيانة", siteId: "SITE-B" };
const makeRequest = () => requestTransfer({
  asset: asset(), destinationSiteId: "SITE-B", reason: "توزيع تشغيلي",
  actor: requester, at: "2026-12-06T10:00:00Z", transferId: "TR-1",
}).transfer;
const approve = (transfer = makeRequest()) =>
  approveTransfer({ transfer, actor: manager, at: "2026-12-06T11:00:00Z" }).transfer;
const handover = (transfer = approve()) =>
  recordHandover({ transfer, actor: source, at: "2026-12-06T12:00:00Z" }).transfer;
const receipt = (transfer = handover()) =>
  recordReceipt({ transfer, actor: destination, at: "2026-12-06T13:00:00Z" }).transfer;

test("request does not change the asset location or identity", () => {
  const original = asset();
  const result = requestTransfer({
    asset: original, destinationSiteId: "SITE-B", reason: "move",
    actor: requester, at: "2026-12-06T10:00:00Z", transferId: "TR-1",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.asset, original);
  assert.equal(result.transfer.status, "requested");
});

test("invalid request and same-site destination are rejected", () => {
  assert.equal(requestTransfer({ asset: asset(), destinationSiteId: "SITE-A", reason: "x", actor: requester, at: "t", transferId: "T" }).reason, "invalid_request");
  assert.equal(requestTransfer({ asset: asset(), destinationSiteId: "SITE-B", reason: "", actor: requester, at: "t", transferId: "T" }).reason, "invalid_request");
});

test("only maintenance manager can approve; approval alone does not move the asset", () => {
  const transfer = makeRequest();
  assert.equal(approveTransfer({ transfer, actor: requester, at: "t" }).reason, "manager_approval_required");
  const result = approveTransfer({ transfer, actor: manager, at: "t" });
  assert.equal(result.ok, true);
  assert.equal(result.transfer.status, "approved");
  assert.equal(asset().siteId, "SITE-A");
});

test("source handover requires approval and source-site actor", () => {
  assert.equal(recordHandover({ transfer: makeRequest(), actor: source, at: "t" }).reason, "invalid_state");
  assert.equal(recordHandover({ transfer: approve(), actor: destination, at: "t" }).reason, "source_handover_scope_denied");
  assert.equal(handover().status, "in_transit");
});

test("destination receipt requires in-transit state, destination actor, and acceptance", () => {
  assert.equal(recordReceipt({ transfer: handover(), actor: source, at: "t" }).reason, "destination_receipt_scope_denied");
  assert.equal(recordReceipt({ transfer: handover(), actor: destination, at: "t", accepted: false }).reason, "destination_receipt_not_accepted");
  assert.equal(receipt().status, "received");
});

test("asset cannot move before accepted destination receipt", () => {
  const result = completeTransfer({ transfer: handover(), asset: asset(), actor: manager, at: "t" });
  assert.equal(result.reason, "receipt_required");
  assert.equal(asset().siteId, "SITE-A");
});

test("completion changes site and increments version while preserving asset ID and barcode", () => {
  const original = asset();
  const result = completeTransfer({ transfer: receipt(), asset: original, actor: manager, at: "2026-12-06T14:00:00Z" });
  assert.equal(result.ok, true);
  assert.equal(result.asset.siteId, "SITE-B");
  assert.equal(result.asset.version, 8);
  assert.equal(result.asset.assetId, original.assetId);
  assert.equal(result.asset.barcode, original.barcode);
  assert.equal(result.transfer.status, "completed");
  assert.deepEqual(result.transfer.events.map((item) => item.type), [
    "requested", "approved", "source_handover", "destination_receipt", "completed",
  ]);
  assert.equal(original.siteId, "SITE-A");
});

test("stale asset version or changed source location blocks completion", () => {
  const transfer = receipt();
  assert.equal(completeTransfer({
    transfer, asset: { ...asset(), version: 8 }, actor: manager, at: "t",
  }).reason, "stale_or_mismatched_asset");
  assert.equal(completeTransfer({
    transfer, asset: { ...asset(), siteId: "SITE-C" }, actor: manager, at: "t",
  }).reason, "stale_or_mismatched_asset");
});

test("completed or otherwise out-of-order transfer cannot be replayed", () => {
  const done = completeTransfer({ transfer: receipt(), asset: asset(), actor: manager, at: "t" });
  assert.equal(approveTransfer({ transfer: done.transfer, actor: manager, at: "t" }).reason, "invalid_state");
  assert.equal(recordHandover({ transfer: done.transfer, actor: source, at: "t" }).reason, "invalid_state");
});

test("all workflow events preserve an append-only history", () => {
  const completed = completeTransfer({ transfer: receipt(), asset: asset(), actor: manager, at: "t" }).transfer;
  assert.equal(completed.events.length, 5);
  assert.equal(completed.events[0].type, "requested");
  assert.equal(completed.events[4].type, "completed");
});
