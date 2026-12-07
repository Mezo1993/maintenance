"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ROLE } = require("../netlify/functions/lib/authorization-policy");
const { validateWorkOrderClose, closeWorkOrder, reopenWorkOrder } = require("../netlify/functions/lib/work-order-policy");

const closedOrder = () => ({
  id: "WO-1",
  status: "closed",
  currentCycleNumber: 2,
  assignedToUserId: "TECH-1",
  siteId: "SITE-A",
  closure: {
    workPerformed: "Replaced bearing",
    faultReason: "Bearing wear",
    diagnosisAndAction: "Noise diagnosed; bearing replaced",
    technicianUserId: "TECH-1",
    postRepairTest: "Run test passed",
    operationalState: "operational",
    closedByUserId: "ENG-1",
    closedAt: "2026-12-06T10:00:00.000Z",
    partsUsed: [{ partId: "P-1", quantity: 1 }],
    laborHours: 2,
  },
  cycles: [{ cycleNumber: 1, status: "closed", closure: { workPerformed: "Earlier repair" } }],
});

const manager = { userId: "MGR-1", role: ROLE.MAINTENANCE_MANAGER, siteIds: ["SITE-A"] };
const engineer = { userId: "ENG-2", role: ROLE.MAINTENANCE_ENGINEER, siteIds: ["SITE-A"] };
const supervisor = { userId: "SUP-1", role: ROLE.MAINTENANCE_SUPERVISOR, siteIds: ["SITE-A"] };
const admin = { userId: "ADM-1", role: ROLE.SYSTEM_ADMIN, siteIds: ["SITE-A"] };
const technician = { userId: "TECH-1", role: ROLE.TECHNICIAN, siteIds: ["SITE-A"] };
const officer = { userId: "OFF-1", role: ROLE.MAINTENANCE_OFFICER, siteIds: ["SITE-A"] };

const validClosure = () => ({
  workPerformed: "Replaced bearing",
  faultReason: "Bearing wear",
  diagnosisAndAction: "Noise diagnosed; bearing replaced",
  technicianUserId: "TECH-1",
  postRepairTest: "Run test passed",
  operationalState: "operational",
  closedByUserId: "ENG-1",
  closedAt: "2026-12-06T10:00:00.000Z",
});

test("closure validation accepts all mandatory fields and an assigned technician", () => {
  const result = validateWorkOrderClose({
    workOrder: { assignedToUserId: "TECH-1" },
    closure: validClosure(),
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test("closure validation rejects missing mandatory closure evidence", () => {
  const result = validateWorkOrderClose({
    workOrder: { assignedToUserId: "TECH-1" },
    closure: { workPerformed: "Done" },
  });
  assert.equal(result.valid, false);
  for (const field of [
    "faultReason", "diagnosisAndAction", "technicianUserId",
    "postRepairTest", "operationalState", "closedByUserId", "closedAt",
  ]) assert.ok(result.errors.includes("required_" + field));
});

test("closure validation rejects a technician not assigned to the work order", () => {
  const result = validateWorkOrderClose({
    workOrder: { assignedToUserId: "TECH-2" },
    closure: validClosure(),
  });
  assert.ok(result.errors.includes("technician_not_assigned"));
});

test("parts, labor hours, and attachments are required only when flagged", () => {
  const closure = {
    ...validClosure(),
    partsRequired: true,
    laborHoursRequired: true,
    attachmentsRequired: true,
  };
  const result = validateWorkOrderClose({
    workOrder: { assignedToUserId: "TECH-1" },
    closure,
  });
  assert.ok(result.errors.includes("required_partsUsed"));
  assert.ok(result.errors.includes("required_valid_laborHours"));
  assert.ok(result.errors.includes("required_attachments"));
  const complete = validateWorkOrderClose({
    workOrder: { assignedToUserId: "TECH-1" },
    closure: { ...closure, partsUsed: [{ partId: "P-1" }], laborHours: 1.5, attachments: ["file-1"] },
  });
  assert.equal(complete.valid, true);
});

test("closure validation rejects invalid dates and negative labor hours", () => {
  const result = validateWorkOrderClose({
    workOrder: { assignedToUserId: "TECH-1" },
    closure: { ...validClosure(), closedAt: "not-a-date", laborHoursRequired: true, laborHours: -1 },
  });
  assert.ok(result.errors.includes("invalid_closedAt"));
  assert.ok(result.errors.includes("required_valid_laborHours"));
});

test("only maintenance manager and engineer may reopen a closed work order", () => {
  for (const actor of [manager, engineer]) {
    assert.equal(reopenWorkOrder({
      actor, workOrder: closedOrder(), reason: "Repeated fault",
      reopenedAt: "2026-12-06T12:00:00.000Z", resourceSiteIds: ["SITE-A"],
    }).allowed, true);
  }
  for (const actor of [admin, supervisor, technician, officer]) {
    assert.equal(reopenWorkOrder({
      actor, workOrder: closedOrder(), reason: "Repeated fault",
      reopenedAt: "2026-12-06T12:00:00.000Z", resourceSiteIds: ["SITE-A"],
    }).allowed, false);
  }
});

test("reopening requires a closed order, a reason, a timestamp, and prior closure evidence", () => {
  const args = {
    actor: manager, reason: "Repeat failure",
    reopenedAt: "2026-12-06T12:00:00.000Z", resourceSiteIds: ["SITE-A"],
  };
  assert.equal(reopenWorkOrder({ ...args, workOrder: { ...closedOrder(), status: "in_progress" } }).reason,
    "work_order_not_closed");
  assert.equal(reopenWorkOrder({ ...args, reason: " " , workOrder: closedOrder() }).reason,
    "reopen_reason_required");
  assert.equal(reopenWorkOrder({ ...args, reopenedAt: "bad-date", workOrder: closedOrder() }).reason,
    "invalid_reopened_at");
  assert.equal(reopenWorkOrder({
    ...args, workOrder: { ...closedOrder(), closure: null },
  }).reason, "missing_previous_closure");
});

test("reopening preserves the prior closure and starts a new numbered cycle without mutating the source", () => {
  const original = closedOrder();
  const previousClosure = original.closure;
  const result = reopenWorkOrder({
    actor: engineer,
    workOrder: original,
    reason: "Failure repeated after closure",
    reopenedAt: "2026-12-06T12:00:00.000Z",
    resourceSiteIds: ["SITE-A"],
  });
  assert.equal(result.allowed, true);
  assert.equal(result.workOrder.status, "approved");
  assert.equal(result.workOrder.currentCycleNumber, 3);
  assert.equal(result.workOrder.closure, null);
  assert.equal(result.workOrder.cycles.length, 3);
  assert.equal(result.workOrder.cycles[1].status, "closed");
  assert.deepEqual(result.workOrder.cycles[1].closure, previousClosure);
  assert.equal(result.workOrder.cycles[2].status, "approved");
  assert.equal(result.workOrder.cycles[2].reopenReason, "Failure repeated after closure");
  assert.equal(original.status, "closed");
  assert.equal(original.closure, previousClosure);
  assert.equal(original.cycles.length, 1);
});

test("reopening is denied when the actor lacks the work order site scope", () => {
  const result = reopenWorkOrder({
    actor: { ...manager, siteIds: ["SITE-B"] },
    workOrder: closedOrder(),
    reason: "Repeated fault",
    reopenedAt: "2026-12-06T12:00:00.000Z",
    resourceSiteIds: ["SITE-A"],
  });
  assert.deepEqual(result, { allowed: false, reason: "site_scope_denied" });
});


test("work-order closure is authorized for manager, engineer, and supervisor only", () => {
  for (const actor of [manager, engineer, supervisor]) {
    const closure = { ...validClosure(), closedByUserId: actor.userId };
    const result = closeWorkOrder({
      actor, workOrder: { id: "WO-2", status: "in_progress", assignedToUserId: "TECH-1" },
      closure, resourceSiteIds: ["SITE-A"],
    });
    assert.equal(result.allowed, true);
    assert.equal(result.workOrder.status, "closed");
    assert.equal(result.workOrder.closure.closedByUserId, actor.userId);
    assert.deepEqual(
      result.workOrder.cycles.map((cycle) => [cycle.cycleNumber, cycle.status]),
      [[1, "closed"]],
    );
  }
  for (const actor of [admin, technician, officer]) {
    const closure = { ...validClosure(), closedByUserId: actor.userId };
    assert.equal(closeWorkOrder({
      actor, workOrder: { id: "WO-2", status: "in_progress", assignedToUserId: "TECH-1" },
      closure, resourceSiteIds: ["SITE-A"],
    }).allowed, false);
  }
});

test("closure requires actor attribution, valid evidence, open state, and site scope", () => {
  const order = { id: "WO-3", status: "in_progress", assignedToUserId: "TECH-1" };
  assert.equal(closeWorkOrder({
    actor: engineer, workOrder: order,
    closure: { ...validClosure(), closedByUserId: manager.userId },
    resourceSiteIds: ["SITE-A"],
  }).reason, "closure_actor_mismatch");
  assert.equal(closeWorkOrder({
    actor: engineer, workOrder: { ...order, status: "closed" },
    closure: { ...validClosure(), closedByUserId: engineer.userId },
    resourceSiteIds: ["SITE-A"],
  }).reason, "invalid_work_order_state");
  assert.equal(closeWorkOrder({
    actor: engineer, workOrder: order,
    closure: { ...validClosure(), closedByUserId: engineer.userId, postRepairTest: "" },
    resourceSiteIds: ["SITE-A"],
  }).reason, "invalid_closure");
  assert.equal(closeWorkOrder({
    actor: { ...engineer, siteIds: ["SITE-B"] }, workOrder: order,
    closure: { ...validClosure(), closedByUserId: engineer.userId },
    resourceSiteIds: ["SITE-A"],
  }).reason, "site_scope_denied");
});


test("reopening a work order for a second repair preserves sequential cycle history", () => {
  const firstReopen = reopenWorkOrder({
    actor: engineer,
    workOrder: closedOrder(),
    reason: "First recurrence",
    reopenedAt: "2026-12-06T12:00:00.000Z",
    resourceSiteIds: ["SITE-A"],
  });
  assert.equal(firstReopen.allowed, true);

  const secondClosure = closeWorkOrder({
    actor: manager,
    workOrder: firstReopen.workOrder,
    closure: {
      ...validClosure(),
      workPerformed: "Replaced second bearing",
      closedByUserId: manager.userId,
      closedAt: "2026-12-07T10:00:00.000Z",
    },
    resourceSiteIds: ["SITE-A"],
  });
  assert.equal(secondClosure.allowed, true);
  assert.deepEqual(
    secondClosure.workOrder.cycles.map((cycle) => [cycle.cycleNumber, cycle.status]),
    [[1, "closed"], [2, "closed"], [3, "closed"]],
  );

  const secondReopen = reopenWorkOrder({
    actor: engineer,
    workOrder: secondClosure.workOrder,
    reason: "Second recurrence",
    reopenedAt: "2026-12-07T12:00:00.000Z",
    resourceSiteIds: ["SITE-A"],
  });

  assert.equal(secondReopen.allowed, true);
  assert.equal(secondReopen.workOrder.currentCycleNumber, 4);
  assert.deepEqual(
    secondReopen.workOrder.cycles.map((cycle) => [cycle.cycleNumber, cycle.status]),
    [[1, "closed"], [2, "closed"], [3, "closed"], [4, "approved"]],
  );
  assert.equal(
    secondReopen.workOrder.cycles[2].closure.workPerformed,
    "Replaced second bearing",
  );
  assert.equal(secondReopen.workOrder.cycles[3].reopenReason, "Second recurrence");
});

test("reopening rejects malformed, gapped, duplicate, or mismatched cycle history", () => {
  const args = {
    actor: manager, reason: "Repeat fault",
    reopenedAt: "2026-12-06T12:00:00.000Z", resourceSiteIds: ["SITE-A"],
  };
  assert.equal(reopenWorkOrder({
    ...args, workOrder: { ...closedOrder(), cycles: [{ cycleNumber: 2, status: "closed" }] },
  }).reason, "invalid_cycle_history");
  assert.equal(reopenWorkOrder({
    ...args, workOrder: { ...closedOrder(), cycles: "not-an-array" },
  }).reason, "invalid_cycle_history");
  assert.equal(reopenWorkOrder({
    ...args, workOrder: { ...closedOrder(), currentCycleNumber: 3 },
  }).reason, "cycle_number_mismatch");
  const legacy = { ...closedOrder(), currentCycleNumber: undefined, cycles: undefined };
  const result = reopenWorkOrder({ ...args, workOrder: legacy });
  assert.equal(result.allowed, true);
  assert.equal(legacy.cycles, undefined);
  assert.equal(result.workOrder.currentCycleNumber, 2);
});
