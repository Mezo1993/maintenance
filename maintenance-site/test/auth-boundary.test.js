"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { authenticateRequest } = require("../netlify/functions/lib/auth-boundary");

const principal = (overrides = {}) => ({
  authSubject: "AUTH-1",
  userId: "LEGACY-7",
  role: "الفني",
  siteIds: ["SITE-A"],
  isActive: true,
  ...overrides,
});
const deps = (overrides = {}) => ({
  verifyAccessToken: async (token) => token === "valid" ? { id: "AUTH-1", email: "ignored@example.test" } : null,
  resolvePrincipal: async () => principal(),
  ...overrides,
});

test("missing bearer token is rejected without calling identity resolvers", async () => {
  let called = false;
  const result = await authenticateRequest({ headers: {} }, deps({
    verifyAccessToken: async () => { called = true; return { id: "AUTH-1" }; },
  }));
  assert.deepEqual(result, { ok: false, statusCode: 401, error: "unauthorized" });
  assert.equal(called, false);
});

test("malformed authorization headers are rejected", async () => {
  for (const authorization of ["Basic abc", "Bearer ", "Bearer one two", "abc"]) {
    const result = await authenticateRequest({ headers: { authorization } }, deps());
    assert.equal(result.statusCode, 401);
  }
});

test("capitalized Authorization header is supported", async () => {
  const result = await authenticateRequest({ headers: { Authorization: "Bearer valid" } }, deps());
  assert.equal(result.ok, true);
});

test("expired or invalid token verifier result is rejected", async () => {
  const result = await authenticateRequest(
    { headers: { authorization: "Bearer expired" } },
    deps({ verifyAccessToken: async () => null }),
  );
  assert.deepEqual(result, { ok: false, statusCode: 401, error: "unauthorized" });
});

test("token verification exceptions fail closed", async () => {
  const result = await authenticateRequest(
    { headers: { authorization: "Bearer valid" } },
    deps({ verifyAccessToken: async () => { throw new Error("provider unavailable"); } }),
  );
  assert.equal(result.statusCode, 401);
});

test("unmapped Auth subject is forbidden", async () => {
  const result = await authenticateRequest(
    { headers: { authorization: "Bearer valid" } },
    deps({ resolvePrincipal: async () => null }),
  );
  assert.equal(result.statusCode, 403);
});

test("Auth subject must exactly match trusted principal mapping", async () => {
  const result = await authenticateRequest(
    { headers: { authorization: "Bearer valid" } },
    deps({ resolvePrincipal: async () => principal({ authSubject: "AUTH-OTHER" }) }),
  );
  assert.equal(result.statusCode, 403);
});

test("disabled account is forbidden", async () => {
  const result = await authenticateRequest(
    { headers: { authorization: "Bearer valid" } },
    deps({ resolvePrincipal: async () => principal({ isActive: false }) }),
  );
  assert.equal(result.statusCode, 403);
});

test("unknown role or malformed site membership is forbidden", async () => {
  for (const overrides of [
    { role: "unknown" },
    { siteIds: "SITE-A" },
    { siteIds: ["SITE-A", null] },
  ]) {
    const result = await authenticateRequest(
      { headers: { authorization: "Bearer valid" } },
      deps({ resolvePrincipal: async () => principal(overrides) }),
    );
    assert.equal(result.statusCode, 403);
  }
});

test("principal resolver failures fail closed", async () => {
  const result = await authenticateRequest(
    { headers: { authorization: "Bearer valid" } },
    deps({ resolvePrincipal: async () => { throw new Error("lookup failed"); } }),
  );
  assert.equal(result.statusCode, 403);
});

test("success returns only verified identity and trusted role/site scope", async () => {
  let verifiedToken;
  let resolvedSubject;
  const result = await authenticateRequest(
    { headers: { authorization: "Bearer valid" }, body: JSON.stringify({
      userId: "FORGED", role: "مدير النظام", siteIds: ["SITE-SECRET"],
    }) },
    deps({
      verifyAccessToken: async (token) => {
        verifiedToken = token;
        return { id: "AUTH-1", email: "private@example.test", app_metadata: { role: "مدير النظام" } };
      },
      resolvePrincipal: async (subject) => {
        resolvedSubject = subject;
        return principal({ siteIds: ["SITE-A", "SITE-A", "SITE-B"] });
      },
    }),
  );
  assert.equal(verifiedToken, "valid");
  assert.equal(resolvedSubject, "AUTH-1");
  assert.deepEqual(result, {
    ok: true,
    actor: {
      authSubject: "AUTH-1",
      userId: "LEGACY-7",
      role: "الفني",
      siteIds: ["SITE-A", "SITE-B"],
    },
  });
});

test("missing verifier configuration fails closed", async () => {
  const result = await authenticateRequest({ headers: { authorization: "Bearer valid" } }, {});
  assert.deepEqual(result, { ok: false, statusCode: 500, error: "auth_boundary_not_configured" });
});


test("two accounts used by one operator remain separate Auth subjects and application principals", async () => {
  const mappings = new Map([
    ["AUTH-SYSTEM-ADMIN", principal({
      authSubject: "AUTH-SYSTEM-ADMIN",
      userId: "EXISTING-ADMIN-USER",
      role: "مدير النظام",
      siteIds: [],
    })],
    ["AUTH-MAINTENANCE-ENGINEER", principal({
      authSubject: "AUTH-MAINTENANCE-ENGINEER",
      userId: "EXISTING-ENGINEER-USER",
      role: "مهندس الصيانة",
      siteIds: ["SITE-ENGINEERING"],
    })],
  ]);

  const authenticate = async (subject, forgedBody) => authenticateRequest({
    headers: { authorization: `Bearer ${subject}` },
    body: JSON.stringify(forgedBody),
  }, {
    verifyAccessToken: async (token) => ({ id: token }),
    resolvePrincipal: async (authSubject) => mappings.get(authSubject) || null,
  });

  const admin = await authenticate("AUTH-SYSTEM-ADMIN", {
    userId: "EXISTING-ENGINEER-USER",
    role: "مهندس الصيانة",
    siteIds: ["SITE-ENGINEERING"],
  });
  const engineer = await authenticate("AUTH-MAINTENANCE-ENGINEER", {
    userId: "EXISTING-ADMIN-USER",
    role: "مدير النظام",
    siteIds: [],
  });

  assert.equal(admin.ok, true);
  assert.equal(engineer.ok, true);
  assert.deepEqual(admin.actor, {
    authSubject: "AUTH-SYSTEM-ADMIN",
    userId: "EXISTING-ADMIN-USER",
    role: "مدير النظام",
    siteIds: [],
  });
  assert.deepEqual(engineer.actor, {
    authSubject: "AUTH-MAINTENANCE-ENGINEER",
    userId: "EXISTING-ENGINEER-USER",
    role: "مهندس الصيانة",
    siteIds: ["SITE-ENGINEERING"],
  });
  assert.notEqual(admin.actor.authSubject, engineer.actor.authSubject);
  assert.notEqual(admin.actor.userId, engineer.actor.userId);
});

test("one account cannot use the other account's Auth subject to inherit its principal", async () => {
  const result = await authenticateRequest({
    headers: { authorization: "Bearer AUTH-MAINTENANCE-ENGINEER" },
    body: JSON.stringify({
      userId: "EXISTING-ADMIN-USER",
      role: "مدير النظام",
      siteIds: [],
    }),
  }, {
    verifyAccessToken: async () => ({ id: "AUTH-MAINTENANCE-ENGINEER" }),
    resolvePrincipal: async (authSubject) => principal({
      authSubject: "AUTH-SYSTEM-ADMIN",
      userId: "EXISTING-ADMIN-USER",
      role: "مدير النظام",
      siteIds: [],
    }),
  });

  assert.deepEqual(result, { ok: false, statusCode: 403, error: "forbidden" });
});
