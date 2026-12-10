// End-to-end: engines/gearboxes lifecycle through the real UI + real server handlers (synthetic data only).
const L = require("./lib_int.cjs"); const fs = require("fs");
const results = []; const ok = (n, c, d = "") => { results.push({ test: n, pass: !!c, detail: d }); console.log((c ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
L.USERS.ovh = ["t_ovh", "pw-ovh"]; L.USERS.sto = ["t_sto", "pw-sto"];
const text = (p) => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
const has = (p, t) => p.evaluate((t) => [...document.querySelectorAll("button")].some((b) => b.innerText.replace(/\s+/g, " ").includes(t)), t);
(async () => {
  const server = await L.serve(); const browser = await L.chromium.launch();
  try {
    const data = L.makeData();
    data.users.push({ user_id: "u-ovh", username: "t_ovh", password: "pw-ovh", full_name: "مهندس العمرات", role_name: "مهندس صيانة", site_id: "s1", workshop: "العمرات" });
    data.users.push({ user_id: "u-sto", username: "t_sto", password: "pw-sto", full_name: "أمين العمرات", role_name: "أمين المستودع", site_id: "s1", workshop: "العمرات" });
    data.components = []; data.stockitems = []; data.stockledger = []; data.stockissues = []; data.notifications = [];
    const S = await L.session(browser, { data }); await L.login(S, "ovh"); const p = S.page;
    ok("C1 overhaul engineer sees the tab", await L.tab(p, "المحركات والجيربوكسات")); await p.waitForTimeout(300);
    const reg = async (kind, serial, status) => {
      await L.click(p, "button", "تسجيل محرك"); await p.waitForTimeout(150);
      const selects = await p.$$("label:has-text('النوع') select"); await selects[0].selectOption(kind);
      await p.fill("label:has-text('الرقم التسلسلي') input", serial);
      const st = await p.$$("label:has-text('الحالة الحالية') select"); await st[0].selectOption(status);
      await L.click(p, "button", "حفظ", false); await p.waitForTimeout(700);
    };
    await reg("محرك", "ENG-5001", "في الورشة"); await reg("محرك", "ENG-5002", "في الورشة");
    ok("C2 two engines registered", data.components.length === 2, data.components.map((c) => c.serial).join(","));
    await reg("محرك", "eng-5001", "في الورشة");
    ok("C3 duplicate serial refused by the server (409), nothing added", data.components.length === 2 && S.log.some((l) => l.key === "components" && l.m === "POST" && l.status === 409));
    // overhaul work order for the first engine
    await L.click(p, "button", "فتح أمر عمرة"); await p.waitForTimeout(900);
    const wo = data.workorders.find((w) => w.component_id);
    ok("C4 separate overhaul work order created and linked", !!wo && wo.type === "عمرة" && wo.workshop === "العمرات" && /ENG-500/.test(wo.description), wo && wo.description);
    ok("C4b history notes the work order", data.components.some((c) => c.history.some((h) => wo && h.wo_id === wo.wo_id)));
    // ready, then install on a machine
    await L.click(p, "button", "جاهز للتركيب"); await p.waitForTimeout(700);
    ok("C5 engine marked ready", data.components.some((c) => c.status === "جاهز"));
    await L.click(p, "button.btn", "تركيب على معدة"); await p.waitForTimeout(200);
    const sel = await p.$$("td select"); await sel[0].selectOption({ index: 1 });
    await L.click(p, "button.btn", "تأكيد التركيب"); await p.waitForTimeout(800);
    const inst = data.components.find((c) => c.status === "مركّب");
    ok("C6 installed on a machine", !!inst && !!inst.equipment_id && inst.history.at(-1).type === "installed", inst && inst.equipment_id);
    // receive it back (removed from the machine) -> workshop
    await L.click(p, "button", "استلام في الورشة"); await p.waitForTimeout(200);
    await p.fill("input[placeholder='سبب الفك / العطل']", "ضعف ضغط الزيت");
    await L.click(p, "button.btn", "تأكيد الاستلام"); await p.waitForTimeout(800);
    const back = data.components.find((c) => c.serial === inst.serial);
    ok("C7 received back; last equipment remembered", back.status === "في الورشة" && back.last_equipment_id === inst.equipment_id && back.equipment_id === "");
    // part swap between the two engines
    await L.click(p, "button", "تبديل قطعة"); await p.waitForTimeout(200);
    const tos = await p.$$("td select"); await tos[0].selectOption({ index: 1 });
    await p.fill("input[placeholder='اسم القطعة']", "رأس سلندر");
    await L.click(p, "button.btn", "تسجيل التبديل"); await p.waitForTimeout(900);
    ok("C8 part swap recorded on both engines", data.components.every((c) => c.history.some((h) => h.type === "part_swap" && h.detail.part === "رأس سلندر")));
    ok("C9 history is visible in the UI", (await L.click(p, "button", "السجل")) && (await p.waitForTimeout(200), /تبديل قطعة/.test(await text(p))));
    const unexpected = S.errors.filter((e) => !/status of 409/.test(e));
    ok("C10 no unexpected page errors (the one 409 is the refused duplicate)", unexpected.length === 0, unexpected.join(" | ").slice(0, 200));
    await S.ctx.close();
    // storekeeper bound to العمرات: only that warehouse in the form
    const S2 = await L.session(browser, { data }); await L.login(S2, "sto"); const q = S2.page;
    await L.tab(q, "المستودع"); await q.waitForTimeout(300);
    await L.click(q, "button", "المخزون والأرصدة"); await q.waitForTimeout(200);
    await L.click(q, "button", "صنف جديد"); await q.waitForTimeout(150);
    await q.fill("label:has-text('اسم الصنف') input", "جوان رأس");
    ok("C11 storekeeper's warehouse preselected to his workshop", (await q.$eval("label:has-text('المستودع') select", (s) => s.value)) === "العمرات");
    await L.click(q, "button", "حفظ", false); await q.waitForTimeout(700);
    ok("C12 item saved in the overhaul warehouse", data.stockitems.length === 1 && data.stockitems[0].warehouse === "العمرات");
    await S2.ctx.close();
  } finally { await browser.close(); server.close(); }
  fs.writeFileSync(__dirname + "/components_e2e_results.json", JSON.stringify(results, null, 2));
  const f = results.filter((r) => !r.pass); console.log(`\n${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
})();
