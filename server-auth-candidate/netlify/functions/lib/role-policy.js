"use strict";
// Single capability table for the seven approved roles (server side, authoritative).
// Role names here are the APPROVED names (the output of legacy-principal LEGACY_TO_APPROVED), never request input.
// The same table is sent to the UI at login (`caps`) so the UI only decides what to SHOW; the server decides what is ALLOWED.
// Phase 1 content: work-order closing. Later phases add capabilities to this table instead of scattering role checks.
const ROLE = Object.freeze({
  SYSTEM_ADMIN: "مدير النظام",
  MAINTENANCE_MANAGER: "مدير الصيانة",
  MAINTENANCE_ENGINEER: "مهندس الصيانة",
  MAINTENANCE_SUPERVISOR: "مشرف الصيانة",
  TECHNICIAN: "الفني",
  MAINTENANCE_OFFICER: "مسؤول الصيانة",
  STOREKEEPER: "أمين المستودع",
});

// capability -> roles allowed. Owner decision 2026-12: the supervisor and the maintenance officer may close work orders.
// Closing is a dedicated action: it never grants the supervisor any other write permission (no rank change).
const CAPABILITIES = ({
  "workorder.close": Object.freeze([
    ROLE.SYSTEM_ADMIN, ROLE.MAINTENANCE_MANAGER, ROLE.MAINTENANCE_ENGINEER, ROLE.MAINTENANCE_SUPERVISOR, ROLE.MAINTENANCE_OFFICER,
  ]),
});

// Financial visibility (owner decision 2026-12-27). The technician and the supervisor never see money values.
// The storekeeper keeps purchase invoices and receipt prices (spareparts / invoices) but never sees work-order cost.
const FULL_FINANCE = Object.freeze([ROLE.SYSTEM_ADMIN, ROLE.MAINTENANCE_MANAGER, ROLE.MAINTENANCE_ENGINEER, ROLE.MAINTENANCE_OFFICER]);
CAPABILITIES["finance.view"] = FULL_FINANCE;
CAPABILITIES["finance.receipt_prices"] = Object.freeze([...FULL_FINANCE, ROLE.STOREKEEPER]);
CAPABILITIES["finance.workorder_cost"] = FULL_FINANCE;
Object.freeze(CAPABILITIES);

const can = (role, capability) => Array.isArray(CAPABILITIES[capability]) && CAPABILITIES[capability].includes(role);

// flat, JSON-safe view for the UI: { workorder_close: true, ... }
function capsFor(role) {
  const out = {};
  for (const name of Object.keys(CAPABILITIES)) out[name.replace(/\./g, "_")] = can(role, name);
  return out;
}

module.exports = { ROLE, CAPABILITIES, can, capsFor };
