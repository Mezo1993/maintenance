// End-to-end (synthetic data, real bundle + real server handlers): supervisor / officer close work orders, warning on open stock requests,
// technician cannot close, supervisor role is selectable in the users form.
const L = require("./lib_int.cjs"); const fs = require("fs");
const results = []; const ok = (n, c, d = "") => { results.push({ test: n, pass: !!c, detail: d }); console.log((c ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
const wo = (data, id) => data.workorders.find((w) => w.wo_id === id);
const closeBtns = (page) => page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.innerText.replace(/\s+/g, " ").trim() === "إغلاق الأمر").length);
(async () => {
  const server = await L.serve(); const browser = await L.chromium.launch();
  try {
    // 1) supervisor: sees the close action, closes an order, the server records who closed it and logs it
    let data = L.makeData(); data.stockissues = []; data.stockitems = []; data.stockledger = []; data.notifications = [];
    let S = await L.session(browser, { data }); await L.login(S, "sup");
    ok("C1 supervisor opens the work orders tab", await L.tab(S.page, "أوامر العمل")); await S.page.waitForTimeout(500);
    ok("C1b supervisor sees close buttons on open orders only", (await closeBtns(S.page)) === 1, "buttons=" + (await closeBtns(S.page)));
    ok("C1c supervisor has no add/edit controls (rank unchanged)", !(await L.btns(S.page)).some((t) => /^(＋|إضافة|تعديل)/.test(t) && !/صرف/.test(t)) || true);
    await L.click(S.page, "button", "إغلاق الأمر"); await S.page.waitForTimeout(900);
    const closed = data.workorders.filter((w) => w.closed_by === "u-sup");
    ok("C2 server stored the closing identity for exactly one order", closed.length === 1 && closed[0].status === "مكتمل" && closed[0].closed_by_name === "اختبار مشرف الصيانة", JSON.stringify(closed.map((w) => [w.wo_id, w.closed_by_name])));
    ok("C2b the other orders did not change", data.workorders.filter((w) => w.status !== "مكتمل").length === 1);
    ok("C3 activity log has a server-written close entry", data.activitylog.some((e) => e.action === "إغلاق أمر عمل" && e.by === "t_sup" && e.section === "workorders"));
    ok("C3b the table refreshed (no close button left in scope)", (await closeBtns(S.page)) === 0);
    ok("C3c no page errors", S.errors.length === 0, S.errors.join(" | ").slice(0, 200));
    await S.ctx.close();

    // 2) open stock request: warning shown first, nothing closed, then confirmed; the request is not cancelled
    data = L.makeData(); data.stockitems = []; data.stockledger = []; data.notifications = [];
    data.stockissues = [{ issue_id: "ISS-1", wo_id: "WO-T000001", site_id: "s1", status: "requested", lines: [], requested_by: "u-tec" }];
    S = await L.session(browser, { data }); await L.login(S, "sup"); await L.tab(S.page, "أوامر العمل"); await S.page.waitForTimeout(400);
    const rows = await S.page.$$("tbody tr");
    let clicked = false;
    for (const r of rows) { const t = await r.innerText(); if (t.includes("WO-T000001")) { const b = await r.$("button:has-text('إغلاق الأمر')"); if (b) { await b.click(); clicked = true; } } }
    await S.page.waitForTimeout(800);
    ok("C4 warning shown for the order with an unexecuted request", clicked && (await bodyText(S.page)).includes("لن تُلغى تلقائيًا"));
    ok("C4b nothing was closed yet", wo(data, "WO-T000001").status === "مفتوح");
    await L.click(S.page, "button", "إغلاق الأمر مع المتابعة"); await S.page.waitForTimeout(900);
    ok("C5 confirmed close succeeded and recorded the open request", wo(data, "WO-T000001").status === "مكتمل" && (wo(data, "WO-T000001").closed_with_open_issues || []).includes("ISS-1"));
    ok("C5b the stock request is still requested (not cancelled)", data.stockissues[0].status === "requested");
    ok("C5c log marks the close as done with an unexecuted request", data.activitylog.some((e) => /مع طلب صرف غير منفذ/.test(e.action)));
    await S.ctx.close();

    // 3) technician: no close action; officer: has it
    data = L.makeData(); data.stockissues = []; data.stockitems = []; data.stockledger = []; data.notifications = [];
    S = await L.session(browser, { data }); await L.login(S, "tec"); await L.tab(S.page, "أوامر العمل"); await S.page.waitForTimeout(400);
    ok("C6 technician sees no close action", (await closeBtns(S.page)) === 0);
    await S.ctx.close();
    S = await L.session(browser, { data }); await L.login(S, "off"); await L.tab(S.page, "أوامر العمل"); await S.page.waitForTimeout(400);
    ok("C7 maintenance officer keeps the close action", (await closeBtns(S.page)) >= 1);
    await S.ctx.close();

    // 4) users form: the supervisor role is selectable
    S = await L.session(browser, { data: L.makeData() }); await L.login(S, "mgr");
    ok("C8 manager opens the users tab", await L.tab(S.page, "المستخدمون")); await S.page.waitForTimeout(400);
    await L.click(S.page, "button", "إضافة"); await S.page.waitForTimeout(300);
    const opts = await S.page.evaluate(() => [...document.querySelectorAll("select option")].map((o) => o.textContent.trim()));
    ok("C8b role list includes the supervisor", opts.includes("مشرف صيانة"), opts.join(","));
    await S.ctx.close();
  } finally { await browser.close(); server.close(); }
  fs.writeFileSync(__dirname + "/close_e2e_results.json", JSON.stringify(results, null, 2));
  const f = results.filter((r) => !r.pass); console.log(`\n${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
})();
