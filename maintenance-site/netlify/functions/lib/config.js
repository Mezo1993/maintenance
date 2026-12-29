"use strict";
// Server-only configuration. Same project-target isolation rule as the remediation branch
// (e36810c): the selected environment must match the Supabase project ref, so a test deployment can never
// talk to production and vice versa.
const EXPECTED_PROJECT_REFS = Object.freeze({
  test: "fjmjvehivjcodevqhihe",
  production: "ccypshhswmzsyevprzyt",
});

function resolveConfig(env = process.env) {
  const mode = env.MAINTENANCE_ENV;
  if (mode !== "test" && mode !== "production") return null;
  // SUPABASE_SERVICE_KEY_V2 (when present) wins and must itself be valid: no silent fallback. The OLD server version only reads SUPABASE_SERVICE_KEY,
  // so after that variable is pointed at a revoked key an old/rolled-back function version can no longer write (fail closed).
  const key = env.SUPABASE_SERVICE_KEY_V2 !== undefined && env.SUPABASE_SERVICE_KEY_V2 !== "" ? env.SUPABASE_SERVICE_KEY_V2 : env.SUPABASE_SERVICE_KEY;
  if (typeof key !== "string" || key.length < 20 || /\s/.test(key)) return null;
  const secret = env.SESSION_SECRET;
  if (typeof secret !== "string" || secret.length < 32) return null;
  const origin = env.ALLOWED_ORIGIN;
  if (typeof origin !== "string" || !/^https?:\/\/[^\s/]+$/.test(origin)) return null;
  let parsed;
  try { parsed = new URL(env.SUPABASE_URL); } catch (_) { return null; }
  if (parsed.protocol !== "https:" || parsed.hostname !== `${EXPECTED_PROJECT_REFS[mode]}.supabase.co` ||
      parsed.port !== "" || parsed.username !== "" || parsed.password !== "" ||
      parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") return null;
  return { mode, host: parsed.hostname, serviceKey: key, secret, origin };
}

module.exports = { resolveConfig, EXPECTED_PROJECT_REFS };
