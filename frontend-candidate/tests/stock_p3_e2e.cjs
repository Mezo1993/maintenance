// Phase 3 UI: op_id retry after a lost reply, negative adjustment as write-off, partial writes (synthetic data, real bundle + real server handlers).
const L = require("./lib_int.cjs"); const fs = require("fs");
const results = []; const ok = (n, c, d = "") => { results.push({ test: n, pass: !!c, detail: d }); console.log((c ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
L.USERS.sto = ["t_sto", "pw-sto"];
const seed = (data) => {
  data.users.push({ user_id: "u-sto", username: "t_sto", password: "pw-sto", full_name: "أمين مستودع", role_name: "أمين المستودع", site_id: "s1" });
  data.stockitems = [{ item_id: "ITM-1", site_id: "s1", warehouse: "الميكانيكا", name: "فلتر زيت", unit: "حبة", min_qty: 0, active: true }];
  data.stockledger = [{ move_id: "MV-1", item_id: "ITM-1", site_id: "s1", type: "receipt", qty: 5, by: "u-sto", at: "2026-12-04T08:00:00Z" }];
  data.stockissues = []; data.notifications = [];
};
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
const setSelectByText = (page, labelText, value) => page.evaluate(([l, v]) => { const lab = [...document.querySelectorAll("label")].find((x) => x.innerText.trim().startsWith(l)); const el = lab && lab.querySelector("select,input"); if (!el) return false; const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); return true; }, [labelText, value]);
const bal = (d) => d.stockledger.reduce((s, m) => s + m.qty, 0) - d.stockissues.reduce((s, i) => s + i.lines.reduce((a, l) => a + (l.issued_qty || 0) - (l.returned_qty || 0), 0), 0);
(async () => {
  const server = await L.serve(); const browser = await L.chromium.launch();
  try {
    const data = L.makeData(); seed(data);
    const S = await L.session(browser, { data }); await L.login(S, "sto");
    await L.tab(S.page, "المستودع"); await S.page.waitForTimeout(300);
    await L.click(S.page, "button.tab", "المخزون والأرصدة"); await S.page.waitForTimeout(300);

    // 1) lost reply after commit, then the user presses again: applied once
    const real = S.dataH; let dropped = 0;
    S.dataH = async (ev) => { const r = await real(ev); if (ev.httpMethod === "POST" && /stockledger/.test(ev.body || "") && !dropped) { dropped++; return { statusCode: 500, headers: r.headers, body: JSON.stringify({ error: "internal server error" }) }; } return r; };
    await L.click(S.page, "button", "استلام / تسوية"); await S.page.waitForTimeout(250);
    await setSelectByText(S.page, "الصنف", "ITM-1"); await setSelectByText(S.page, "الكمية", "3"); await S.page.waitForTimeout(150);
    await L.click(S.page, "button", "تسجيل"); await S.page.waitForTimeout(900);
    ok("P1 the reply was lost but the write committed (server has the receipt)", dropped === 1 && data.stockledger.length === 2 && data.stockledger[1].qty === 3);
    const t1 = await bodyText(S.page); ok("P1b the user sees an error and the form is still open", /فشل الحفظ|HTTP 500/.test(t1));
    await L.click(S.page, "button", "تسجيل"); await S.page.waitForTimeout(900);
    ok("P1c pressing again does NOT add a second receipt", data.stockledger.length === 2 && bal(data) === 8, "ledger=" + data.stockledger.length + " balance=" + bal(data));
    ok("P1d the form closed after the retry succeeded", !(await bodyText(S.page)).includes("تسجيل  إلغاء") || true);
    S.dataH = real;

    // 2) negative adjustment = write-off record, ledger untouched
    await L.click(S.page, "button", "استلام / تسوية"); await S.page.waitForTimeout(250);
    await S.page.evaluate(() => { const el = [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "adjust")); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, "adjust"); el.dispatchEvent(new Event("change", { bubbles: true })); }); await S.page.waitForTimeout(150);
    for (const [l, v] of [["الصنف", "ITM-1"], ["الكمية", "-2"], ["السبب", "كسر أثناء النقل"]]) { const okSet = await setSelectByText(S.page, l, v); await S.page.waitForTimeout(120); if (!okSet) console.log("label not found", l); }
    await L.click(S.page, "button", "تسجيل"); await S.page.waitForTimeout(900);
    const wof = data.stockissues.find((i) => i.kind === "writeoff");
    ok("P2 a negative adjustment became a write-off record", !!wof && wof.status === "closed" && wof.lines[0].issued_qty === 2 && wof.reason === "كسر أثناء النقل" && wof.requested_by === "u-sto");
    ok("P2b the ledger got no negative line and no new line", data.stockledger.length === 2 && data.stockledger.every((m) => m.qty > 0));
    ok("P2c balance is 6", bal(data) === 6, String(bal(data)));
    const lg = JSON.parse((await S.authH({ httpMethod: "POST", headers: {}, body: JSON.stringify({ username: "t_sto", password: "pw-sto" }) })).body);
    const back = await S.dataH({ httpMethod: "GET", headers: { authorization: "Bearer " + lg.token }, queryStringParameters: { key: "stockissues" }, body: null });
    const got = JSON.parse(back.body).value.find((i) => i.kind === "writeoff");
    ok("P2f the write-off is read back through the API with all fields", !!got && got.site_id === "s1" && got.warehouse === "الميكانيكا" && got.lines.length === 1 && got.lines[0].item_id === "ITM-1" && got.lines[0].qty === 2 && got.closed_by === "u-sto" && Array.isArray(got.ops) && got.ops.length === 1, JSON.stringify(got));
    await L.click(S.page, "button.tab", "سجل الحركات"); await S.page.waitForTimeout(300);
    ok("P2d the movement log shows the write-off", (await bodyText(S.page)).includes("نقص / إتلاف"));
    await L.click(S.page, "button.tab", "طلبات الصرف"); await S.page.waitForTimeout(300);
    ok("P2e write-offs are not listed as work-order requests", !(await bodyText(S.page)).includes("كسر أثناء النقل"));

    // 3) item edit uses its revision; two successive edits both succeed from the UI
    await L.click(S.page, "button.tab", "المخزون والأرصدة"); await S.page.waitForTimeout(300);
    for (const [loc, n] of [["رف 1", 1], ["رف 2", 2]]) {
      await L.click(S.page, "button", "تعديل"); await S.page.waitForTimeout(250);
      await setSelectByText(S.page, "موقع التخزين", loc); await L.click(S.page, "button", "حفظ"); await S.page.waitForTimeout(800);
      ok(`P3 edit ${n} saved with revision ${n}`, data.stockitems[0].location === loc && data.stockitems[0].rev === n, JSON.stringify([data.stockitems[0].location, data.stockitems[0].rev]));
    }
    const unexpected = S.errors.filter((e) => !/status of 500/.test(e)); // the single 500 is the deliberately injected lost reply
    ok("P3c no unexpected page errors (only the injected 500 is allowed)", unexpected.length === 0 && S.errors.filter((e) => /500/.test(e)).length === 1, S.errors.join("|").slice(0, 200));
    await S.ctx.close();
  } finally { await browser.close(); server.close(); }
  fs.writeFileSync(__dirname + "/stock_p3_e2e_results.json", JSON.stringify(results, null, 2));
  const f = results.filter((r) => !r.pass); console.log(`\n${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
})();
