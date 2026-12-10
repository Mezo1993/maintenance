// ===================== المستودع وصرف القطع + التنبيهات =====================
const STORE_ROLE_NAME = "أمين المستودع";
const ISSUE_LABELS = { requested:"بانتظار الاعتماد", approved:"معتمد — بانتظار الصرف", rejected:"مرفوض", cancelled:"ملغي", issued:"تم الصرف", closed:"مغلق (بعد الإرجاع)" };
const ISSUE_COLORS = { requested:"#d9a400", approved:"#3a8fd9", rejected:"var(--err)", cancelled:"var(--muted)", issued:"#2f9e5b", closed:"var(--muted)" };
function stockBalances(ledger, issues){
  const b = {};
  const add = (id, q) => { b[id] = (b[id] || 0) + q; };
  (ledger || []).forEach(m => { if(m && typeof m.qty === "number") add(m.item_id, m.qty); });
  (issues || []).forEach(i => (i.lines || []).forEach(l => { add(l.item_id, -(Number(l.issued_qty) || 0)); add(l.item_id, Number(l.returned_qty) || 0); }));
  return b;
}
function fmtDT(s){ try{ return new Date(s).toLocaleString("ar-SA-u-nu-latn", { dateStyle:"short", timeStyle:"short" }); }catch{ return String(s || ""); } }

function NotificationBell({ notes, onOpen, onReadAll, me }){
  const [open,setOpen] = useState(false);
  const unread = notes.filter(n => !(n.read_by || []).includes(me));
  return (
    <div style={{ position:"relative" }}>
      <button type="button" className="btn-secondary" aria-label="التنبيهات" onClick={()=>setOpen(!open)}>
        🔔{unread.length > 0 && <span style={{ background:"var(--err)", color:"#fff", borderRadius:10, padding:"0 6px", marginRight:4, fontSize:12 }}>{unread.length}</span>}
      </button>
      {open && (
        <div className="card" style={{ position:"absolute", left:0, top:"110%", width:320, maxHeight:380, overflowY:"auto", zIndex:50, textAlign:"right" }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
            <b>التنبيهات</b>
            {unread.length > 0 && <button type="button" className="icon-btn" onClick={onReadAll}>تعليم الكل كمقروء</button>}
          </div>
          {notes.length === 0 && <div style={{ color:"var(--muted)" }}>لا توجد تنبيهات</div>}
          {notes.slice(0, 30).map(n => {
            const isNew = !(n.read_by || []).includes(me);
            return (
              <div key={n.note_id} onClick={()=>{ setOpen(false); onOpen(n); }} style={{ cursor:"pointer", padding:"8px 6px", borderTop:"1px solid var(--border)", background:isNew ? "var(--surface-2)" : "transparent" }}>
                <div style={{ fontWeight:isNew ? 700 : 400 }}>{n.title}</div>
                <div style={{ fontSize:12, color:"var(--muted)" }}>{n.body}</div>
                <div style={{ fontSize:11, color:"var(--muted)" }}>{fmtDT(n.created_at)}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StockPage({ currentUser, items, ledger, issues, workorders, eqText, siteName, isManager, mySite, onChange, prefillWo, onPrefillUsed, focusIssue }){
  const role = currentUser.role_name;
  const isStore = role === STORE_ROLE_NAME;
  const rank = rankOf(currentUser);
  const canApprove = role === "مهندس صيانة" || role === "مدير الصيانة" || role === "أدمن";
  const canStock = isStore || role === "مدير الصيانة" || role === "أدمن";
  const [sub,setSub] = useState("requests");
  const [msg,setMsg] = useState("");
  const [busy,setBusy] = useState(false);
  const [form,setForm] = useState(null);       // نموذج طلب جديد
  const [act,setAct] = useState(null);         // { id, kind, values, reason }
  const [itemForm,setItemForm] = useState(null);
  const [moveForm,setMoveForm] = useState(null);
  const [filter,setFilter] = useState("active");
  const bal = stockBalances(ledger, issues);
  const itemName = Object.fromEntries(items.map(i => [i.item_id, i.name + (i.unit ? " (" + i.unit + ")" : "")]));
  const myItems = items.filter(i => i.active !== false && (isManager || String(i.site_id) === mySite));
  const openWOs = workorders.filter(w => w.status !== "مكتمل");

  useEffect(() => {
    if(prefillWo){ const w = workorders.find(x => x.wo_id === prefillWo); setForm({ wo_id:prefillWo, site_id: w ? (w.site_id || mySite) : mySite, lines:[{ item_id:"", qty:"" }], note:"" }); setSub("requests"); onPrefillUsed(); }
  }, [prefillWo]);

  const run = async (fn) => {
    setBusy(true); setMsg("");
    try{ await fn(); await onChange(); }catch(e){ setMsg(e && e.message ? e.message : String(e)); await onChange().catch(()=>{}); }
    setBusy(false);
  };
  const woSite = (woId) => { const w = workorders.find(x => x.wo_id === woId); return w ? (w.equipment_id && eqSiteOf(w.equipment_id) !== undefined ? eqSiteOf(w.equipment_id) : w.site_id) : ""; };
  const eqSiteOf = (id) => { const w = workorders.find(x => x.equipment_id === id); return w ? w._eqSite : undefined; };

  const submitRequest = () => run(async () => {
    const lines = form.lines.filter(l => l.item_id).map(l => ({ item_id:l.item_id, qty:Number(l.qty) }));
    if(!form.wo_id) throw new Error("اختر أمر العمل.");
    if(!lines.length || lines.some(l => !(l.qty > 0))) throw new Error("أضف قطعة واحدة على الأقل بكمية صحيحة.");
    const w = workorders.find(x => x.wo_id === form.wo_id);
    const site = w && w._site !== undefined ? w._site : form.site_id;
    const rec = { issue_id: uid("ISS"), wo_id: form.wo_id, site_id: String(site), status:"requested", lines, note: form.note || "", updated_at: new Date().toISOString() };
    await saveList("stockissues", [...issues, rec]);
    setForm(null);
  });
  const apply = (issue, patch) => run(async () => {
    const next = issues.map(i => i.issue_id === issue.issue_id ? { ...i, ...patch, updated_at: new Date().toISOString() } : i);
    await saveList("stockissues", next);
    setAct(null);
  });
  const startIssue = (i) => setAct({ id:i.issue_id, kind:"issue", values: i.lines.map(l => Math.max(0, Math.min(l.qty, bal[l.item_id] || 0))) });
  const startReturn = (i) => setAct({ id:i.issue_id, kind:"return", values: i.lines.map(() => 0) });

  const saveItem = () => run(async () => {
    const f = itemForm; if(!String(f.name || "").trim()) throw new Error("اسم الصنف مطلوب.");
    const site = isManager ? f.site_id : mySite; if(!site) throw new Error("اختر الموقع.");
    const rec = { item_id: f.item_id || uid("ITM"), site_id:String(site), name:f.name.trim(), unit:f.unit || "", part_no:f.part_no || "", location:f.location || "", min_qty:Number(f.min_qty) || 0, active:true };
    const next = f.item_id ? items.map(i => i.item_id === f.item_id ? rec : i) : [...items, rec];
    await saveList("stockitems", next); setItemForm(null);
  });
  const saveMove = () => run(async () => {
    const f = moveForm; const it = items.find(i => i.item_id === f.item_id); if(!it) throw new Error("اختر الصنف.");
    let q = Number(f.qty); if(!Number.isFinite(q) || q === 0) throw new Error("أدخل كمية صحيحة.");
    if(f.type === "receipt" && q < 0) throw new Error("كمية الاستلام موجبة.");
    if(f.type === "adjust" && !String(f.note || "").trim()) throw new Error("التسوية تتطلب سببًا.");
    const rec = { move_id: uid("MV"), item_id:it.item_id, site_id:it.site_id, type:f.type, qty:q, note:f.note || "", ref:f.ref || "", at:new Date().toISOString() };
    await saveList("stockledger", [...ledger, rec]); setMoveForm(null);
  });

  const shown = issues.filter(i => filter === "all" ? true : filter === "mine" ? i.requested_by === currentUser.user_id : !["closed","rejected","cancelled"].includes(i.status))
    .sort((a,b) => String(b.updated_at || b.requested_at).localeCompare(String(a.updated_at || a.requested_at)));
  const linesText = (i) => i.lines.map(l => `${itemName[l.item_id] || l.item_id} ×${l.qty}${l.issued_qty ? ` (صُرف ${l.issued_qty}${l.returned_qty ? `، مُرجع ${l.returned_qty}` : ""})` : ""}`).join("، ");

  return (
    <div>
      <div className="card">
        <div className="tabs" style={{ marginBottom:8 }}>
          {[["requests","طلبات الصرف"],["items","المخزون والأرصدة"],["moves","سجل الحركات"]].map(([k,l]) => <button key={k} type="button" className={`tab ${sub===k?"active":""}`} onClick={()=>setSub(k)}>{l}</button>)}
        </div>
        {msg && <div style={{ color:"var(--err)", marginBottom:8 }}>{msg}</div>}
      </div>

      {sub === "requests" && (
        <div className="card">
          <div className="topbar"><h3>طلبات صرف القطع ({shown.length})</h3>
            <button type="button" className="btn-secondary" onClick={()=>setForm({ wo_id:"", site_id:mySite, lines:[{ item_id:"", qty:"" }], note:"" })}>＋ طلب صرف جديد</button></div>
          <div style={{ display:"flex", gap:8, marginBottom:8 }}>
            {[["active","الجارية"],["mine","طلباتي"],["all","الكل"]].map(([k,l]) => <button key={k} type="button" className={filter===k ? "btn" : "btn-secondary"} style={{ width:"auto", padding:"4px 12px" }} onClick={()=>setFilter(k)}>{l}</button>)}
          </div>
          {form && (
            <div className="card" style={{ background:"var(--surface-2)" }}>
              <b>طلب صرف جديد</b>
              <label>أمر العمل
                <select value={form.wo_id} onChange={e=>setForm({ ...form, wo_id:e.target.value })}>
                  <option value="">— اختر —</option>
                  {openWOs.map(w => <option key={w.wo_id} value={w.wo_id}>{w.wo_id} — {eqText(w.equipment_id)}</option>)}
                </select></label>
              {form.lines.map((l,idx) => (
                <div key={idx} style={{ display:"flex", gap:6, marginTop:6 }}>
                  <select style={{ flex:3 }} value={l.item_id} onChange={e=>{ const lines=[...form.lines]; lines[idx]={ ...l, item_id:e.target.value }; setForm({ ...form, lines }); }}>
                    <option value="">— الصنف —</option>
                    {myItems.filter(i => !form.wo_id || !workorders.find(w => w.wo_id === form.wo_id) || String(i.site_id) === String(workorders.find(w => w.wo_id === form.wo_id)._site)).map(i => <option key={i.item_id} value={i.item_id}>{i.name} — المتاح {bal[i.item_id] || 0}</option>)}
                  </select>
                  <input style={{ flex:1 }} type="number" min="0" step="any" placeholder="الكمية" value={l.qty} onChange={e=>{ const lines=[...form.lines]; lines[idx]={ ...l, qty:e.target.value }; setForm({ ...form, lines }); }} />
                  {form.lines.length > 1 && <button type="button" className="icon-btn" onClick={()=>setForm({ ...form, lines:form.lines.filter((_,j)=>j!==idx) })}>✕</button>}
                </div>
              ))}
              <button type="button" className="icon-btn" style={{ marginTop:6 }} onClick={()=>setForm({ ...form, lines:[...form.lines, { item_id:"", qty:"" }] })}>＋ إضافة صنف</button>
              <label>ملاحظة<input value={form.note} onChange={e=>setForm({ ...form, note:e.target.value })} /></label>
              <div style={{ display:"flex", gap:8, marginTop:8 }}>
                <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={submitRequest}>{busy ? "جارٍ الإرسال…" : "إرسال الطلب"}</button>
                <button type="button" className="btn-secondary" onClick={()=>setForm(null)}>إلغاء</button>
              </div>
              {myItems.length === 0 && <div style={{ color:"var(--muted)", marginTop:6 }}>لا توجد أصناف في مخزون موقعك بعد. يضيفها أمين المستودع من «المخزون والأرصدة».</div>}
            </div>
          )}
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr><th>الطلب</th><th>أمر العمل / المعدة</th><th>القطع</th><th>الحالة</th><th>الطالب</th><th>إجراءات</th></tr></thead>
              <tbody>
                {shown.map(i => {
                  const wo = workorders.find(w => w.wo_id === i.wo_id);
                  const a = act && act.id === i.issue_id ? act : null;
                  return (
                    <tr key={i.issue_id} style={focusIssue === i.issue_id ? { outline:"2px solid var(--accent)" } : undefined}>
                      <td>{i.issue_id}<div style={{ fontSize:11, color:"var(--muted)" }}>{fmtDT(i.requested_at)}</div></td>
                      <td>{i.wo_id}<div style={{ fontSize:12, color:"var(--muted)" }}>{wo ? eqText(wo.equipment_id) : ""}{isManager ? " — " + siteName(i.site_id) : ""}</div></td>
                      <td>{linesText(i)}{i.note ? <div style={{ fontSize:12, color:"var(--muted)" }}>{i.note}</div> : null}{i.reject_reason ? <div style={{ fontSize:12, color:"var(--err)" }}>سبب الرفض: {i.reject_reason}</div> : null}</td>
                      <td><span style={{ color:ISSUE_COLORS[i.status] }}>{ISSUE_LABELS[i.status] || i.status}</span>
                        {i.decided_by_name && <div style={{ fontSize:11, color:"var(--muted)" }}>اعتمد: {i.decided_by_name}</div>}
                        {i.issued_by_name && <div style={{ fontSize:11, color:"var(--muted)" }}>صرف: {i.issued_by_name}</div>}</td>
                      <td>{i.requested_by_name || i.requested_by}</td>
                      <td>
                        <div className="row-actions" style={{ flexDirection:"column", alignItems:"stretch" }}>
                          {i.status === "requested" && canApprove && !a && <>
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>apply(i, { status:"approved" })}>اعتماد</button>
                            <button type="button" className="btn-danger" onClick={()=>setAct({ id:i.issue_id, kind:"reject", reason:"" })}>رفض</button></>}
                          {i.status === "requested" && (i.requested_by === currentUser.user_id || canApprove) && !a && <button type="button" className="icon-btn" onClick={()=>apply(i, { status:"cancelled" })}>إلغاء الطلب</button>}
                          {i.status === "approved" && canApprove && !a && <button type="button" className="icon-btn" onClick={()=>apply(i, { status:"cancelled" })}>إلغاء</button>}
                          {i.status === "approved" && canStock && !a && <button type="button" className="btn" style={{ width:"auto" }} onClick={()=>startIssue(i)}>صرف القطع</button>}
                          {i.status === "issued" && canStock && !a && <button type="button" className="btn-secondary" onClick={()=>startReturn(i)}>تسجيل الإرجاع وإغلاق</button>}
                          {a && a.kind === "reject" && <>
                            <input placeholder="سبب الرفض (مطلوب)" value={a.reason} onChange={e=>setAct({ ...a, reason:e.target.value })} />
                            <button type="button" className="btn-danger" disabled={busy || !a.reason.trim()} onClick={()=>apply(i, { status:"rejected", reject_reason:a.reason.trim() })}>تأكيد الرفض</button>
                            <button type="button" className="icon-btn" onClick={()=>setAct(null)}>تراجع</button></>}
                          {a && (a.kind === "issue" || a.kind === "return") && <>
                            {i.lines.map((l, idx) => (
                              <label key={idx} style={{ fontSize:12 }}>{itemName[l.item_id] || l.item_id} — {a.kind === "issue" ? `المطلوب ${l.qty} / المتاح ${bal[l.item_id] || 0}` : `المصروف ${l.issued_qty}`}
                                <input type="number" min="0" step="any" value={a.values[idx]} onChange={e=>{ const v=[...a.values]; v[idx]=e.target.value; setAct({ ...a, values:v }); }} /></label>
                            ))}
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={() => apply(i, a.kind === "issue"
                              ? { status:"issued", lines:i.lines.map((l,idx) => ({ ...l, issued_qty:Number(a.values[idx]) || 0 })) }
                              : { status:"closed", lines:i.lines.map((l,idx) => ({ ...l, returned_qty:Number(a.values[idx]) || 0 })) })}>{a.kind === "issue" ? "تأكيد الصرف" : "تأكيد الإرجاع"}</button>
                            <button type="button" className="icon-btn" onClick={()=>setAct(null)}>تراجع</button></>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && <tr><td colSpan={6} style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد طلبات</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === "items" && (
        <div className="card">
          <div className="topbar"><h3>المخزون والأرصدة ({items.length})</h3>
            {canStock && <div style={{ display:"flex", gap:6 }}>
              <button type="button" className="btn-secondary" onClick={()=>setItemForm({ name:"", unit:"", part_no:"", location:"", min_qty:"", site_id:mySite })}>＋ صنف جديد</button>
              <button type="button" className="btn-secondary" onClick={()=>setMoveForm({ type:"receipt", item_id:"", qty:"", note:"", ref:"" })}>＋ استلام / تسوية رصيد</button></div>}
          </div>
          {itemForm && (
            <div className="card" style={{ background:"var(--surface-2)" }}>
              <b>{itemForm.item_id ? "تعديل صنف" : "صنف جديد"}</b>
              {[["name","اسم الصنف"],["part_no","رقم القطعة"],["unit","الوحدة"],["location","موقع التخزين (رف/خزانة)"],["min_qty","حد إعادة الطلب"]].map(([k,l]) => <label key={k}>{l}<input type={k==="min_qty"?"number":"text"} value={itemForm[k] ?? ""} onChange={e=>setItemForm({ ...itemForm, [k]:e.target.value })} /></label>)}
              {isManager && !itemForm.item_id && <label>الموقع<select value={itemForm.site_id || ""} onChange={e=>setItemForm({ ...itemForm, site_id:e.target.value })}><option value="">— اختر —</option>{Array.from(new Set(items.map(i=>i.site_id).concat([mySite]))).filter(Boolean).map(s => <option key={s} value={s}>{siteName(s)}</option>)}</select></label>}
              <div style={{ display:"flex", gap:8, marginTop:8 }}><button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={saveItem}>حفظ</button><button type="button" className="btn-secondary" onClick={()=>setItemForm(null)}>إلغاء</button></div>
            </div>
          )}
          {moveForm && (
            <div className="card" style={{ background:"var(--surface-2)" }}>
              <b>حركة مخزون</b>
              <label>النوع<select value={moveForm.type} onChange={e=>setMoveForm({ ...moveForm, type:e.target.value })}><option value="receipt">استلام (إضافة للرصيد)</option><option value="adjust">تسوية جرد (+/−، السبب مطلوب)</option></select></label>
              <label>الصنف<select value={moveForm.item_id} onChange={e=>setMoveForm({ ...moveForm, item_id:e.target.value })}><option value="">— اختر —</option>{items.map(i => <option key={i.item_id} value={i.item_id}>{i.name}{isManager ? " — " + siteName(i.site_id) : ""}</option>)}</select></label>
              <label>الكمية{moveForm.type === "adjust" ? " (سالب للنقص)" : ""}<input type="number" step="any" value={moveForm.qty} onChange={e=>setMoveForm({ ...moveForm, qty:e.target.value })} /></label>
              <label>مرجع (فاتورة/طلب شراء)<input value={moveForm.ref} onChange={e=>setMoveForm({ ...moveForm, ref:e.target.value })} /></label>
              <label>{moveForm.type === "adjust" ? "السبب (مطلوب)" : "ملاحظة"}<input value={moveForm.note} onChange={e=>setMoveForm({ ...moveForm, note:e.target.value })} /></label>
              <div style={{ display:"flex", gap:8, marginTop:8 }}><button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={saveMove}>تسجيل</button><button type="button" className="btn-secondary" onClick={()=>setMoveForm(null)}>إلغاء</button></div>
            </div>
          )}
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr><th>الصنف</th><th>رقم القطعة</th><th>الموقع</th><th>الرصيد</th><th>الحد الأدنى</th>{canStock && <th>إجراءات</th>}</tr></thead>
              <tbody>
                {items.map(i => { const b = bal[i.item_id] || 0; const low = i.min_qty > 0 && b <= i.min_qty;
                  return (<tr key={i.item_id}><td>{i.name}{i.unit ? " (" + i.unit + ")" : ""}</td><td>{i.part_no}</td><td>{i.location}{isManager ? " — " + siteName(i.site_id) : ""}</td>
                    <td style={{ color: low ? "var(--err)" : undefined, fontWeight:700 }}>{b}{low ? " ⚠" : ""}</td><td>{i.min_qty || "—"}</td>
                    {canStock && <td><button type="button" className="icon-btn" onClick={()=>setItemForm({ ...i })}>تعديل</button></td>}</tr>); })}
                {items.length === 0 && <tr><td colSpan={6} style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد أصناف. {canStock ? "ابدأ بإضافة الأصناف ثم سجّل الرصيد الافتتاحي كاستلام." : ""}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === "moves" && (
        <div className="card">
          <h3>سجل الحركات</h3>
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr><th>التاريخ</th><th>الصنف</th><th>الحركة</th><th>الكمية</th><th>المرجع / الملاحظة</th></tr></thead>
              <tbody>
                {[
                  ...ledger.map(m => ({ at:m.at, item:m.item_id, kind:m.type === "receipt" ? "استلام" : "تسوية جرد", qty:m.qty, ref:[m.ref, m.note].filter(Boolean).join(" — ") })),
                  ...issues.flatMap(i => i.lines.flatMap(l => [
                    ...(l.issued_qty ? [{ at:i.issued_at, item:l.item_id, kind:"صرف", qty:-l.issued_qty, ref:`${i.wo_id} (${i.issue_id})` }] : []),
                    ...(l.returned_qty ? [{ at:i.closed_at, item:l.item_id, kind:"إرجاع", qty:l.returned_qty, ref:`${i.wo_id} (${i.issue_id})` }] : []),
                  ])),
                ].sort((a,b) => String(b.at).localeCompare(String(a.at))).slice(0, 300).map((m,idx) => (
                  <tr key={idx}><td>{fmtDT(m.at)}</td><td>{itemName[m.item] || m.item}</td><td>{m.kind}</td><td style={{ color:m.qty < 0 ? "var(--err)" : "#2f9e5b" }}>{m.qty > 0 ? "+" : ""}{m.qty}</td><td>{m.ref}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
