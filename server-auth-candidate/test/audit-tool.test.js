"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const lab = require("./lab/lab-lib");
const { audit } = require("../tools/audit-negative-balances.cjs");

test("audit tool finds a negative balance, legacy negative lines, orphans and bad returns on synthetic data, and does not modify its input", () => {
  const d = lab.seedMulti();
  d.stockledger.push({ move_id: "MV-NEG2", item_id: "I1", site_id: "s1", type: "adjust", qty: -9, note: "x", at: "2026-12-05T00:00:00.000Z" }); // drives I1 below zero
  d.stockledger.push({ move_id: "MV-ORPH", item_id: "GHOST", site_id: "s1", type: "receipt", qty: 1, note: "", at: "2026-12-05T00:00:00.000Z" });
  d.stockissues.find((i) => i.issue_id === "IS5").lines[0].returned_qty = 5;
  const f = path.join(os.tmpdir(), "audit-" + process.pid + ".json"); fs.writeFileSync(f, JSON.stringify(d)); const before = fs.readFileSync(f, "utf8");
  const out = JSON.parse(cp.execFileSync("node", [path.resolve(__dirname, "../tools/audit-negative-balances.cjs"), f], { encoding: "utf8" }));
  assert.ok(out.negativeBalances.some((x) => x.item_id === "I1" && x.balance < 0));
  assert.deepEqual(out.legacyNegativeLedgerLines.map((x) => x.move_id).sort(), ["MV-LEG", "MV-NEG2"]);
  assert.deepEqual(out.orphanItems, ["GHOST"]);
  assert.equal(out.returnsAboveIssued.length, 1);
  assert.equal(fs.readFileSync(f, "utf8"), before); fs.unlinkSync(f);
  assert.deepEqual(audit(lab.seedMulti()).negativeBalances, [], "clean seed has no negative balance");
});
