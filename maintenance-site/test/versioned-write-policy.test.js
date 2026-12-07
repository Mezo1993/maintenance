"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateVersionedWrite } = require("../netlify/functions/lib/versioned-write-policy");

const base = (overrides = {}) => ({
  key: "equipment",
  expectedVersion: 4,
  currentVersion: 4,
  operationId: "operation_1234567890",
  requestDigest: "a".repeat(64),
  ...overrides,
});

test("matching collection version permits exactly the next version", () => {
  const result = evaluateVersionedWrite(base());
  assert.deepEqual(result, {
    allowed: true,
    statusCode: 200,
    reason: "write_permitted",
    nextVersion: 5,
    operationId: "operation_1234567890",
    requestDigest: "a".repeat(64),
    key: "equipment",
  });
});

test("stale writer is rejected with current version and no write permission", () => {
  const result = evaluateVersionedWrite(base({ expectedVersion: 3, currentVersion: 4 }));
  assert.deepEqual(result, {
    allowed: false,
    statusCode: 409,
    reason: "version_conflict",
    expectedVersion: 3,
    currentVersion: 4,
  });
  assert.equal(result.nextVersion, undefined);
});

test("future expected version is also rejected", () => {
  const result = evaluateVersionedWrite(base({ expectedVersion: 5, currentVersion: 4 }));
  assert.equal(result.reason, "version_conflict");
});

test("same idempotency key and digest returns prior committed result", () => {
  const result = evaluateVersionedWrite(base({
    expectedVersion: 4,
    currentVersion: 5,
    priorOperation: {
      operationId: "operation_1234567890",
      requestDigest: "a".repeat(64),
      resultVersion: 5,
    },
  }));
  assert.deepEqual(result, {
    allowed: false,
    replay: true,
    statusCode: 200,
    reason: "already_applied",
    resultVersion: 5,
  });
});

test("reusing idempotency key with different payload is rejected", () => {
  const result = evaluateVersionedWrite(base({
    priorOperation: {
      operationId: "operation_1234567890",
      requestDigest: "b".repeat(64),
      resultVersion: 5,
    },
  }));
  assert.equal(result.statusCode, 409);
  assert.equal(result.reason, "idempotency_key_reused");
});

test("unrelated prior operation does not bypass version comparison", () => {
  const result = evaluateVersionedWrite(base({
    expectedVersion: 3,
    currentVersion: 4,
    priorOperation: {
      operationId: "operation_abcdefghijkl",
      requestDigest: "a".repeat(64),
      resultVersion: 4,
    },
  }));
  assert.equal(result.reason, "version_conflict");
});

test("invalid metadata is rejected", () => {
  const invalid = [
    { key: "", },
    { expectedVersion: -1 },
    { expectedVersion: 1.5 },
    { currentVersion: -1 },
    { operationId: "short" },
    { requestDigest: "not-a-sha256-digest" },
  ];
  for (const overrides of invalid) {
    const result = evaluateVersionedWrite(base(overrides));
    assert.equal(result.allowed, false);
    assert.equal(result.statusCode, 400);
  }
});

test("missing collection starts at version zero", () => {
  const result = evaluateVersionedWrite(base({
    expectedVersion: 0,
    currentVersion: 0,
  }));
  assert.equal(result.allowed, true);
  assert.equal(result.nextVersion, 1);
});

test("version exhaustion fails closed", () => {
  const result = evaluateVersionedWrite(base({
    expectedVersion: Number.MAX_SAFE_INTEGER,
    currentVersion: Number.MAX_SAFE_INTEGER,
  }));
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "version_exhausted");
});

test("prior idempotency record must contain a valid result version", () => {
  const result = evaluateVersionedWrite(base({
    priorOperation: {
      operationId: "operation_1234567890",
      requestDigest: "a".repeat(64),
      resultVersion: 0,
    },
  }));
  assert.equal(result.statusCode, 500);
  assert.equal(result.reason, "invalid_idempotency_record");
});
