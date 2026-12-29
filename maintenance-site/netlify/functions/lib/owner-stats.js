"use strict";
// Read-only operational statistics for the system owner (مدير النظام). Never returns record contents or credentials.
const CORE = ["users", "equipment", "workorders", "pmplans", "purchaserequests", "transfers", "sites", "spareparts", "activitylog", "invoices", "accessories", "readings",
  "stockitems", "stockledger", "stockissues", "stockmeta", "notifications", "components", "pushsubs"];
const stock = require("./stock-guard");
const MAX_BYTES = 5400000; // per-collection ceiling enforced by the data function

async function ownerStats(storage, now = Date.now()) {
  const collections = [];
  let users = [], activity = [], ledger = [], issues = [];
  for (const key of CORE) {
    const { list, updatedAt } = await storage.get(key);
    if (key === "users") users = list;
    if (key === "activitylog") activity = list;
    if (key === "stockledger") ledger = list;
    if (key === "stockissues") issues = list;
    const bytes = JSON.stringify(list).length;
    collections.push({ key, count: list.length, bytes, percent: Math.round((bytes / MAX_BYTES) * 1000) / 10, updated_at: updatedAt });
  }
  let allKeys = [];
  try { allKeys = await storage.listKeys(); } catch (_) { /* optional */ }
  const roles = {};
  for (const u of users) { const r = (u && u.role_name) || "؟"; roles[r] = roles[r] || { total: 0, disabled: 0 }; roles[r].total++; if (u.active === false || u.disabled === true || u.is_active === false) roles[r].disabled++; }
  const since = (ms) => activity.filter((e) => e && Date.parse(e.at) > now - ms).length;
  const warnings = [];
  for (const c of collections) {
    if (c.percent >= 85) warnings.push({ level: "high", text: `القسم ${c.key} وصل ${c.percent}% من الحد الأقصى — يلزم تخفيفه أو الانتقال لجداول منظمة قريبًا` });
    else if (c.percent >= 60) warnings.push({ level: "medium", text: `القسم ${c.key} وصل ${c.percent}% من الحد الأقصى` });
  }
  // stock integrity (counts only): a negative ledger line can only come from a writer that bypasses the current server (old version / direct write)
  const negLines = ledger.filter((m) => m && typeof m.qty === "number" && m.qty < 0 && !ledger.some((x) => x && x.reverses_move_id === m.move_id)).length;
  let negBalances = 0; for (const [, b] of stock.balances(ledger, issues)) if (b < -1e-9) negBalances++;
  if (negLines || negBalances) warnings.push({ level: "high", text: `سلامة المخزون: ${negLines} حركة سالبة غير معكوسة في السجل و${negBalances} صنف برصيد سالب — راجعها (قد تكون من نسخة قديمة أو كتابة مباشرة)` });
  const plain = users.filter((u) => u && u.password && !u.password_hash).length;
  if (plain) warnings.push({ level: "medium", text: `${plain} حساب ما زال بكلمة مرور قديمة غير مشفّرة — اطلب تغييرها (تُشفَّر عند التغيير)` });
  return {
    generated_at: new Date(now).toISOString(),
    rows_total: allKeys.length || null,
    image_keys: allKeys.filter((k) => /^(invimg|spimg)-/.test(k.key)).length,
    collections: collections.filter((c) => c.key !== "pushsubs" || c.count > 0),
    roles,
    activity: { last_24h: since(24 * 3600e3), last_7d: since(7 * 24 * 3600e3) },
    accounts_with_legacy_password: plain,
    stock_integrity: { negative_ledger_lines: negLines, negative_balances: negBalances },
    warnings,
  };
}
module.exports = { ownerStats, MAX_BYTES };
