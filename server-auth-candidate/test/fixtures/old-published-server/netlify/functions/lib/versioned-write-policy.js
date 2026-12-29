"use strict";

// Design-stage compare-and-swap decision helper.
// This function is PURE and does not provide atomicity by itself.
// A future database transaction/RPC must lock/read the collection row,
// evaluate this decision, write the new value + version + idempotency record,
// and commit as one indivisible operation.
function evaluateVersionedWrite({
  key,
  expectedVersion,
  currentVersion,
  operationId,
  requestDigest,
  priorOperation,
} = {}) {
  if (typeof key !== "string" || key.length === 0 ||
      !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
      !Number.isSafeInteger(currentVersion) || currentVersion < 0 ||
      typeof operationId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(operationId) ||
      typeof requestDigest !== "string" || !/^[a-f0-9]{64}$/i.test(requestDigest)) {
    return { allowed: false, statusCode: 400, reason: "invalid_write_metadata" };
  }

  if (priorOperation && priorOperation.operationId === operationId) {
    if (priorOperation.requestDigest !== requestDigest) {
      return { allowed: false, statusCode: 409, reason: "idempotency_key_reused" };
    }
    if (!Number.isSafeInteger(priorOperation.resultVersion) ||
        priorOperation.resultVersion < 1) {
      return { allowed: false, statusCode: 500, reason: "invalid_idempotency_record" };
    }
    return {
      allowed: false,
      replay: true,
      statusCode: 200,
      reason: "already_applied",
      resultVersion: priorOperation.resultVersion,
    };
  }

  if (expectedVersion !== currentVersion) {
    return {
      allowed: false,
      statusCode: 409,
      reason: "version_conflict",
      expectedVersion,
      currentVersion,
    };
  }

  if (currentVersion >= Number.MAX_SAFE_INTEGER) {
    return { allowed: false, statusCode: 409, reason: "version_exhausted" };
  }

  return {
    allowed: true,
    statusCode: 200,
    reason: "write_permitted",
    nextVersion: currentVersion + 1,
    operationId,
    requestDigest: requestDigest.toLowerCase(),
    key,
  };
}

module.exports = { evaluateVersionedWrite };
