"use strict";

// Design-stage authentication boundary. Not wired to the live Netlify handler.
// verifyAccessToken MUST verify the bearer token with Supabase Auth (e.g. auth.getUser(token));
// never decode a JWT locally and treat its unverified payload as identity.
// resolvePrincipal MUST query trusted server-side account/membership records by Auth subject.
// Neither callback may derive identity, role, or site scope from request JSON.
const APPROVED_ROLES = new Set([
  "مدير النظام",
  "مدير الصيانة",
  "مهندس الصيانة",
  "مشرف الصيانة",
  "الفني",
  "مسؤول الصيانة",
  "أمين المستودع",
]);

function getAuthorizationHeader(headers) {
  if (!headers || typeof headers !== "object") return "";
  return headers.authorization || headers.Authorization || "";
}

async function authenticateRequest(event, { verifyAccessToken, resolvePrincipal } = {}) {
  if (typeof verifyAccessToken !== "function" || typeof resolvePrincipal !== "function") {
    return { ok: false, statusCode: 500, error: "auth_boundary_not_configured" };
  }

  const header = getAuthorizationHeader(event && event.headers);
  const match = typeof header === "string" && header.match(/^Bearer ([^\s]+)$/i);
  if (!match) {
    return { ok: false, statusCode: 401, error: "unauthorized" };
  }

  let authUser;
  try {
    authUser = await verifyAccessToken(match[1]);
  } catch (_) {
    return { ok: false, statusCode: 401, error: "unauthorized" };
  }

  if (!authUser || typeof authUser.id !== "string" || authUser.id.length === 0) {
    return { ok: false, statusCode: 401, error: "unauthorized" };
  }

  let principal;
  try {
    principal = await resolvePrincipal(authUser.id);
  } catch (_) {
    return { ok: false, statusCode: 403, error: "forbidden" };
  }

  if (!principal ||
      principal.authSubject !== authUser.id ||
      principal.isActive !== true ||
      typeof principal.userId !== "string" ||
      principal.userId.length === 0 ||
      !APPROVED_ROLES.has(principal.role) ||
      !Array.isArray(principal.siteIds) ||
      !principal.siteIds.every((id) => typeof id === "string" && id.length > 0)) {
    return { ok: false, statusCode: 403, error: "forbidden" };
  }

  // Return only the minimum trusted authorization context. Never return the token,
  // email, raw JWT claims, password fields, or arbitrary request-body properties.
  return {
    ok: true,
    actor: {
      authSubject: authUser.id,
      userId: principal.userId,
      role: principal.role,
      siteIds: [...new Set(principal.siteIds)],
    },
  };
}

module.exports = { APPROVED_ROLES, authenticateRequest };
