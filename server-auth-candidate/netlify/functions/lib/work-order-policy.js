"use strict";

// Design-stage work-order lifecycle reference only.
// This module is intentionally not connected to the live Netlify handler.
// The actor must come from a verified server identity and trusted role/site records.
const { ROLE, ACTION, authorize } = require("./authorization-policy");

const REQUIRED_TEXT_FIELDS = Object.freeze([
  "workPerformed",
  "faultReason",
  "diagnosisAndAction",
  "technicianUserId",
  "postRepairTest",
  "operationalState",
  "closedByUserId",
  "closedAt",
]);

function validateWorkOrderClose({ workOrder, closure } = {}) {
  const errors = [];
  if (!workOrder || typeof workOrder !== "object" || Array.isArray(workOrder)) {
    return { valid: false, errors: ["invalid_work_order"] };
  }
  if (!closure || typeof closure !== "object" || Array.isArray(closure)) {
    return { valid: false, errors: ["invalid_closure"] };
  }

  for (const field of REQUIRED_TEXT_FIELDS) {
    if (typeof closure[field] !== "string" || closure[field].trim() === "") {
      errors.push(`required_${field}`);
    }
  }

  if (typeof closure.closedAt === "string" && closure.closedAt.trim() &&
      Number.isNaN(Date.parse(closure.closedAt))) {
    errors.push("invalid_closedAt");
  }

  const assigned = Array.isArray(workOrder.assignedTechnicianIds)
    ? workOrder.assignedTechnicianIds
    : (typeof workOrder.assignedToUserId === "string" ? [workOrder.assignedToUserId] : []);
  if (closure.technicianUserId && !assigned.includes(closure.technicianUserId)) {
    errors.push("technician_not_assigned");
  }

  if (closure.partsRequired === true &&
      (!Array.isArray(closure.partsUsed) || closure.partsUsed.length === 0)) {
    errors.push("required_partsUsed");
  }
  if (closure.laborHoursRequired === true &&
      (typeof closure.laborHours !== "number" || !Number.isFinite(closure.laborHours) || closure.laborHours < 0)) {
    errors.push("required_valid_laborHours");
  }
  if (closure.attachmentsRequired === true &&
      (!Array.isArray(closure.attachments) || closure.attachments.length === 0)) {
    errors.push("required_attachments");
  }

  return { valid: errors.length === 0, errors };
}

function closeWorkOrder({ actor, workOrder, closure, resourceSiteIds } = {}) {
  if (!workOrder || typeof workOrder !== "object" || Array.isArray(workOrder) ||
      typeof workOrder.status !== "string" || workOrder.status === "closed" ||
      workOrder.status === "cancelled") {
    return { allowed: false, reason: "invalid_work_order_state" };
  }
  if (!actor || typeof actor.userId !== "string" || !actor.userId ||
      !closure || closure.closedByUserId !== actor.userId) {
    return { allowed: false, reason: "closure_actor_mismatch" };
  }
  const validation = validateWorkOrderClose({ workOrder, closure });
  if (!validation.valid) {
    return { allowed: false, reason: "invalid_closure", errors: validation.errors };
  }
  const decision = authorize({
    actor,
    action: ACTION.WORK_ORDER_CLOSE,
    resourceSiteIds,
  });
  if (!decision.allowed) return decision;

  const previousCycles = workOrder.cycles === undefined ? [] : workOrder.cycles;
  if (!Array.isArray(previousCycles) ||
      !previousCycles.every((cycle, index) =>
        cycle && typeof cycle === "object" &&
        Number.isInteger(cycle.cycleNumber) && cycle.cycleNumber === index + 1
      )) {
    return { allowed: false, reason: "invalid_cycle_history" };
  }
  const currentCycleNumber = workOrder.currentCycleNumber === undefined
    ? previousCycles.length + 1
    : workOrder.currentCycleNumber;
  if (!Number.isSafeInteger(currentCycleNumber) || currentCycleNumber < 1) {
    return { allowed: false, reason: "cycle_number_mismatch" };
  }
  const closureSnapshot = {
    ...closure,
    ...(Array.isArray(closure.partsUsed) ? { partsUsed: [...closure.partsUsed] } : {}),
    ...(Array.isArray(closure.attachments) ? { attachments: [...closure.attachments] } : {}),
  };
  let closedCycles;
  if (previousCycles.length === currentCycleNumber - 1) {
    closedCycles = [...previousCycles, {
      cycleNumber: currentCycleNumber,
      status: "closed",
      closure: closureSnapshot,
    }];
  } else if (previousCycles.length === currentCycleNumber) {
    const activeCycle = previousCycles[currentCycleNumber - 1];
    if (!activeCycle || activeCycle.status === "closed") {
      return { allowed: false, reason: "cycle_number_mismatch" };
    }
    closedCycles = previousCycles.map((cycle, index) => index === currentCycleNumber - 1
      ? { ...cycle, status: "closed", closure: closureSnapshot }
      : cycle);
  } else {
    return { allowed: false, reason: "cycle_number_mismatch" };
  }

  return {
    allowed: true,
    reason: "allowed",
    workOrder: {
      ...workOrder,
      status: "closed",
      currentCycleNumber,
      cycles: closedCycles,
      closure: closureSnapshot,
    },
  };
}

function reopenWorkOrder({ actor, workOrder, reason, reopenedAt, resourceSiteIds } = {}) {
  if (!workOrder || typeof workOrder !== "object" || Array.isArray(workOrder)) {
    return { allowed: false, reason: "invalid_work_order" };
  }
  if (workOrder.status !== "closed") {
    return { allowed: false, reason: "work_order_not_closed" };
  }
  if (!workOrder.closure || typeof workOrder.closure !== "object" ||
      typeof workOrder.closure.closedByUserId !== "string" ||
      typeof workOrder.closure.closedAt !== "string") {
    return { allowed: false, reason: "missing_previous_closure" };
  }
  if (typeof reason !== "string" || reason.trim() === "") {
    return { allowed: false, reason: "reopen_reason_required" };
  }
  if (!actor || typeof actor.userId !== "string" || !actor.userId) {
    return { allowed: false, reason: "invalid_actor" };
  }
  if (typeof reopenedAt !== "string" || Number.isNaN(Date.parse(reopenedAt))) {
    return { allowed: false, reason: "invalid_reopened_at" };
  }

  const decision = authorize({
    actor,
    action: ACTION.WORK_ORDER_REOPEN,
    resourceSiteIds,
  });
  if (!decision.allowed) return decision;

  const previousCycles = workOrder.cycles === undefined ? [] : workOrder.cycles;
  if (!Array.isArray(previousCycles) ||
      !previousCycles.every((cycle, index) =>
        cycle && typeof cycle === "object" &&
        Number.isInteger(cycle.cycleNumber) && cycle.cycleNumber === index + 1
      )) {
    return { allowed: false, reason: "invalid_cycle_history" };
  }

  const inferredCurrentCycle = previousCycles.length || 0;
  const currentCycleNumber = workOrder.currentCycleNumber === undefined
    ? inferredCurrentCycle + 1
    : workOrder.currentCycleNumber;
  if (!Number.isSafeInteger(currentCycleNumber) || currentCycleNumber < 1) {
    return { allowed: false, reason: "cycle_number_mismatch" };
  }

  // A reopened cycle is already present as the final non-closed cycle.
  // Close that entry in place before appending the next cycle. Legacy records
  // may have only prior closed cycles, in which case append the current closure.
  let closedCycles;
  if (previousCycles.length === currentCycleNumber - 1) {
    closedCycles = [...previousCycles, {
      cycleNumber: currentCycleNumber,
      status: "closed",
      closure: {
        ...workOrder.closure,
        ...(Array.isArray(workOrder.closure.partsUsed)
          ? { partsUsed: [...workOrder.closure.partsUsed] } : {}),
        ...(Array.isArray(workOrder.closure.attachments)
          ? { attachments: [...workOrder.closure.attachments] } : {}),
      },
    }];
  } else if (previousCycles.length === currentCycleNumber) {
    const activeCycle = previousCycles[currentCycleNumber - 1];
    if (!activeCycle) {
      return { allowed: false, reason: "cycle_number_mismatch" };
    }
    closedCycles = previousCycles.map((cycle, index) => index === currentCycleNumber - 1
      ? {
          ...cycle,
          status: "closed",
          closure: {
            ...workOrder.closure,
            ...(Array.isArray(workOrder.closure.partsUsed)
              ? { partsUsed: [...workOrder.closure.partsUsed] } : {}),
            ...(Array.isArray(workOrder.closure.attachments)
              ? { attachments: [...workOrder.closure.attachments] } : {}),
          },
        }
      : cycle);
  } else {
    return { allowed: false, reason: "cycle_number_mismatch" };
  }

  const newCycleNumber = currentCycleNumber + 1;
  const newCycle = {
    cycleNumber: newCycleNumber,
    status: "approved",
    reopenedAt,
    reopenedByUserId: actor.userId,
    reopenReason: reason.trim(),
  };

  return {
    allowed: true,
    reason: "allowed",
    workOrder: {
      ...workOrder,
      status: "approved",
      currentCycleNumber: newCycleNumber,
      closure: null,
      cycles: [...closedCycles, newCycle],
    },
  };
}

module.exports = { validateWorkOrderClose, closeWorkOrder, reopenWorkOrder };
