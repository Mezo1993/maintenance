"use strict";
// Maps the legacy users record (app_storage "users") to the trusted principal consumed by auth-boundary.
// Role label mapping follows docs/design/LEGACY_TO_APPROVED_ROLE_MAPPING_PROPOSAL (candidate mapping).
const LEGACY_TO_APPROVED = Object.freeze({
  "أدمن": "مدير النظام",
  "مدير النظام": "مدير النظام",
  "مدير الصيانة": "مدير الصيانة",
  "مهندس صيانة": "مهندس الصيانة",
  "مهندس الصيانة": "مهندس الصيانة",
  "مشرف الصيانة": "مشرف الصيانة",
  "مشرف صيانة": "مشرف الصيانة",
  "فني": "الفني",
  "الفني": "الفني",
  "مسؤول صيانة": "مسؤول الصيانة",
  "مسؤول الصيانة": "مسؤول الصيانة",
  "أمين المستودع": "أمين المستودع",
});

// Legacy-parity ranks (what the shipped UI enforces today). Used for compatibility mode only.
const RANK = Object.freeze({
  "مدير النظام": 4, "مدير الصيانة": 3, "مهندس الصيانة": 2, "مسؤول الصيانة": 1, "الفني": 0, "مشرف الصيانة": 0, "أمين المستودع": 1,
});

function isDisabled(u) {
  return u.active === false || u.disabled === true || u.is_active === false;
}

function principalFromUser(u) {
  if (!u || typeof u !== "object") return null;
  const role = LEGACY_TO_APPROVED[u.role_name];
  const userId = typeof u.user_id === "string" ? u.user_id : "";
  if (!role || !userId) return null;
  const site = u.site_id === undefined || u.site_id === null ? "" : String(u.site_id);
  return { authSubject: userId, userId, role, siteIds: site ? [site] : [], isActive: !isDisabled(u) };
}

function findUserById(users, id) {
  return Array.isArray(users) ? users.find((u) => u && u.user_id === id) || null : null;
}

module.exports = { LEGACY_TO_APPROVED, RANK, principalFromUser, findUserById, isDisabled };
