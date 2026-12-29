#!/usr/bin/env node
"use strict";
// READ-ONLY audit of stock balances. Input: a JSON file {"stockledger":[...],"stockissues":[...],"stockitems":[...]} (e.g. produced locally from a
// decrypted backup). It never connects to anything and never writes to the input. Output: aggregates only (ids and numbers, no names or prices).
//   node tools/audit-negative-balances.cjs data.json
const fs = require("fs");
const stock = require("../netlify/functions/lib/stock-guard");
function audit(d) {
  const ledger = d.stockledger || [], issues = d.stockissues || [], items = d.stockitems || [];
  const bal = stock.balances(ledger, issues), known = new Set(items.map((i) => i.item_id));
  const negativeBalances = [...bal].filter(([, b]) => b < -1e-9).map(([item_id, balance]) => ({ item_id, balance, in_items: known.has(item_id) }));
  const legacyNegativeLedgerLines = ledger.filter((m) => m && typeof m.qty === "number" && m.qty < 0).map((m) => ({ move_id: m.move_id, item_id: m.item_id, type: m.type, qty: m.qty, at: m.at, reversed: ledger.some((x) => x && x.reverses_move_id === m.move_id) }));
  const returnsAboveIssued = issues.flatMap((i) => (i.lines || []).filter((l) => (Number(l.returned_qty) || 0) > (Number(l.issued_qty) || 0) + 1e-9).map((l) => ({ issue_id: i.issue_id, item_id: l.item_id, issued_qty: l.issued_qty, returned_qty: l.returned_qty })));
  const orphanItems = [...new Set([...ledger.map((m) => m && m.item_id), ...issues.flatMap((i) => (i.lines || []).map((l) => l.item_id))].filter((id) => id && !known.has(id)))];
  const issuedAboveLine = issues.flatMap((i) => (i.lines || []).filter((l) => (Number(l.issued_qty) || 0) > (Number(l.qty) || 0) + 1e-9).map((l) => ({ issue_id: i.issue_id, item_id: l.item_id, qty: l.qty, issued_qty: l.issued_qty })));
  return { counts: { items: items.length, ledgerLines: ledger.length, issues: issues.length }, negativeBalances, legacyNegativeLedgerLines, returnsAboveIssued, issuedAboveLine, orphanItems };
}
module.exports = { audit };
if (require.main === module) {
  const f = process.argv[2]; if (!f) { console.error("usage: audit-negative-balances.cjs data.json"); process.exit(2); }
  const out = audit(JSON.parse(fs.readFileSync(f, "utf8")));
  console.log(JSON.stringify(out, null, 2)); process.exit(0);
}
