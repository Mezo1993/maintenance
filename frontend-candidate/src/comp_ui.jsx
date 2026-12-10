// ===================== المحركات والجيربوكسات (ورشة العمرات) =====================
const WORKSHOPS = ["الميكانيكا", "العمرات", "التبريد"];
const COMP_KINDS = ["محرك", "جيربوكس"];
const COMP_WRITERS = ["مسؤول صيانة", "مهندس صيانة", "مدير الصيانة", "أدمن"];
const COMP_COLORS = { "في الورشة":"#d9a400", "جاهز":"#3a8fd9", "مركّب":"#2f9e5b", "مستبعد":"var(--muted)" };
const HIST_LABELS = { created:"تسجيل", received:"استلام في الورشة", ready:"جاهز للتركيب", reopened:"أُعيد للورشة", installed:"تركيب", scrapped:"استبعاد", part_swap:"تبديل قطعة", note:"ملاحظة" };

function ComponentsPage({ currentUser, comps, equipIndex, siteName, workorders, onCreateWO, onChange }){
  const canWrite = COMP_WRITERS.includes(currentUser.role_name);
  const [kind,setKind] = useState("");
  const [status,setStatus] = useState("");
  const [q,setQ] = useState("");
  const [msg,setMsg] = useState("");
  const [busy,setBusy] = useState(false);
  const [form,setForm] = useState(null);
  const [act,setAct] = useState(null);      // { id, kind:"install"|"receive"|"scrap"|"swap", ... }
  const [openHist,setOpenHist] = useState({});
  const eqById = Object.fromEntries((equipIndex || []).map(e => [e.equipment_id, e]));
  const eqLabel = (id) => { if(!id) return "—"; const e = eqById[id]; return e ? stripEq(e.name || id) + (e.site_id ? " — " + siteName(e.site_id) : "") : id; };
  const busyEq = (k) => new Set(comps.filter(c => c.status === "مركّب" && c.kind === k).map(c => c.equipment_id));
  const shown = comps.filter(c => (!kind || c.kind === kind) && (!status || c.status === status) &&
    (!q.trim() || [c.serial, c.model, eqLabel(c.equipment_id), eqLabel(c.last_equipment_id)].join(" ").toLowerCase().includes(q.toLowerCase())))
    .sort((a,b) => String(b.history[b.history.length-1].at).localeCompare(String(a.history[a.history.length-1].at)));

  const run = async (fn) => { setBusy(true); setMsg(""); try{ await fn(); await onChange(); setAct(null); }catch(e){ setMsg(e && e.message ? e.message : String(e)); await onChange().catch(()=>{}); } setBusy(false); };
  const withEntry = (c, patch, entry) => ({ ...c, ...patch, history:[...c.history, { ...entry }] });
  const apply = (c, patch, entry) => run(async () => { await saveList("components", comps.map(x => x.comp_id === c.comp_id ? withEntry(c, patch, entry) : x)); });

  const create = () => run(async () => {
    const f = form;
    if(!COMP_KINDS.includes(f.kind)) throw new Error("اختر النوع.");
    if(String(f.serial || "").trim().length < 2) throw new Error("أدخل الرقم التسلسلي.");
    if(f.status === "مركّب" && !f.equipment_id) throw new Error("اختر المعدة المركّب عليها.");
    const rec = { comp_id: uid("CMP"), kind:f.kind, serial:f.serial.trim(), model:f.model || "", status:f.status, site_id:String(currentUser.site_id || ""),
      equipment_id: f.status === "مركّب" ? f.equipment_id : "", notes:f.notes || "", history:[{ type:"created", note:f.notes || "" }] };
    await saveList("components", [...comps, rec]); setForm(null);
  });
  const openOverhaul = (c) => run(async () => {
    const srcEq = c.last_equipment_id || c.equipment_id;
    const wo = { wo_id: uid("WO"), equipment_id:"", component_id:c.comp_id, type:"عمرة", workshop:"العمرات", status:"مفتوح", priority:"عادي",
      description:`عمرة ${c.kind} ${c.serial}${srcEq ? " (من المعدة " + eqLabel(srcEq) + ")" : ""}`, site_id:String(currentUser.site_id || ""), opened_at:new Date().toISOString() };
    await onCreateWO(wo);
    await saveList("components", comps.map(x => x.comp_id === c.comp_id ? withEntry(c, {}, { type:"note", note:"فُتح أمر عمرة " + wo.wo_id, wo_id:wo.wo_id }) : x));
  });
  const doSwap = (c) => run(async () => {
    const a = act; const other = comps.find(x => x.comp_id === a.to);
    if(!other) throw new Error("اختر المكوّن الآخر."); if(!String(a.part || "").trim()) throw new Error("اكتب اسم القطعة.");
    const detail = { part:a.part.trim(), part_serial:a.part_serial || "", qty:Number(a.qty) > 0 ? Number(a.qty) : 1, from_comp:c.comp_id, to_comp:other.comp_id };
    const entry = { type:"part_swap", note:a.note || "", detail };
    await saveList("components", comps.map(x => x.comp_id === c.comp_id || x.comp_id === other.comp_id ? withEntry(x, {}, entry) : x));
  });
  const woOf = (c) => workorders.filter(w => w.component_id === c.comp_id);

  return (
    <div>
      <div className="card">
        <div className="topbar"><h3>المحركات والجيربوكسات ({comps.length})</h3>
          {canWrite && <button type="button" className="btn-secondary" onClick={()=>setForm({ kind:"محرك", serial:"", model:"", status:"في الورشة", equipment_id:"", notes:"" })}>＋ تسجيل محرك / جيربوكس</button>}</div>
        <div style={{ color:"var(--muted)", fontSize:13, marginBottom:8 }}>كل محرك أو جيربوكس يُتتبَّع برقمه التسلسلي مهما انتقل بين المعدات، وسجله لا يُحذف ولا يُعدَّل.</div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
          <select value={kind} onChange={e=>setKind(e.target.value)}><option value="">كل الأنواع</option>{COMP_KINDS.map(k => <option key={k}>{k}</option>)}</select>
          <select value={status} onChange={e=>setStatus(e.target.value)}><option value="">كل الحالات</option>{["في الورشة","جاهز","مركّب","مستبعد"].map(k => <option key={k}>{k}</option>)}</select>
          <input placeholder="بحث بالرقم التسلسلي / المعدة" value={q} onChange={e=>setQ(e.target.value)} style={{ flex:1, minWidth:180 }} />
        </div>
        {msg && <div style={{ color:"var(--err)", marginTop:8 }}>{msg}</div>}
        {form && (
          <div className="card" style={{ background:"var(--surface-2)", marginTop:8 }}>
            <b>تسجيل مكوّن جديد</b>
            <label>النوع<select value={form.kind} onChange={e=>setForm({ ...form, kind:e.target.value })}>{COMP_KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
            <label>الرقم التسلسلي<input value={form.serial} onChange={e=>setForm({ ...form, serial:e.target.value })} /></label>
            <label>الموديل<input value={form.model} onChange={e=>setForm({ ...form, model:e.target.value })} /></label>
            <label>الحالة الحالية<select value={form.status} onChange={e=>setForm({ ...form, status:e.target.value })}>{["في الورشة","جاهز","مركّب"].map(k => <option key={k}>{k}</option>)}</select></label>
            {form.status === "مركّب" && <label>المعدة المركّب عليها<select value={form.equipment_id} onChange={e=>setForm({ ...form, equipment_id:e.target.value })}><option value="">— اختر —</option>
              {equipIndex.filter(e => !busyEq(form.kind).has(e.equipment_id)).map(e => <option key={e.equipment_id} value={e.equipment_id}>{eqLabel(e.equipment_id)}</option>)}</select></label>}
            <label>ملاحظات<input value={form.notes} onChange={e=>setForm({ ...form, notes:e.target.value })} /></label>
            <div style={{ display:"flex", gap:8, marginTop:8 }}><button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={create}>حفظ</button><button type="button" className="btn-secondary" onClick={()=>setForm(null)}>إلغاء</button></div>
          </div>
        )}
      </div>
      <div className="card">
        <div style={{ overflowX:"auto" }}>
          <table>
            <thead><tr><th>النوع</th><th>الرقم التسلسلي</th><th>الحالة</th><th>المعدة الحالية</th><th>آخر معدة سابقة</th><th>أوامر العمل</th><th>إجراءات</th></tr></thead>
            <tbody>
              {shown.map(c => {
                const a = act && act.id === c.comp_id ? act : null;
                return (
                  <React.Fragment key={c.comp_id}>
                    <tr>
                      <td>{c.kind}{c.model ? <div style={{ fontSize:12, color:"var(--muted)" }}>{c.model}</div> : null}</td>
                      <td style={{ fontWeight:700 }}>{c.serial}</td>
                      <td><span style={{ color:COMP_COLORS[c.status] }}>{c.status}</span><div style={{ fontSize:11, color:"var(--muted)" }}>{siteName(c.site_id)}</div></td>
                      <td>{eqLabel(c.equipment_id)}</td><td>{eqLabel(c.last_equipment_id)}</td>
                      <td>{woOf(c).map(w => <div key={w.wo_id} style={{ fontSize:12 }}>{w.wo_id} ({w.status})</div>)}</td>
                      <td>
                        <div className="row-actions" style={{ flexDirection:"column", alignItems:"stretch" }}>
                          <button type="button" className="icon-btn" onClick={()=>setOpenHist({ ...openHist, [c.comp_id]: !openHist[c.comp_id] })}>{openHist[c.comp_id] ? "إخفاء السجل" : "السجل (" + c.history.length + ")"}</button>
                          {canWrite && !a && c.status === "مركّب" && <button type="button" className="btn-secondary" onClick={()=>setAct({ id:c.comp_id, kind:"receive", note:"" })}>استلام في الورشة (فك)</button>}
                          {canWrite && !a && c.status === "في الورشة" && <>
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>openOverhaul(c)}>فتح أمر عمرة</button>
                            <button type="button" className="btn-secondary" onClick={()=>setAct({ id:c.comp_id, kind:"swap", to:"", part:"", part_serial:"", qty:1, note:"" })}>تبديل قطعة مع مكوّن آخر</button>
                            <button type="button" className="btn-secondary" disabled={busy} onClick={()=>apply(c, { status:"جاهز" }, { type:"ready" })}>جاهز للتركيب</button></>}
                          {canWrite && !a && c.status === "جاهز" && <>
                            <button type="button" className="btn" style={{ width:"auto" }} onClick={()=>setAct({ id:c.comp_id, kind:"install", equipment_id:"", note:"" })}>تركيب على معدة</button>
                            <button type="button" className="btn-secondary" disabled={busy} onClick={()=>apply(c, { status:"في الورشة" }, { type:"reopened" })}>إعادة للورشة</button></>}
                          {canWrite && !a && c.status !== "مستبعد" && <button type="button" className="btn-danger" onClick={()=>setAct({ id:c.comp_id, kind:"scrap", note:"" })}>استبعاد</button>}
                          {a && a.kind === "receive" && <>
                            <input placeholder="سبب الفك / العطل" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>apply(c, { status:"في الورشة", site_id:String(currentUser.site_id || "") }, { type:"received", note:a.note })}>تأكيد الاستلام</button></>}
                          {a && a.kind === "install" && <>
                            <select value={a.equipment_id} onChange={e=>setAct({ ...a, equipment_id:e.target.value })}><option value="">— المعدة —</option>
                              {equipIndex.map(e => <option key={e.equipment_id} value={e.equipment_id} disabled={busyEq(c.kind).has(e.equipment_id)}>{eqLabel(e.equipment_id)}{busyEq(c.kind).has(e.equipment_id) ? " (مشغولة)" : ""}</option>)}</select>
                            <input placeholder="ملاحظة (اختياري)" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy || !a.equipment_id} onClick={()=>apply(c, { status:"مركّب", equipment_id:a.equipment_id }, { type:"installed", note:a.note })}>تأكيد التركيب</button></>}
                          {a && a.kind === "scrap" && <>
                            <input placeholder="سبب الاستبعاد (مطلوب)" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn-danger" disabled={busy || !a.note.trim()} onClick={()=>apply(c, { status:"مستبعد" }, { type:"scrapped", note:a.note })}>تأكيد الاستبعاد</button></>}
                          {a && a.kind === "swap" && <>
                            <select value={a.to} onChange={e=>setAct({ ...a, to:e.target.value })}><option value="">— إلى المكوّن —</option>{comps.filter(x => x.comp_id !== c.comp_id && x.status !== "مستبعد").map(x => <option key={x.comp_id} value={x.comp_id}>{x.kind} {x.serial}</option>)}</select>
                            <input placeholder="اسم القطعة" value={a.part} onChange={e=>setAct({ ...a, part:e.target.value })} />
                            <input placeholder="رقم القطعة (اختياري)" value={a.part_serial} onChange={e=>setAct({ ...a, part_serial:e.target.value })} />
                            <input type="number" min="1" value={a.qty} onChange={e=>setAct({ ...a, qty:e.target.value })} />
                            <input placeholder="ملاحظة" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>doSwap(c)}>تسجيل التبديل (ينتقل من هذا إلى الآخر)</button></>}
                          {a && <button type="button" className="icon-btn" onClick={()=>setAct(null)}>تراجع</button>}
                        </div>
                      </td>
                    </tr>
                    {openHist[c.comp_id] && (
                      <tr><td colSpan={7} style={{ background:"var(--surface-2)" }}>
                        {c.history.slice().reverse().map((h, i) => (
                          <div key={i} style={{ fontSize:13, padding:"3px 0" }}>
                            <b>{HIST_LABELS[h.type] || h.type}</b> — {fmtDT(h.at)} — {h.by_name || h.by}
                            {h.equipment_id ? " — على " + eqLabel(h.equipment_id) : ""}{h.from_equipment_id ? " — من " + eqLabel(h.from_equipment_id) : ""}
                            {h.detail ? ` — ${h.detail.part}${h.detail.part_serial ? " (" + h.detail.part_serial + ")" : ""} ×${h.detail.qty}: ${(comps.find(x => x.comp_id === h.detail.from_comp) || {}).serial || "؟"} ← ${(comps.find(x => x.comp_id === h.detail.to_comp) || {}).serial || "؟"}` : ""}
                            {h.wo_id ? " — " + h.wo_id : ""}{h.note ? " — " + h.note : ""}
                          </div>
                        ))}
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={7} style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد مكوّنات</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
