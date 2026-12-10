// بيانات اصطناعية بالكامل (لا علاقة لها ببيانات الإنتاج) لتشغيل النسختين محليًا
const iso = (d) => new Date(d).toISOString();
function makeData() {
  const users = [
    { user_id: "u-sys", username: "t_sys", password: "pw-sys", full_name: "اختبار مدير النظام", role_name: "أدمن", site_id: "" },
    { user_id: "u-mgr", username: "t_mgr", password: "pw-mgr", full_name: "اختبار مدير الصيانة", role_name: "مدير الصيانة", site_id: "" },
    { user_id: "u-eng", username: "t_eng", password: "pw-eng", full_name: "اختبار مهندس الصيانة", role_name: "مهندس صيانة", site_id: "s1" },
    { user_id: "u-off", username: "t_off", password: "pw-off", full_name: "اختبار مسؤول الصيانة", role_name: "مسؤول صيانة", site_id: "s1" },
    { user_id: "u-sup", username: "t_sup", password: "pw-sup", full_name: "اختبار مشرف الصيانة", role_name: "مشرف الصيانة", site_id: "s1" },
    { user_id: "u-tec", username: "t_tec", password: "pw-tec", full_name: "اختبار فني", role_name: "فني", site_id: "s1" },
  ];
  const sites = [
    { site_id: "s1", site_name: "محطة اختبار 1" },
    { site_id: "s2", site_name: "محطة اختبار 2" },
  ];
  const equipment = [
    { equipment_id: "eq-001", name: "خلاطة اختبار 1", type: "خلاطة", status: "يعمل", condition: "جيدة", site_id: "s1", desc: "" },
    { equipment_id: "eq-002", name: "قلاب اختبار 2", type: "قلاب", status: "متوقف", condition: "تحتاج صيانة", site_id: "s1", desc: "" },
    { equipment_id: "eq-003", name: "مضخة اختبار 3", type: "مضخة", status: "يعمل", condition: "جيدة", site_id: "s2", desc: "" },
    { equipment_id: "eq-004", name: "لودر اختبار 4", type: "لودر", status: "سكراب", condition: "تالفة", site_id: "s2", desc: "" },
  ];
  const day = 86400000, now = Date.parse("2026-12-05T10:00:00Z");
  const workorders = [
    { wo_id: "WO-T000001", equipment_id: "eq-001", type: "تصحيحية", fault_category: "MEC", status: "مفتوح", priority: "عالية", description: "عطل اختبار 1", opened_at: iso(now - 20 * day), site_id: "s1" },
    { wo_id: "WO-T000002", equipment_id: "eq-001", type: "تصحيحية", fault_category: "HYD", status: "مكتمل", priority: "متوسطة", description: "عطل اختبار 2", opened_at: iso(now - 60 * day), closed_at: iso(now - 58 * day), site_id: "s1" },
    { wo_id: "WO-T000003", equipment_id: "eq-001", type: "تصحيحية", fault_category: "MEC", status: "مكتمل", priority: "متوسطة", description: "عطل اختبار 3", opened_at: iso(now - 40 * day), closed_at: iso(now - 38 * day), site_id: "s1" },
    { wo_id: "WO-T000004", equipment_id: "eq-003", type: "وقائية", fault_category: "ELE", status: "قيد التنفيذ", priority: "منخفضة", description: "فحص دوري اختبار", opened_at: iso(now - 5 * day), site_id: "s2" },
  ];
  const pmplans = [{ pm_id: "PM-T000001", equipment_id: "eq-001", notes: "خطة اختبار" }];
  const purchaserequests = [
    { pr_id: "PR-T000001", equipment_id: "eq-001", part_name: "فلتر اختبار", part_no: "F-1", quantity: "2", priority: "عالية", status: "مفتوح", request_date: "2026-10-01", expiry: "2026-12-30", po_number: "PO-T1", notes: "" },
    { pr_id: "PR-T000002", equipment_id: "eq-003", part_name: "حساس اختبار", part_no: "S-2", quantity: "1", priority: "متوسطة", status: "مفتوح", request_date: "2026-08-01", expiry: "2026-11-01", po_number: "", notes: "" },
  ];
  const transfers = [{ transfer_id: "TR-T000001", equipment_id: "eq-003", from_site_id: "s1", to_site_id: "s2", transfer_date: "2026-11-01", reason: "اختبار" }];
  const spareparts = [{ part_id: "SP-T000001", equipment_id: "eq-001", part_name: "فلتر اختبار", part_no: "F-1", brand: "ماركة", country: "دولة", qty: "2", price: "100", supplier: "مورد اختبار", invoice_no: "INV-T1", invoice_id: "INV-T000001", received_date: "2026-11-10", notes: "" }];
  const accessories = [{ acc_id: "ACC-T000001", name: "ريموت اختبار", serial: "R-1", status: "يعمل", equipment_id: "eq-001", site_id: "s1", notes: "" }];
  const readings = [];
  for (let i = 0; i < 6; i++) {
    readings.push({ reading_id: "RD-T00000" + (i + 1), equipment_id: "eq-001", parameter: "حرارة المحرك", date: new Date(now - (30 - i * 5) * day).toISOString().slice(0, 10), value: String(70 + i * 3), warn_limit: "90", crit_limit: "100", direction: "high", notes: "" });
  }
  const activitylog = [{ at: iso(now - day), by_name: "اختبار", action: "إضافة", section: "equipment", record: "eq-001" }];
  const invoices = [{ invoice_id: "INV-T000001", invoice_no: "INV-T1", supplier: "مورد اختبار", date: "2026-11-10", total: "230", vat: "30", image: "" }];
  return { users, sites, equipment, workorders, pmplans, purchaserequests, transfers, spareparts, accessories, readings, activitylog, invoices };
}
module.exports = { makeData };
