"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ROLE, ACTION, authorize } = require("../netlify/functions/lib/authorization-policy");

const actor = (role, siteIds = ["SITE-A"], userId = "U-1") => ({ userId, role, siteIds });
const allowed = (role, action, extra = {}) =>
  authorize({ actor: actor(role), action, resourceSiteIds: ["SITE-A"], ...extra }).allowed;

test("the six approved role names are represented exactly", () => {
  assert.deepEqual(Object.values(ROLE), [
    "مدير النظام", "مدير الصيانة", "مهندس الصيانة",
    "مشرف الصيانة", "الفني", "مسؤول الصيانة",
  ]);
});

test("system administrator has oversight/security authority but cannot open, close, or reopen work orders", () => {
  for (const action of [ACTION.WORK_ORDER_OPEN, ACTION.WORK_ORDER_CLOSE, ACTION.WORK_ORDER_REOPEN]) {
    assert.equal(allowed(ROLE.SYSTEM_ADMIN, action), false);
  }
  assert.equal(allowed(ROLE.SYSTEM_ADMIN, ACTION.SECURITY_MANAGE), true);
  assert.equal(allowed(ROLE.SYSTEM_ADMIN, ACTION.WORK_ORDER_READ), true);
});

test("maintenance manager can open, close, reopen, and approve transfers", () => {
  for (const action of [ACTION.WORK_ORDER_OPEN, ACTION.WORK_ORDER_CLOSE, ACTION.WORK_ORDER_REOPEN, ACTION.TRANSFER_APPROVE]) {
    assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, action), true);
  }
});

test("engineer can open, close, and reopen within assigned site", () => {
  for (const action of [ACTION.WORK_ORDER_OPEN, ACTION.WORK_ORDER_CLOSE, ACTION.WORK_ORDER_REOPEN]) {
    assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, action), true);
  }
});

test("supervisor can close and assign but cannot open or reopen", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_CLOSE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_ASSIGN), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_OPEN), false);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_REOPEN), false);
});

test("technician can execute only an assigned work order", () => {
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.WORK_ORDER_EXECUTE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-1",
  }).allowed, true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.WORK_ORDER_EXECUTE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-2",
  }).allowed, false);
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.WORK_ORDER_CLOSE), false);
});

test("maintenance officer can manage requests but cannot close work orders", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.REQUEST_MANAGE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.WORK_ORDER_CLOSE), false);
});

test("global system administration does not require an operational site assignment", () => {
  const admin = actor(ROLE.SYSTEM_ADMIN, [], "ADMIN-1");
  for (const action of [ACTION.USER_ROLE_MANAGE, ACTION.SECURITY_MANAGE, ACTION.SECURITY_AUDIT_READ, ACTION.USER_ACCOUNT_MANAGE]) {
    assert.deepEqual(authorize({ actor: admin, action }), { allowed: true, reason: "allowed" });
  }
  assert.deepEqual(authorize({
    actor: admin, action: ACTION.WORK_ORDER_READ, resourceSiteIds: ["SITE-A"],
  }), { allowed: false, reason: "site_scope_denied" });
});

test("maintenance-manager account management remains limited to assigned sites", () => {
  assert.deepEqual(authorize({
    actor: actor(ROLE.MAINTENANCE_MANAGER, []),
    action: ACTION.USER_ACCOUNT_MANAGE, resourceSiteIds: ["SITE-A"],
  }), { allowed: false, reason: "site_scope_denied" });
  assert.deepEqual(authorize({
    actor: actor(ROLE.MAINTENANCE_MANAGER, ["SITE-A"]),
    action: ACTION.USER_ACCOUNT_MANAGE, resourceSiteIds: ["SITE-A"],
  }), { allowed: true, reason: "allowed" });
  assert.deepEqual(authorize({
    actor: actor(ROLE.MAINTENANCE_MANAGER, []),
    action: ACTION.SECURITY_MANAGE,
  }), { allowed: false, reason: "role_action_denied" });
});

test("unknown roles and actions fail closed", () => {
  assert.equal(authorize({
    actor: actor("دور غير معروف"), action: ACTION.WORK_ORDER_READ,
    resourceSiteIds: ["SITE-A"],
  }).allowed, false);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, "unlisted.action"), false);
});

test("site isolation denies access outside the actor's assigned sites", () => {
  const result = authorize({
    actor: actor(ROLE.MAINTENANCE_ENGINEER, ["SITE-A"]),
    action: ACTION.WORK_ORDER_READ, resourceSiteIds: ["SITE-B"],
  });
  assert.deepEqual(result, { allowed: false, reason: "site_scope_denied" });
});

test("cross-site transfer approval requires access to both source and destination", () => {
  const result = authorize({
    actor: actor(ROLE.MAINTENANCE_MANAGER, ["SITE-A"]),
    action: ACTION.TRANSFER_APPROVE, resourceSiteIds: ["SITE-A", "SITE-B"],
  });
  assert.equal(result.allowed, false);
});

test("missing resource scope fails closed", () => {
  assert.equal(authorize({
    actor: actor(ROLE.MAINTENANCE_MANAGER),
    action: ACTION.WORK_ORDER_READ,
  }).allowed, false);
});

test("malformed or client-incomplete actor context fails closed", () => {
  for (const badActor of [null, {}, { userId: "U-1", role: ROLE.MAINTENANCE_MANAGER }, { userId: "U-1", role: ROLE.MAINTENANCE_MANAGER, siteIds: [""] }]) {
    assert.equal(authorize({
      actor: badActor, action: ACTION.WORK_ORDER_READ, resourceSiteIds: ["SITE-A"],
    }).allowed, false);
  }
});


test("equipment transfer final approval is reserved to maintenance manager", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.TRANSFER_APPROVE), true);
  for (const role of [ROLE.SYSTEM_ADMIN, ROLE.MAINTENANCE_ENGINEER, ROLE.MAINTENANCE_SUPERVISOR, ROLE.TECHNICIAN, ROLE.MAINTENANCE_OFFICER]) {
    assert.equal(allowed(role, ACTION.TRANSFER_APPROVE), false);
  }
});

test("inventory adjustment approval is reserved to maintenance manager", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.INVENTORY_ADJUST_APPROVE), true);
  for (const role of [ROLE.SYSTEM_ADMIN, ROLE.MAINTENANCE_ENGINEER, ROLE.MAINTENANCE_SUPERVISOR, ROLE.TECHNICIAN, ROLE.MAINTENANCE_OFFICER]) {
    assert.equal(allowed(role, ACTION.INVENTORY_ADJUST_APPROVE), false);
  }
});

test("spare-parts workflow follows the approved separation of duties", () => {
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.SPARE_PART_REQUEST), true);
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.SPARE_PART_RECEIVE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.SPARE_PART_REVIEW), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.SPARE_PART_TECHNICAL_NEED), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.SPARE_PART_APPROVE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.SPARE_PART_APPROVE), false);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.SPARE_PART_SUPERVISOR_REVIEW), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.SPARE_PART_COORDINATE), true);
  assert.equal(allowed(ROLE.SYSTEM_ADMIN, ACTION.SPARE_PART_REQUEST), false);
});

test("purchase request workflow separates creation, technical review, and manager approval", () => {
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.PURCHASE_REQUEST_CREATE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.PURCHASE_REQUEST_CREATE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.PURCHASE_REQUEST_TECHNICAL_REVIEW), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.PURCHASE_REQUEST_APPROVE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.PURCHASE_REQUEST_APPROVE), false);
  assert.equal(allowed(ROLE.SYSTEM_ADMIN, ACTION.PURCHASE_REQUEST_APPROVE), false);
});

test("operational and audit reads require site scope, and technician reads are task-limited", () => {
  for (const role of [
    ROLE.SYSTEM_ADMIN, ROLE.MAINTENANCE_MANAGER, ROLE.MAINTENANCE_ENGINEER,
    ROLE.MAINTENANCE_SUPERVISOR, ROLE.MAINTENANCE_OFFICER,
  ]) {
    assert.equal(allowed(role, ACTION.OPERATIONAL_READ), true);
    assert.equal(allowed(role, ACTION.AUDIT_READ), true);
  }
  for (const action of [ACTION.OPERATIONAL_READ, ACTION.AUDIT_READ]) {
    assert.equal(authorize({
      actor: actor(ROLE.TECHNICIAN), action,
      resourceSiteIds: ["SITE-A"], assignedToUserId: "U-1",
    }).allowed, true);
    assert.equal(authorize({
      actor: actor(ROLE.TECHNICIAN), action,
      resourceSiteIds: ["SITE-A"], assignedToUserId: "U-2",
    }).allowed, false);
  }
  assert.equal(authorize({
    actor: actor(ROLE.SYSTEM_ADMIN, []), action: ACTION.OPERATIONAL_READ,
    resourceSiteIds: ["SITE-A"],
  }).allowed, false);
});

test("manager oversight and exception actions remain distinct from supervisor and engineer execution", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.WORK_ORDER_ASSIGN_OVERRIDE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.TECHNICAL_EXCEPTION_REVIEW), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_ASSIGN), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.WORK_ORDER_TECHNICAL_SUPERVISE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.WORK_ORDER_ASSIGN), false);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_ASSIGN_OVERRIDE), false);
});

test("equipment transfer review, coordination, and assigned field evidence are separated", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.TRANSFER_TECHNICAL_REVIEW), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.TRANSFER_COORDINATE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.TRANSFER_COORDINATE), true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.TRANSFER_EVIDENCE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-1",
  }).allowed, true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.TRANSFER_EVIDENCE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-2",
  }).allowed, false);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.TRANSFER_APPROVE), false);
});

test("maintenance request creation is available to operational roles but not system administrator", () => {
  for (const role of [
    ROLE.MAINTENANCE_MANAGER, ROLE.MAINTENANCE_ENGINEER,
    ROLE.MAINTENANCE_SUPERVISOR, ROLE.TECHNICIAN, ROLE.MAINTENANCE_OFFICER,
  ]) assert.equal(allowed(role, ACTION.REQUEST_CREATE), true);
  assert.equal(allowed(ROLE.SYSTEM_ADMIN, ACTION.REQUEST_CREATE), false);
});

test("priority reporting, recommendation, setting, and critical approval follow separation of duties", () => {
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.FAULT_OBSERVATION), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.FAULT_COORDINATE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.TECHNICAL_DIAGNOSIS), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.SEVERITY_ASSESS), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.PRIORITY_RECOMMEND), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.OPERATIONAL_TRIAGE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.PRIORITY_SET), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.PRIORITY_APPROVE_CRITICAL), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.PRIORITY_SET), false);
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.PRIORITY_APPROVE_CRITICAL), false);
});

test("work-order waiting and technical completion follow role and assignment boundaries", () => {
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.WORK_ORDER_WAIT_RECORD,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-1",
  }).allowed, true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.WORK_ORDER_WAIT_RECORD,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-2",
  }).allowed, false);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_WAIT_REVIEW), true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.WORK_ORDER_TECHNICAL_COMPLETE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-1",
  }).allowed, true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.WORK_ORDER_TECHNICAL_COMPLETE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-2",
  }).allowed, false);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.WORK_ORDER_TECHNICAL_COMPLETE), false);
});

test("preventive maintenance responsibilities follow the approved role matrix", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.PM_DEFINE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.PM_APPROVE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.PM_DISTRIBUTE), true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.PM_EXECUTE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-1",
  }).allowed, true);
  assert.equal(authorize({
    actor: actor(ROLE.TECHNICIAN), action: ACTION.PM_EXECUTE,
    resourceSiteIds: ["SITE-A"], assignedToUserId: "U-2",
  }).allowed, false);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.PM_SCHEDULE_TRACK), true);
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.PM_APPROVE), false);
});

test("inventory count, technical review, coordination, and final adjustment approval are separated", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.INVENTORY_COUNT_RECORD), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.INVENTORY_COUNT_REVIEW), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.INVENTORY_TECHNICAL_REVIEW), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.INVENTORY_COORDINATE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.INVENTORY_ADJUST_APPROVE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.INVENTORY_ADJUST_APPROVE), false);
});

test("purchase request justification and tracking remain separate from final manager approval", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.PURCHASE_REQUEST_JUSTIFY), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.PURCHASE_REQUEST_TRACK), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.PURCHASE_REQUEST_APPROVE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.PURCHASE_REQUEST_APPROVE), false);
});

test("supplier evaluation and feedback follow role responsibilities", () => {
  assert.equal(allowed(ROLE.MAINTENANCE_ENGINEER, ACTION.SUPPLIER_TECHNICAL_EVALUATE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.SUPPLIER_MANAGEMENT_DECIDE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_SUPERVISOR, ACTION.SUPPLIER_DELIVERY_FEEDBACK), true);
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.SUPPLIER_FIELD_FEEDBACK), true);
  assert.equal(allowed(ROLE.MAINTENANCE_OFFICER, ACTION.SUPPLIER_REGISTER_TRACK), true);
  assert.equal(allowed(ROLE.TECHNICIAN, ACTION.SUPPLIER_MANAGEMENT_DECIDE), false);
});

test("multi-site engineers can act only within their explicitly assigned sites", () => {
  const result = authorize({
    actor: actor(ROLE.MAINTENANCE_ENGINEER, ["SITE-A", "SITE-C"]),
    action: ACTION.WORK_ORDER_OPEN,
    resourceSiteIds: ["SITE-C"],
  });
  assert.equal(result.allowed, true);
  const denied = authorize({
    actor: actor(ROLE.MAINTENANCE_ENGINEER, ["SITE-A", "SITE-C"]),
    action: ACTION.WORK_ORDER_OPEN,
    resourceSiteIds: ["SITE-B"],
  });
  assert.equal(denied.allowed, false);
});


test("system administrator and maintenance manager can manage user accounts, but only admin can change roles or security settings", () => {
  for (const role of [ROLE.SYSTEM_ADMIN, ROLE.MAINTENANCE_MANAGER]) {
    assert.equal(allowed(role, ACTION.USER_ACCOUNT_MANAGE), true);
  }
  assert.equal(allowed(ROLE.SYSTEM_ADMIN, ACTION.USER_ROLE_MANAGE), true);
  assert.equal(allowed(ROLE.SYSTEM_ADMIN, ACTION.SECURITY_MANAGE), true);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.USER_ROLE_MANAGE), false);
  assert.equal(allowed(ROLE.MAINTENANCE_MANAGER, ACTION.SECURITY_MANAGE), false);
  for (const role of [ROLE.MAINTENANCE_ENGINEER, ROLE.MAINTENANCE_SUPERVISOR, ROLE.TECHNICIAN, ROLE.MAINTENANCE_OFFICER]) {
    assert.equal(allowed(role, ACTION.USER_ACCOUNT_MANAGE), false);
    assert.equal(allowed(role, ACTION.USER_ROLE_MANAGE), false);
    assert.equal(allowed(role, ACTION.SECURITY_MANAGE), false);
  }
});


test("technician may read and technically update only assigned work orders", () => {
  for (const action of [ACTION.WORK_ORDER_READ, ACTION.WORK_ORDER_EXECUTE, ACTION.TECHNICAL_UPDATE]) {
    assert.equal(authorize({
      actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
      action, resourceSiteIds: ["SITE-A"], assignedToUserId: "TECH-1",
    }).allowed, true);
    assert.deepEqual(authorize({
      actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
      action, resourceSiteIds: ["SITE-A"], assignedToUserId: "TECH-2",
    }), { allowed: false, reason: "not_assigned_to_actor" });
    assert.deepEqual(authorize({
      actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
      action, resourceSiteIds: ["SITE-A"],
    }), { allowed: false, reason: "not_assigned_to_actor" });
  }
});


test("spare-part usage is restricted to technicians within their assigned site", () => {
  assert.deepEqual(authorize({
    actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
    action: ACTION.SPARE_PART_USE,
    resourceSiteIds: ["SITE-A"],
    assignedToUserId: "TECH-1",
  }), { allowed: true, reason: "allowed" });
  for (const role of [
    ROLE.SYSTEM_ADMIN, ROLE.MAINTENANCE_MANAGER, ROLE.MAINTENANCE_ENGINEER,
    ROLE.MAINTENANCE_SUPERVISOR, ROLE.MAINTENANCE_OFFICER,
  ]) {
    assert.equal(allowed(role, ACTION.SPARE_PART_USE), false);
  }
  assert.deepEqual(authorize({
    actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
    action: ACTION.SPARE_PART_USE,
    resourceSiteIds: ["SITE-B"],
    assignedToUserId: "TECH-1",
  }), { allowed: false, reason: "site_scope_denied" });
  assert.deepEqual(authorize({
    actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
    action: ACTION.SPARE_PART_USE,
    resourceSiteIds: ["SITE-A"],
    assignedToUserId: "TECH-1",
  }), { allowed: true, reason: "allowed" });
  assert.deepEqual(authorize({
    actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
    action: ACTION.SPARE_PART_USE,
    resourceSiteIds: ["SITE-A"],
    assignedToUserId: "TECH-2",
  }), { allowed: false, reason: "not_assigned_to_actor" });
  assert.deepEqual(authorize({
    actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
    action: ACTION.SPARE_PART_USE,
    resourceSiteIds: ["SITE-A"],
  }), { allowed: false, reason: "not_assigned_to_actor" });
  assert.deepEqual(authorize({
    actor: actor(ROLE.TECHNICIAN, [], "TECH-1"),
    action: ACTION.SPARE_PART_USE,
    resourceSiteIds: ["SITE-A"],
    assignedToUserId: "TECH-1",
  }), { allowed: false, reason: "site_scope_denied" });
});


test("every technician task-scoped action requires an explicit matching assignment", () => {
  const taskActions = [
    ACTION.OPERATIONAL_READ,
    ACTION.AUDIT_READ,
    ACTION.WORK_ORDER_READ,
    ACTION.WORK_ORDER_EXECUTE,
    ACTION.TECHNICAL_UPDATE,
    ACTION.WORK_ORDER_WAIT_RECORD,
    ACTION.WORK_ORDER_TECHNICAL_COMPLETE,
    ACTION.PM_EXECUTE,
    ACTION.TRANSFER_EVIDENCE,
    ACTION.SPARE_PART_USE,
  ];
  for (const action of taskActions) {
    const base = {
      actor: actor(ROLE.TECHNICIAN, ["SITE-A"], "TECH-1"),
      action,
      resourceSiteIds: ["SITE-A"],
    };
    assert.deepEqual(
      authorize({ ...base, assignedToUserId: "TECH-1" }),
      { allowed: true, reason: "allowed" },
      action + " should allow the assigned technician",
    );
    for (const assignedToUserId of [undefined, "TECH-2"]) {
      assert.deepEqual(
        authorize({ ...base, assignedToUserId }),
        { allowed: false, reason: "not_assigned_to_actor" },
        action + " should deny missing or mismatched assignment",
      );
    }
  }
});

test("global role and security actions remain exclusive to the system administrator", () => {
  const globalActions = [
    ACTION.USER_ROLE_MANAGE,
    ACTION.SECURITY_MANAGE,
    ACTION.SECURITY_AUDIT_READ,
  ];
  for (const role of [
    ROLE.MAINTENANCE_MANAGER,
    ROLE.MAINTENANCE_ENGINEER,
    ROLE.MAINTENANCE_SUPERVISOR,
    ROLE.TECHNICIAN,
    ROLE.MAINTENANCE_OFFICER,
  ]) {
    for (const action of globalActions) {
      assert.deepEqual(
        authorize({ actor: actor(role, []), action }),
        { allowed: false, reason: "role_action_denied" },
        role + " must not receive " + action,
      );
    }
  }
  for (const action of globalActions) {
    assert.deepEqual(
      authorize({ actor: actor(ROLE.SYSTEM_ADMIN, []), action }),
      { allowed: true, reason: "allowed" },
    );
  }
});

test("all resource sites must be within the actor's explicit membership set", () => {
  const scopedActor = actor(ROLE.MAINTENANCE_ENGINEER, ["SITE-A", "SITE-C"]);
  assert.deepEqual(authorize({
    actor: scopedActor,
    action: ACTION.WORK_ORDER_READ,
    resourceSiteIds: ["SITE-A", "SITE-C"],
  }), { allowed: true, reason: "allowed" });
  for (const resourceSiteIds of [
    ["SITE-A", "SITE-B"],
    ["SITE-B", "SITE-A"],
    ["SITE-A", ""],
    [],
  ]) {
    assert.equal(authorize({
      actor: scopedActor,
      action: ACTION.WORK_ORDER_READ,
      resourceSiteIds,
    }).allowed, false);
  }
});

test("operational actions fail closed for users with no site memberships", () => {
  for (const role of [
    ROLE.MAINTENANCE_MANAGER,
    ROLE.MAINTENANCE_ENGINEER,
    ROLE.MAINTENANCE_SUPERVISOR,
    ROLE.TECHNICIAN,
    ROLE.MAINTENANCE_OFFICER,
  ]) {
    assert.equal(authorize({
      actor: actor(role, []),
      action: ACTION.OPERATIONAL_READ,
      resourceSiteIds: ["SITE-A"],
      assignedToUserId: "U-1",
    }).allowed, false);
  }
  assert.equal(authorize({
    actor: actor(ROLE.SYSTEM_ADMIN, []),
    action: ACTION.OPERATIONAL_READ,
    resourceSiteIds: ["SITE-A"],
  }).allowed, false);
});
