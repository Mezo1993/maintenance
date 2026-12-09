"use strict";

// Design-stage authorization reference only.
// Callers MUST construct actor from a verified server-side identity and trusted
// role/site assignments. Never pass request-body role, userId, or siteIds here.
// This module is not wired to the production Netlify function.
const ROLE = Object.freeze({
  SYSTEM_ADMIN: "مدير النظام",
  MAINTENANCE_MANAGER: "مدير الصيانة",
  MAINTENANCE_ENGINEER: "مهندس الصيانة",
  MAINTENANCE_SUPERVISOR: "مشرف الصيانة",
  TECHNICIAN: "الفني",
  MAINTENANCE_OFFICER: "مسؤول الصيانة",
});

const ACTION = Object.freeze({
  OPERATIONAL_READ: "operational.read",
  AUDIT_READ: "audit.read",
  SECURITY_AUDIT_READ: "security_audit.read",
  WORK_ORDER_READ: "work_order.read",
  WORK_ORDER_ASSIGN_OVERRIDE: "work_order.assign_override",
  WORK_ORDER_TECHNICAL_SUPERVISE: "work_order.technical_supervise",
  TECHNICAL_EXCEPTION_REVIEW: "fault.technical_exception_review",
  TRANSFER_TECHNICAL_REVIEW: "equipment_transfer.technical_review",
  TRANSFER_COORDINATE: "equipment_transfer.coordinate",
  TRANSFER_EVIDENCE: "equipment_transfer.evidence",
  WORK_ORDER_OPEN: "work_order.open",
  WORK_ORDER_CLOSE: "work_order.close",
  WORK_ORDER_REOPEN: "work_order.reopen",
  WORK_ORDER_ASSIGN: "work_order.assign",
  WORK_ORDER_EXECUTE: "work_order.execute",
  TECHNICAL_UPDATE: "work_order.technical_update",
  REQUEST_CREATE: "request.create",
  REQUEST_MANAGE: "request.manage",
  FAULT_OBSERVATION: "fault.observation",
  FAULT_COORDINATE: "fault.coordinate",
  TECHNICAL_DIAGNOSIS: "fault.technical_diagnosis",
  SEVERITY_ASSESS: "fault.severity_assess",
  OPERATIONAL_TRIAGE: "fault.operational_triage",
  PRIORITY_RECOMMEND: "priority.recommend",
  PRIORITY_SET: "priority.set",
  PRIORITY_APPROVE_CRITICAL: "priority.approve_critical",
  WORK_ORDER_WAIT_RECORD: "work_order.wait_record",
  WORK_ORDER_WAIT_REVIEW: "work_order.wait_review",
  WORK_ORDER_TECHNICAL_COMPLETE: "work_order.technical_complete",
  PM_DEFINE: "pm.define",
  PM_APPROVE: "pm.approve",
  PM_DISTRIBUTE: "pm.distribute",
  PM_EXECUTE: "pm.execute",
  PM_SCHEDULE_TRACK: "pm.schedule_track",
  INVENTORY_COUNT_RECORD: "inventory.count_record",
  INVENTORY_COUNT_REVIEW: "inventory.count_review",
  INVENTORY_TECHNICAL_REVIEW: "inventory.technical_review",
  INVENTORY_COORDINATE: "inventory.coordinate",
  PURCHASE_REQUEST_JUSTIFY: "purchase_request.justify",
  PURCHASE_REQUEST_TRACK: "purchase_request.track",
  SUPPLIER_TECHNICAL_EVALUATE: "supplier.technical_evaluate",
  SUPPLIER_MANAGEMENT_DECIDE: "supplier.management_decide",
  SUPPLIER_DELIVERY_FEEDBACK: "supplier.delivery_feedback",
  SUPPLIER_FIELD_FEEDBACK: "supplier.field_feedback",
  SUPPLIER_REGISTER_TRACK: "supplier.register_track",
  SPARE_PART_USE: "spare_part.use",
  SPARE_PART_TECHNICAL_NEED: "spare_part.technical_need",
  USER_ACCOUNT_MANAGE: "user.account.manage",
  USER_ROLE_MANAGE: "user.role.manage",
  SECURITY_MANAGE: "security.manage",
  TRANSFER_APPROVE: "equipment_transfer.approve",
  INVENTORY_ADJUST_APPROVE: "inventory_adjustment.approve",
  SPARE_PART_REQUEST: "spare_part.request",
  SPARE_PART_APPROVE: "spare_part.manager_approval",
  SPARE_PART_REVIEW: "spare_part.engineering_review",
  SPARE_PART_SUPERVISOR_REVIEW: "spare_part.supervisor_review",
  SPARE_PART_RECEIVE: "spare_part.receive",
  SPARE_PART_COORDINATE: "spare_part.coordinate",
  PURCHASE_REQUEST_CREATE: "purchase_request.create",
  PURCHASE_REQUEST_TECHNICAL_REVIEW: "purchase_request.technical_review",
  PURCHASE_REQUEST_APPROVE: "purchase_request.maintenance_approve",
});

// These administrative actions are intentionally global. They must not be
// blocked merely because a system administrator has no operational site
// assignment. Maintenance-manager account operations remain site-scoped.
const GLOBAL_ACTIONS = new Set([
  ACTION.USER_ROLE_MANAGE,
  ACTION.SECURITY_MANAGE,
  ACTION.SECURITY_AUDIT_READ,
]);

const ROLE_ACTIONS = new Map([
  [ROLE.SYSTEM_ADMIN, new Set([
    ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ, ACTION.WORK_ORDER_READ,
    ACTION.USER_ACCOUNT_MANAGE, ACTION.USER_ROLE_MANAGE,
    ACTION.SECURITY_MANAGE, ACTION.SECURITY_AUDIT_READ,
  ])],
  [ROLE.MAINTENANCE_MANAGER, new Set([
    ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ,
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_OPEN, ACTION.WORK_ORDER_CLOSE,
    ACTION.WORK_ORDER_REOPEN, ACTION.WORK_ORDER_ASSIGN_OVERRIDE,
    ACTION.TECHNICAL_EXCEPTION_REVIEW, ACTION.USER_ACCOUNT_MANAGE,
    ACTION.TRANSFER_APPROVE, ACTION.INVENTORY_ADJUST_APPROVE,
    ACTION.SPARE_PART_APPROVE, ACTION.PURCHASE_REQUEST_APPROVE,
    ACTION.REQUEST_CREATE, ACTION.PRIORITY_APPROVE_CRITICAL,
    ACTION.PM_APPROVE, ACTION.SUPPLIER_MANAGEMENT_DECIDE,
  ])],
  [ROLE.MAINTENANCE_ENGINEER, new Set([
    ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ,
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_OPEN, ACTION.WORK_ORDER_CLOSE,
    ACTION.WORK_ORDER_REOPEN, ACTION.TECHNICAL_UPDATE,
    ACTION.WORK_ORDER_TECHNICAL_SUPERVISE,
    ACTION.TRANSFER_TECHNICAL_REVIEW, ACTION.SPARE_PART_REVIEW,
    ACTION.SPARE_PART_TECHNICAL_NEED, ACTION.PURCHASE_REQUEST_TECHNICAL_REVIEW,
    ACTION.REQUEST_CREATE, ACTION.TECHNICAL_DIAGNOSIS, ACTION.SEVERITY_ASSESS,
    ACTION.PRIORITY_RECOMMEND, ACTION.PM_DEFINE,
    ACTION.INVENTORY_TECHNICAL_REVIEW, ACTION.SUPPLIER_TECHNICAL_EVALUATE,
  ])],
  [ROLE.MAINTENANCE_SUPERVISOR, new Set([
    ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ,
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_CLOSE, ACTION.WORK_ORDER_ASSIGN,
    ACTION.TRANSFER_COORDINATE, ACTION.SPARE_PART_SUPERVISOR_REVIEW,
    ACTION.REQUEST_CREATE,
    ACTION.OPERATIONAL_TRIAGE, ACTION.PRIORITY_SET,
    ACTION.WORK_ORDER_WAIT_REVIEW, ACTION.PM_DISTRIBUTE,
    ACTION.INVENTORY_COUNT_RECORD, ACTION.INVENTORY_COUNT_REVIEW,
    ACTION.PURCHASE_REQUEST_JUSTIFY,
    ACTION.SUPPLIER_DELIVERY_FEEDBACK,
  ])],
  [ROLE.TECHNICIAN, new Set([
    ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ,
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_EXECUTE, ACTION.TECHNICAL_UPDATE,
    ACTION.TRANSFER_EVIDENCE, ACTION.SPARE_PART_REQUEST,
    ACTION.SPARE_PART_RECEIVE, ACTION.SPARE_PART_USE,
    ACTION.PURCHASE_REQUEST_CREATE, ACTION.REQUEST_CREATE,
    ACTION.FAULT_OBSERVATION, ACTION.WORK_ORDER_WAIT_RECORD,
    ACTION.WORK_ORDER_TECHNICAL_COMPLETE, ACTION.PM_EXECUTE,
    ACTION.SUPPLIER_FIELD_FEEDBACK,
  ])],
  [ROLE.MAINTENANCE_OFFICER, new Set([
    ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ,
    ACTION.WORK_ORDER_READ, ACTION.REQUEST_MANAGE, ACTION.SPARE_PART_COORDINATE,
    ACTION.TRANSFER_COORDINATE, ACTION.PURCHASE_REQUEST_CREATE, ACTION.REQUEST_CREATE,
    ACTION.FAULT_COORDINATE, ACTION.PM_SCHEDULE_TRACK,
    ACTION.INVENTORY_COORDINATE, ACTION.PURCHASE_REQUEST_TRACK,
    ACTION.SUPPLIER_REGISTER_TRACK,
  ])],
]);

function authorize({ actor, action, resourceSiteIds = [], assignedToUserId } = {}) {
  if (!actor || typeof actor.userId !== "string" || !actor.userId ||
      typeof actor.role !== "string" || !Array.isArray(actor.siteIds) ||
      !actor.siteIds.every((id) => typeof id === "string" && id.length > 0) ||
      typeof action !== "string" || !Array.isArray(resourceSiteIds) ||
      !resourceSiteIds.every((id) => typeof id === "string" && id.length > 0)) {
    return { allowed: false, reason: "invalid_context" };
  }

  const actions = ROLE_ACTIONS.get(actor.role);
  if (!actions || !actions.has(action)) {
    return { allowed: false, reason: "role_action_denied" };
  }

  // Technicians may only read, execute, or update a work order assigned to them.
  // Assignment must be resolved by the trusted server, never from client claims.
  if (actor.role === ROLE.TECHNICIAN &&
      [ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ, ACTION.WORK_ORDER_READ,
        ACTION.WORK_ORDER_EXECUTE, ACTION.TECHNICAL_UPDATE,
        ACTION.WORK_ORDER_WAIT_RECORD, ACTION.WORK_ORDER_TECHNICAL_COMPLETE,
        ACTION.PM_EXECUTE, ACTION.TRANSFER_EVIDENCE, ACTION.SPARE_PART_USE].includes(action) &&
      assignedToUserId !== actor.userId) {
    return { allowed: false, reason: "not_assigned_to_actor" };
  }

  // System administration is global by design. A system administrator
  // may manage account profiles globally; role/security administration is
  // global-only and remains denied to every other role by ROLE_ACTIONS.
  const globalAccountAdmin =
    actor.role === ROLE.SYSTEM_ADMIN && action === ACTION.USER_ACCOUNT_MANAGE;
  if (GLOBAL_ACTIONS.has(action) || globalAccountAdmin) {
    return { allowed: true, reason: "allowed" };
  }

  // All operational and maintenance-manager account operations fail closed
  // without explicit site scope. Cross-site actions require every site.
  if (resourceSiteIds.length === 0) {
    return { allowed: false, reason: "missing_resource_scope" };
  }
  const allowedSites = new Set(actor.siteIds);
  if (!resourceSiteIds.every((siteId) => allowedSites.has(siteId))) {
    return { allowed: false, reason: "site_scope_denied" };
  }

  return { allowed: true, reason: "allowed" };
}

module.exports = { ROLE, ACTION, authorize };
