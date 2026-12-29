// Phase 2 UI: financial visibility per role, through the real bundle + real server handlers (synthetic marked values only).
const L = require("./lib_int.cjs"); const fs = require("fs");
const results = []; const ok = (n, c, d = "") => { results.push({ test: n, pass: !!c, detail: d }); console.log((c ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
L.USERS.sto = ["t_sto", "pw-sto"];
const fmt = (s) => { const n = Number(s); return [String(s), n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), n.toLocaleString("en-US")]; };
const M = { eqv: 7771.11, wo: 7772.22, sub: 7774.44, ivat: 7775.55, itot: 7776.66, price: 7777.77 };
const seed = () => {
  const d = L.makeData();
  d.users.push({ user_id: "u-sto", username: "t_sto", password: "pw-sto", full_name: "أمين مستودع", role_name: "أمين المستودع", site_id: "s1" });
  d.equipment[0].purchaseValue = M.eqv; d.equipment[0].purchaseYear = "2020";
  d.workorders[0].cost = M.wo;
  d.invoices[0].subtotal = M.sub; d.invoices[0].vat = M.ivat; d.invoices[0].total = M.itot; d.invoices[0].site_id = "s1";
  d.spareparts[0].price = M.price; d.spareparts[0].site_id = "s1"; d.spareparts[0].invoice_id = "INV-T000001";
  d.stockitems = []; d.stockledger = []; d.stockissues = []; d.notifications = [];
  return d;
};
const MARKS = Object.values(M).flatMap(fmt);
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
const tabNames = (page) => page.evaluate(() => [...document.querySelectorAll("button.tab")].map((b) => b.innerText.replace(/\s+/g, " ").trim()));
// walks every tab, opens catalog pages, runs the full export; returns all visible text + clipboard
async function harvest(S) {
  let all = ""; const names = await tabNames(S.page);
  for (const t of names) {
    await L.tab(S.page, t); await S.page.waitForTimeout(350); all += " " + (await bodyText(S.page));
    if (t.includes("كتالوج")) { if (await L.click(S.page, "button", "عرض الصفحة")) { await S.page.waitForTimeout(300); all += " " + (await bodyText(S.page)); await L.click(S.page, "button.icon-btn", ""); } }
    if (t.includes("التقارير")) { await L.click(S.page, "button", "تصدير نسخة كاملة"); await S.page.waitForTimeout(700); all += " " + (await S.page.evaluate(() => (window.__clip || []).join(" "))); }
  }
  return { all, names };
}
const found = (text) => MARKS.filter((m) => text.includes(m));
(async () => {
  const server = await L.serve(); const browser = await L.chromium.launch();
  try {
    for (const who of ["tec", "sup"]) {
      const S = await L.session(browser, { data: seed() }); await L.login(S, who);
      const { all, names } = await harvest(S);
      ok(`F1 ${who}: no money value in any tab, catalog page or full export`, found(all).length === 0, found(all).join(","));
      ok(`F1b ${who}: non-financial data still shown`, all.includes("فلتر اختبار") && all.includes("خلاطة اختبار 1"), names.join("|"));
      const lab = all.match(/سعر الوحدة|الإجمالي شامل|قيمة الشراء|آخر سعر|قبل الضريبة|الضريبة/g);
      ok(`F1c ${who}: no price/vat/total column labels or purchase value label`, !lab, lab ? [...new Set(lab)].join(",") + " …" + all.slice(Math.max(0, all.search(/سعر الوحدة|الإجمالي شامل|قيمة الشراء|آخر سعر|قبل الضريبة|الضريبة/) - 60), all.search(/سعر الوحدة|الإجمالي شامل|قيمة الشراء|آخر سعر|قبل الضريبة|الضريبة/) + 60) : "");
      ok(`F1d ${who}: no page errors`, S.errors.length === 0, S.errors.join("|").slice(0, 160));
      await S.ctx.close();
    }
    {
      const S = await L.session(browser, { data: seed() }); await L.login(S, "sto");
      const { all, names } = await harvest(S);
      const sawReceipt = all.includes("7777.77") || all.includes("7,777.77");
      ok("F2 storekeeper sees receipt price / invoice totals when the tab is available", names.includes("قطع الغيار") ? sawReceipt && (all.includes("7,776.66") || all.includes("7776.66")) : true, names.join("|"));
      ok("F2b storekeeper never sees work-order cost", !all.includes("7772.22") && !all.includes("7,772.22"));
      await S.ctx.close();
    }
    for (const who of ["off", "eng", "mgr"]) {
      const S = await L.session(browser, { data: seed() }); await L.login(S, who);
      let { all } = await harvest(S);
      await L.tab(S.page, "المعدات"); await S.page.waitForTimeout(300);
      if (await L.click(S.page, "button", "تعديل")) { await S.page.waitForTimeout(400); all += " " + (await S.page.evaluate(() => [...document.querySelectorAll("input")].map((i) => i.value).join(" "))); }
      ok(`F3 ${who}: sees purchase value, receipt price and invoice totals as before`, fmt(M.eqv).some((m) => all.includes(m)) && all.includes("7777.77") && all.includes("17,888.87"), "purchaseValue=" + fmt(M.eqv).some((m) => all.includes(m)) + " price=" + all.includes("7777.77") + " invoiceTotal=" + all.includes("17,888.87"));
      await S.ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  fs.writeFileSync(__dirname + "/fin_e2e_results.json", JSON.stringify(results, null, 2));
  const f = results.filter((r) => !r.pass); console.log(`\n${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
})();
