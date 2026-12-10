const fs = require("fs"); const L = require("./lib.cjs"); const OUT = [];
const rec = (id, name, ok, ev) => { OUT.push({ id, name, result: ok === null ? "NOT_TESTED" : ok ? "PASS" : "FAIL", evidence: ev }); console.log(`[${OUT.at(-1).result}] ${id} ${name}\n     ${String(typeof ev === "string" ? ev : JSON.stringify(ev)).slice(0, 700)}`); };
(async () => {
  const srv = await L.serve(); const b = await L.chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-background-networking", "--disable-component-update"] });

  // FX-BACKUP: النسخة الكاملة
  {
    const A = "data:image/jpeg;base64," + "QUFB".repeat(600), B2 = "data:image/jpeg;base64," + "QkJC".repeat(600), C3 = "data:image/jpeg;base64," + "Q0ND".repeat(600);
    let dd = L.makeData(); dd["invimg-INV-X"] = [A]; dd["spimg-SP-X"] = [C3];
    dd.invoices = [{ invoice_id: "INV-X", invoice_no: "X1", supplier: "م", date: "2026-11-10", total: "10", vat: "1", image: "", image_key: "invimg-INV-X" }, { invoice_id: "INV-L", invoice_no: "L1", supplier: "م", date: "2026-11-11", total: "10", vat: "1", image: B2, image_key: "" }];
    dd.spareparts = [{ part_id: "SP-X", part_name: "ق", invoice_id: "INV-X", image_key: "spimg-SP-X", site_id: "s1" }];
    dd.activitylog = [{ id: "log-1", at: "2026-12-05T10:00:00Z", by_name: "ا", action: "إضافة", section: "equipment", record: "eq-001" }];
    const S = await L.session(b, { data: dd }); await L.login(S, "mgr"); const p = S.page; let txt = "";
    p.on("download", async (x) => { txt = fs.readFileSync(await x.path(), "utf8"); });
    await L.tab(p, "التقارير"); await p.waitForTimeout(300); await L.click(p, "button", "تصدير نسخة كاملة"); await p.waitForTimeout(2000);
    let j = {}; try { j = JSON.parse(txt); } catch {}
    const pw = Object.values(L.USERS).map((u) => u.p || u.password || u[1]).filter((v) => typeof v === "string" && v.length > 3);
    const usersNoPw = Array.isArray(j.users) && j.users.length > 0 && j.users.every((u) => !("password" in u));
    const leaked = pw.filter((v) => txt.includes(JSON.stringify(v)));
    rec("FX-BACKUP", "النسخة الكاملة (ملف): تشمل صور invimg وspimg والصور القديمة وسجل النشاط، بلا كلمات مرور", j._meta?.version === 2 && j.images?.["invimg-INV-X"] === A && j.images?.["spimg-SP-X"] === C3 && j.invoices?.some((i) => i.image === B2) && j.activitylog?.length === 1 && usersNoPw && leaked.length === 0, JSON.stringify({ file_bytes: txt.length, meta: j._meta, image_keys: Object.keys(j.images || {}), activitylog: (j.activitylog || []).length, users: (j.users || []).length, users_without_password_field: usersNoPw, checked_password_strings: pw.length, leaked_password_strings: leaked.length }));
    await S.ctx.close();
  }
  // FX-CSV: تعطيل الصيغ
  {
    let dd = L.makeData(); dd.equipment[0].name = '=HYPERLINK("http://x","c")'; dd.equipment[1].name = "+1+1"; dd.equipment[2].name = "@SUM(1)"; dd.equipment[3].name = "عادي-1";
    const S = await L.session(b, { data: dd }); await L.login(S, "mgr"); const p = S.page; const files = [];
    p.on("download", async (x) => { files.push(fs.readFileSync(await x.path(), "utf8")); });
    await L.tab(p, "المعدات"); await p.waitForTimeout(300); await L.click(p, "button", "تصدير Excel"); await p.waitForTimeout(800);
    const t = files[0] || "";
    const unsafe = ['"=HYPERLINK', '"+1+1', '"@SUM'].filter((x) => t.includes(x)), safe = ["\"'=HYPERLINK", "\"'+1+1", "\"'@SUM"].filter((x) => t.includes(x));
    rec("FX-CSV", "CSV: القيم التي تبدأ بـ = + @ تُسبق بفاصلة عليا، والنص العادي لا يتغير", files.length === 1 && unsafe.length === 0 && safe.length === 3 && t.includes('"عادي-1"'), JSON.stringify({ files: files.length, unsafe_starts: unsafe.length, neutralized: safe.length, normal_text_intact: t.includes('"عادي-1"') }));
    await S.ctx.close();
  }
  // FX-E6: ملف غير صالح
  {
    const S = await L.session(b); await L.login(S, "mgr"); const p = S.page;
    await L.tab(p, "قطع الغيار"); await L.click(p, "button", "إضافة"); await p.waitForTimeout(400);
    await p.evaluate(() => { window.__alerts = []; window.alert = (m) => window.__alerts.push(String(m)); });
    await (await p.$$("input[type=file]"))[0].setInputFiles("/home/claude/cand_fix/test/not_an_image.png"); await p.waitForTimeout(800);
    const alerts = await p.evaluate(() => window.__alerts), rej = await p.evaluate(() => (window.__rej || []).map(String));
    const thumbs = await p.$$eval("img.thumb", (x) => x.length);
    rec("FX-E6", "ملف غير صالح كصورة: رسالة للمستخدم، لا رفض غير معالج، ولا معاينة", alerts.length === 1 && rej.length === 0 && thumbs === 0, JSON.stringify({ alerts, unhandled: rej, thumbs }));
    await S.ctx.close();
  }
  let S, p;
  // E5 مُعاد: تتبع المعرّفات
  const PNG = "/home/claude/cand_fix/test/synthetic.png"; S = await L.session(b, { faults: (m, k, n) => (m === "POST" && k === "invoices" && n === 1 ? { status: 500 } : null) }); await L.login(S, "mgr"); p = S.page;
  await L.tab(p, "قطع الغيار"); await L.click(p, "button", "إضافة"); await p.waitForTimeout(400);
  await p.evaluate(() => { const els = [...document.querySelectorAll("input,select")]; const lab = (e) => e.closest(".field")?.querySelector("label")?.innerText || ""; const set = (e, v) => { Object.getOwnPropertyDescriptor(e.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value").set.call(e, v); e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
    els.forEach((e) => { const l = lab(e); if (l.includes("رقم الفاتورة")) set(e, "INV-AUD-2"); else if (l.includes("المورّد")) set(e, "مورد"); else if (l.includes("اسم القطعة")) set(e, "قطعة"); else if (l.includes("المعدة (إجباري") && e.tagName === "SELECT") set(e, "eq-001"); else if (e.type === "number") set(e, "2"); else if (e.type === "date" && !e.value && !lab(e).includes("من") && !lab(e).includes("إلى")) set(e, "2026-12-05"); }); });
  await (await p.$$("input[type=file]"))[0].setInputFiles(PNG); await p.waitForTimeout(500); const b0 = S.data.invoices.map((x) => x.invoice_id);
  await L.click(p, "button", "حفظ"); await p.waitForTimeout(900); const afterFail = S.data.invoices.map((x) => x.invoice_id); const imgs1 = Object.keys(S.data).filter((k) => k.startsWith("invimg-"));
  await L.click(p, "button", "حفظ"); await p.waitForTimeout(1000); const afterRetry = S.data.invoices.map((x) => x.invoice_id); const imgs2 = Object.keys(S.data).filter((k) => k.startsWith("invimg-"));
  const orphanImgs = imgs2.filter((k) => !S.data.invoices.some((i) => i.image_key === k));
  rec("FX-E2-retry", "[خلل] فشل حفظ القطع ثم إعادة المحاولة: الفاتورة الأولى تُستبدل بأخرى بمعرّف جديد وتبقى صورتها يتيمة", orphanImgs.length === 0, JSON.stringify({ before: b0, afterFail, afterRetry, imgs_after_fail: imgs1, imgs_after_retry: imgs2, orphan_images: orphanImgs, parts: S.data.spareparts.length }));
  await S.ctx.close();

  fs.writeFileSync("fix_tests_results.json", JSON.stringify(OUT, null, 1)); await b.close(); srv.close();
})().catch((e) => { console.log("FATAL", e); process.exit(1); });
