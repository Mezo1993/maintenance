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
  WORK_ORDER_READ: "work_order.read",
  WORK_ORDER_OPEN: "work_order.open",
  WORK_ORDER_CLOSE: "work_order.close",
  WORK_ORDER_REOPEN: "work_order.reopen",
  WORK_ORDER_ASSIGN: "work_order.assign",
  WORK_ORDER_EXECUTE: "work_order.execute",
  TECHNICAL_UPDATE: "work_order.technical_update",
  REQUEST_MANAGE: "request.manage",
  USER_ROLE_MANAGE: "user.role.manage",
  SECURITY_MANAGE: "security.manage",
  TRANSFER_APPROVE: "equipment_transfer.approve",
  INVENTORY_ADJUST_APPROVE: "inventory_adjustment.approve",
});

const ROLE_ACTIONS = new Map([
  [ROLE.SYSTEM_ADMIN, new Set([ACTION.WORK_ORDER_READ, ACTION.USER_ROLE_MANAGE, ACTION.SECURITY_MANAGE])],
  [ROLE.MAINTENANCE_MANAGER, new Set([
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_OPEN, ACTION.WORK_ORDER_CLOSE,
    ACTION.WORK_ORDER_REOPEN, ACTION.TRANSFER_APPROVE, ACTION.INVENTORY_ADJUST_APPROVE,
  ])],
  [ROLE.MAINTENANCE_ENGINEER, new Set([
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_OPEN, ACTION.WORK_ORDER_CLOSE,
    ACTION.WORK_ORDER_REOPEN, ACTION.TECHNICAL_UPDATE,
  ])],
  [ROLE.MAINTENANCE_SUPERVISOR, new Set([
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_CLOSE, ACTION.WORK_ORDER_ASSIGN,
  ])],
  [ROLE.TECHNICIAN, new Set([
    ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_EXECUTE, ACTION.TECHNICAL_UPDATE,
  ])],
  [ROLE.MAINTENANCE_OFFICER, new Set([
    ACTION.WORK_ORDER_READ, ACTION.REQUEST_MANAGE,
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

  if (action === ACTION.WORK_ORDER_EXECUTE && assignedToUserId !== actor.userId) {
    return { allowed: false, reason: "not_assigned_to_actor" };
  }

  // All site-scoped operations fail closed. Cross-site operations require
  // explicit access to every involved site, not merely one of them.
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
