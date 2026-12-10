const fs = require("fs"); const L = require("./lib_int.cjs"); const OUT = [];
const rec = (id, name, ok, ev) => { OUT.push({ id, name, result: ok ? "PASS" : "FAIL", evidence: ev }); console.log(`[${ok ? "PASS" : "FAIL"}] ${id} ${name}\n     ${String(typeof ev === "string" ? ev : JSON.stringify(ev)).slice(0, 500)}`); };
const wait = (p, ms = 800) => p.waitForTimeout(ms);
(async () => {
  const srv = await L.serve(); const b = await L.chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-background-networking", "--disable-component-update"] });
  const PNG = "/home/claude/cand_fix/int/synthetic.png";

  // I1: login for every role through the real server, tab counts as before
  const tabs = {};
  for (const who of ["sys", "mgr", "eng", "off", "sup", "tec"]) {
    const S = await L.session(b); await L.login(S, who); await wait(S.page, 1200);
    tabs[who] = (await S.page.$$eval("button.tab", (x) => x.length)); await S.ctx.close();
  }
  rec("I1", "الدخول عبر الخادم لكل الأدوار الستة: عدد التبويبات: 16 للمديرين، 13 للباقين (أُضيف تبويبا المستودع والمحركات)", JSON.stringify(tabs) === JSON.stringify({ sys: 16, mgr: 16, eng: 13, off: 13, sup: 13, tec: 13 }), tabs);

  // I2: wrong password, no token => nothing served; fallback admin gone
  let S = await L.session(b); let p = S.page; await p.goto("http://127.0.0.1:8201/"); await p.waitForSelector("input[type=password]");
  await p.fill("input:not([type=password])", "t_mgr"); await p.fill("input[type=password]", "wrong-password"); await p.press("input[type=password]", "Enter"); await wait(p, 600);
  const msg = await p.$$eval(".error", (x) => x.map((e) => e.innerText).join("|"));
  const raw = await p.evaluate(async () => { const r = await fetch("/.netlify/functions/data?key=users"); return r.status; });
  const rawEq = await p.evaluate(async () => { const r = await fetch("/.netlify/functions/data?key=equipment"); return r.status; });
  const tabsNow = await p.$$eval("button.tab", (x) => x.length);
  rec("I2", "كلمة مرور خاطئة: رسالة، بلا دخول، والطلبات المباشرة بلا رمز ترجع 401", /غير صحيحة/.test(msg) && raw === 401 && rawEq === 401 && tabsNow === 0, { msg, users_no_token: raw, equipment_no_token: rawEq, tabs: tabsNow });
  await p.fill("input:not([type=password])", "admin"); await p.fill("input[type=password]", "admin123"); await p.press("input[type=password]", "Enter"); await wait(p, 600);
  rec("I2b", "الحساب الافتراضي القديم لا يدخل", (await p.$$eval("button.tab", (x) => x.length)) === 0, "tabs=0"); await S.ctx.close();

  // I3: engineer only receives his own site from the server (not just hidden in the UI)
  S = await L.session(b); await L.login(S, "eng"); await wait(S.page, 1200);
  const eqGet = S.log.filter((x) => x.path === "data" && x.m === "GET" && x.key === "equipment").map((x) => x.n);
  const usersGet = S.log.filter((x) => x.key === "users" && x.m === "GET").length;
  const totalEq = S.data.equipment.length; const mineEq = S.data.equipment.filter((e) => e.site_id === "s1").length;
  rec("I3", "المهندس يستلم من الخادم معدات محطته فقط، ولا يطلب قائمة المستخدمين", eqGet.length > 0 && eqGet.every((n) => n === mineEq) && mineEq < totalEq && usersGet === 0, { server_total: totalEq, received: eqGet, users_requests: usersGet });

  // I4: create a work order as engineer: saved; other site's records untouched
  const wo0 = S.data.workorders.length, otherBefore = JSON.stringify(S.data.workorders.filter((w) => (S.data.equipment.find((e) => e.equipment_id === w.equipment_id) || {}).site_id !== "s1"));
  p = S.page; await L.tab(p, "أوامر العمل"); await L.click(p, "button", "إضافة"); await wait(p, 400);
  await p.evaluate(() => { const set = (e, v) => { Object.getOwnPropertyDescriptor(e.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value").set.call(e, v); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
    [...document.querySelectorAll("input,select")].forEach((e) => { const l = e.closest(".field")?.querySelector("label")?.innerText || ""; if (l.includes("المعدة") && e.tagName === "SELECT") set(e, [...e.options].map((o) => o.value).find(Boolean)); if (l.includes("الوصف")) set(e, "اختبار تكامل"); }); });
  await L.click(p, "button", "حفظ"); await wait(p, 1200);
  const otherAfter = JSON.stringify(S.data.workorders.filter((w) => (S.data.equipment.find((e) => e.equipment_id === w.equipment_id) || {}).site_id !== "s1"));
  rec("I4", "إنشاء أمر عمل كمهندس: يُحفظ على الخادم وبيانات المحطات الأخرى لم تُمسّ", S.data.workorders.length === wo0 + 1 && otherBefore === otherAfter && S.data.workorders.some((w) => w.description === "اختبار تكامل"), { before: wo0, after: S.data.workorders.length, other_sites_unchanged: otherBefore === otherAfter });
  const log1 = S.data.activitylog.length;
  rec("I5", "سجل النشاط يُحدَّث على الخادم بحدث الإضافة (إضافة فقط)", S.data.activitylog.some((e) => e.section === "workorders" && e.action === "إضافة"), { log_entries: log1 });

  // I6: engineer has no delete button; forged delete is rejected by server (engineer token lives in page memory => use UI-less evaluate through app fetch is impossible; covered by server unit tests)
  const delBtns = await p.$$eval("button.btn-danger", (x) => x.length);
  rec("I6", "المهندس لا يرى زر حذف", delBtns === 0, { delete_buttons: delBtns }); await S.ctx.close();

  // I7: manager: sees all, delete works, users view hides password + admin
  S = await L.session(b); await L.login(S, "mgr"); await wait(S.page, 1500); p = S.page;
  const mgrEq = S.log.filter((x) => x.m === "GET" && x.key === "equipment").map((x) => x.n);
  await L.tab(p, "أوامر العمل"); await wait(p, 300); const w0 = S.data.workorders.length;
  const del = await p.$$("button.btn-danger"); if (del.length) { await del[0].click(); await wait(p, 300); await L.click(p, "button", "نعم، تأكيد"); await wait(p, 1000); }
  rec("I7", "مدير الصيانة يرى كل المحطات ويحذف فعليًا (والخادم يقبل)", mgrEq.every((n) => n === S.data.equipment.length) && del.length > 0 && S.data.workorders.length === w0 - 1, { delete_buttons: del.length, wo_before: w0, wo_after: S.data.workorders.length });
  const usersView = S.log.filter((x) => x.key === "users" && x.m === "GET").map((x) => x.n);
  const origUsers = S.data.users.length;
  rec("I8", "قائمة المستخدمين لمدير الصيانة بلا حساب الأدمن (الخادم يخفيه)", usersView.length > 0 && usersView.every((n) => n === origUsers - 1), { server_users: origUsers, received: usersView });

  // I9: manager edits a user's name: stored credentials preserved; new user gets hashed password and can log in
  await L.tab(p, "المستخدمون"); await wait(p, 400);
  const pwBefore = JSON.stringify(S.data.users.map((u) => [u.user_id, u.password]));
  const edit = await p.$$("button.icon-btn"); await edit[0].click(); await wait(p, 300);
  await p.evaluate(() => { const set = (e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, v); e.dispatchEvent(new Event("input", { bubbles: true })); };
    [...document.querySelectorAll("input")].forEach((e) => { const l = e.closest(".field")?.querySelector("label")?.innerText || ""; if (l.includes("الاسم الكامل")) set(e, "اسم معدّل"); }); });
  await L.click(p, "button", "حفظ"); await wait(p, 1200);
  const pwAfter = JSON.stringify(S.data.users.map((u) => [u.user_id, u.password]));
  rec("I9", "تعديل مستخدم من الواجهة: كلمات المرور المخزنة محفوظة والاسم تغيّر", pwBefore === pwAfter && S.data.users.some((u) => u.full_name === "اسم معدّل"), { credentials_unchanged: pwBefore === pwAfter });
  await L.click(p, "button", "إضافة"); await wait(p, 400);
  await p.evaluate(() => { const set = (e, v) => { const proto = e.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(e, v); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
    [...document.querySelectorAll("input,select")].forEach((e) => { const l = e.closest(".field")?.querySelector("label")?.innerText || ""; if (l.includes("اسم المستخدم")) set(e, "t_new"); else if (l.includes("كلمة المرور")) set(e, "Strong-pass-9"); else if (l.includes("الاسم الكامل")) set(e, "مستخدم جديد"); else if (l.includes("الصلاحية")) set(e, "فني"); else if (l.includes("الموقع") && e.tagName === "SELECT") set(e, "s1"); }); });
  const pwType = await p.$$eval("input", (x) => x.some((e) => e.type === "password"));
  await L.click(p, "button", "حفظ"); await wait(p, 1300);
  const nu = S.data.users.find((u) => u.username === "t_new");
  rec("I10", "مستخدم جديد: كلمة مرور مشفّرة (scrypt) لا نصية، وحقل الإدخال من نوع password", !!nu && /^scrypt\$/.test(nu.password_hash || "") && !("password" in nu) && pwType, { created: !!nu, hashed: !!(nu && nu.password_hash), plaintext_stored: !!(nu && nu.password), password_input_type: pwType });
  const S2 = await L.session(b, { data: S.data }); await L.login(S2, null, "t_new", "Strong-pass-9"); await wait(S2.page, 1000);
  rec("I11", "المستخدم الجديد يدخل بكلمة مروره (تشفير)", (await S2.page.$$eval("button.tab", (x) => x.length)) === 13, "tabs=13"); await S2.ctx.close();

  // I12: expired session returns to login with a notice, no crash
  S.clock.t += 9 * 3600e3; await L.tab(p, "أوامر العمل"); await L.click(p, "button", "إضافة"); await wait(p, 300);
  await p.evaluate(() => { const set = (e, v) => { Object.getOwnPropertyDescriptor(e.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value").set.call(e, v); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
    [...document.querySelectorAll("input,select")].forEach((e) => { const l = e.closest(".field")?.querySelector("label")?.innerText || ""; if (l.includes("المعدة") && e.tagName === "SELECT") set(e, [...e.options].map((o) => o.value).find(Boolean)); }); });
  const woX = S.data.workorders.length; await L.click(p, "button", "حفظ"); await wait(p, 1500);
  const onLogin = (await p.$$("input[type=password]")).length > 0; const note = await p.$$eval(".error", (x) => x.map((e) => e.innerText).join("|"));
  rec("I12", "انتهاء الجلسة: العودة لشاشة الدخول برسالة، ولا حفظ", onLogin && /انتهت الجلسة/.test(note) && S.data.workorders.length === woX, { back_to_login: onLogin, note, saved: S.data.workorders.length !== woX });
  await S.ctx.close();

const fillAfter = (page, startLabel, over = {}) => page.evaluate(([start, over]) => {
  const els = [...document.querySelectorAll("input,select,textarea")];
  const lab = (e) => (e.closest(".field")?.querySelector("label")?.innerText || "").replace(/\s+/g, " ");
  const si = els.findIndex((e) => lab(e).includes(start)); if (si < 0) return { filled: 0, err: "start not found" };
  const set = (e, v) => { const proto = e.tagName === "SELECT" ? HTMLSelectElement : e.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(e, v); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
  let n = 0;
  els.slice(si).forEach((e, i) => { const l = lab(e); const ov = Object.keys(over).find((k) => l.includes(k));
    if (e.type === "file" || e.placeholder === "اكتب للبحث..." || e.placeholder === "بحث...") return;
    if (ov) { set(e, over[ov]); n++; return; }
    if (e.tagName === "SELECT") { const o = [...e.options].find((x) => x.value); if (o) { set(e, o.value); n++; } }
    else if (e.type === "number") { set(e, "2"); n++; } else if (e.type === "date") { if (!e.value) { set(e, "2026-12-05"); n++; } } else { set(e, "اختبار " + i); n++; } });
  return { filled: n };
}, [startLabel, over]);
  // I13: invoice with image through the real server (image key rules)
  S = await L.session(b); await L.login(S, "mgr"); await wait(S.page, 1500); p = S.page; await L.tab(p, "قطع الغيار"); await L.click(p, "button", "إضافة"); await wait(p, 400);
  await fillAfter(p, "رقم الفاتورة", { "رقم الفاتورة": "INV-INT-1", "المورّد": "مورد اختباري", "اسم القطعة": "قطعة اختبارية", "المعدة (إجباري": "eq-001" });
  await (await p.$$("input[type=file]"))[0].setInputFiles(PNG); await wait(p, 600);
  await L.click(p, "button", "حفظ"); await wait(p, 1800);
  const inv = S.data.invoices.find((i) => i.invoice_no === "INV-INT-1");
  const formErr = await p.$$eval(".error", (x) => x.map((e) => e.innerText).join("|"));
  rec("I13", "فاتورة بصورة عبر الخادم الحقيقي: الفاتورة والصورة والقطع محفوظة", !!inv && !!inv.image_key && Array.isArray(S.data[inv.image_key]) && S.data.spareparts.some((x) => x.invoice_id === inv.invoice_id), { invoice: !!inv, image_key_ok: !!(inv && S.data[inv.image_key]), parts: S.data.spareparts.filter((x) => inv && x.invoice_id === inv.invoice_id).length, form_error: formErr, last_requests: S.log.slice(-5).map((x) => x.m + " " + x.key + " " + x.status) });
  await S.ctx.close();

  // I14: reload ends the session (unchanged behaviour); data not exposed afterwards
  S = await L.session(b); await L.login(S, "eng"); await wait(S.page, 1000); await S.page.reload(); await wait(S.page, 800);
  rec("I14", "تحديث الصفحة ينهي الجلسة", (await S.page.$$("input[type=password]")).length > 0, "login screen shown"); await S.ctx.close();

  fs.writeFileSync("int_results.json", JSON.stringify(OUT, null, 1)); await b.close(); srv.close();
  console.log("SUMMARY", OUT.map((x) => x.id + ":" + x.result).join(" "));
})().catch((e) => { console.log("FATAL", e); process.exit(1); });
