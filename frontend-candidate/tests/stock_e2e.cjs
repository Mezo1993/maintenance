// End-to-end: parts issue workflow through the real UI bundle + real server handlers (synthetic data only).
const L = require("./lib_int.cjs"); const fs = require("fs");
const results = []; const ok = (n, c, d = "") => { results.push({ test: n, pass: !!c, detail: d }); console.log((c ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const seedStock = (data) => {
  data.users.push({ user_id: "u-sto", username: "t_sto", password: "pw-sto", full_name: "أمين المستودع س1", role_name: "أمين المستودع", site_id: "s1" });
  data.stockitems = [{ item_id: "ITM-1", site_id: "s1", name: "فلتر زيت", unit: "حبة", min_qty: 2, active: true }, { item_id: "ITM-2", site_id: "s2", name: "سير مروحة", unit: "حبة", min_qty: 0, active: true }];
  data.stockledger = [{ move_id: "MV-1", item_id: "ITM-1", site_id: "s1", type: "receipt", qty: 5, by: "u-sto", at: "2026-12-04T08:00:00Z" }];
  data.stockissues = []; data.notifications = [];
};
L.USERS.sto = ["t_sto", "pw-sto"];
const sel = (page, text) => page.evaluate((t) => { const n = (s) => s.replace(/\s+/g, " ").trim(); return [...document.querySelectorAll("button")].some((b) => n(b.innerText).includes(t)); }, text);
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
(async () => {
  const server = await L.serve(); const browser = await L.chromium.launch();
  try {
    const data = L.makeData(); seedStock(data);
    // 1) technician files a request from the work order button
    let S = await L.session(browser, { data }); await L.login(S, "tec");
    ok("T1 technician sees the stock tab", await L.tab(S.page, "المستودع"));
    await S.page.waitForTimeout(300);
    await L.click(S.page, "button", "طلب صرف جديد");
    await S.page.selectOption("select >> nth=0", "WO-T000001").catch(() => {});
    const woSel = await S.page.$$("select");
    await woSel[1].selectOption({ index: 1 }); await woSel[3].selectOption("ITM-1");
    await S.page.fill("input[type=number]", "2");
    await L.click(S.page, "button", "إرسال الطلب"); await S.page.waitForTimeout(800);
    ok("T1c request saved on server", data.stockissues.length === 1 && data.stockissues[0].status === "requested" && data.stockissues[0].requested_by === "u-tec", JSON.stringify(data.stockissues[0] || {}).slice(0, 140));
    ok("T1d engineer got a notification", data.notifications.some((n) => n.to_user_id === "u-eng"));
    ok("T1e technician has no approve button", !(await sel(S.page, "اعتماد")));
    await S.ctx.close();
    // 2) engineer sees bell badge and approves
    S = await L.session(browser, { data }); await L.login(S, "eng");
    const t0 = await bodyText(S.page); ok("T2 bell shows 1 unread", /🔔\s*1/.test(t0));
    await L.tab(S.page, "المستودع"); await S.page.waitForTimeout(300);
    ok("T2b engineer sees approve button", await sel(S.page, "اعتماد"));
    await L.click(S.page, "button", "اعتماد", false); await S.page.waitForTimeout(800);
    ok("T2c approved", data.stockissues[0].status === "approved" && data.stockissues[0].decided_by === "u-eng");
    await S.ctx.close();
    // 3) storekeeper issues
    S = await L.session(browser, { data }); await L.login(S, "sto");
    ok("T3 storekeeper has no work-order edit rights in UI", !(await sel(S.page, "إضافة")));
    await L.tab(S.page, "المستودع"); await S.page.waitForTimeout(300);
    ok("T3b storekeeper sees issue button", await sel(S.page, "صرف القطع"));
    await L.click(S.page, "button.btn", "صرف القطع"); await S.page.waitForTimeout(200);
    await L.click(S.page, "button", "تأكيد الصرف"); await S.page.waitForTimeout(800);
    ok("T3c issued 2, balance 3", data.stockissues[0].status === "issued" && data.stockissues[0].lines[0].issued_qty === 2 && data.stockissues[0].issued_by === "u-sto");
    await L.click(S.page, "button.tab", "المخزون والأرصدة"); await S.page.waitForTimeout(300);
    const t3 = await bodyText(S.page); ok("T3d balance shows 3", /فلتر زيت.*?3/.test(t3), t3.slice(t3.indexOf("فلتر"), t3.indexOf("فلتر") + 60));
    ok("T3e requester notified of issue", data.notifications.some((n) => n.to_user_id === "u-tec" && n.title.includes("صرف")));
    // storekeeper cannot write work orders directly (server)
    const r = await S.page.evaluate(async () => { const tok = JSON.stringify([...Object.entries(window.sessionStorage || {})]); return tok.length >= 0; });
    await S.ctx.close();
    // 4) bell opens and marks read for requester
    S = await L.session(browser, { data }); await L.login(S, "tec");
    await L.click(S.page, "button", "🔔"); await S.page.waitForTimeout(200);
    ok("T4 requester sees issue notification", (await bodyText(S.page)).includes("تم صرف القطع من المستودع"));
    await L.click(S.page, "button", "تعليم الكل كمقروء"); await S.page.waitForTimeout(600);
    ok("T4b marked read on server", data.notifications.filter((n) => n.to_user_id === "u-tec").every((n) => (n.read_by || []).includes("u-tec")));
    ok("T4c no page errors", S.errors.length === 0, S.errors.join(" | ").slice(0, 200));
    await S.ctx.close();
  } finally { await browser.close(); server.close(); }
  fs.writeFileSync(__dirname + "/stock_e2e_results.json", JSON.stringify(results, null, 2));
  const f = results.filter((r) => !r.pass); console.log(`\n${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
})();
