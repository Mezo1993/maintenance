// أدوات اختبار: جلسة بحقن أعطال، كل شيء محلي وببيانات اصطناعية. لا تلمس ملفات المشروع.
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("/opt/npm-tools/node_modules/playwright");
const { makeData } = require("./mock.cjs");
const SITE = "/home/claude/cand_fix/site";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8" };
function serve(port = 8201) {
  return new Promise((res) => { const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; const f = path.join(SITE, p); if (!f.startsWith(SITE) || !fs.existsSync(f)) { r.writeHead(404); return r.end("nf"); } r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f)); }).listen(port, "127.0.0.1", () => res(s)); });
}
const INIT = `(() => { const RD = Date, FIXED = RD.parse("2026-12-05T10:00:00Z"); class FD extends RD { constructor(...a){ if(a.length===0) super(FIXED); else super(...a);} static now(){ return FIXED; } } window.Date = FD;
 let seed = 123456789; Math.random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
 window.__clip = []; try { Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__clip.push(String(t)); return Promise.resolve(); } }, configurable: true }); } catch(e) {}
 window.__prints = 0; window.print = () => { window.__prints++; }; window.__opened = []; window.open = () => ({ document: { write(h){ window.__opened.push(String(h)); }, close(){} }, focus(){}, print(){ window.__prints++; } });
 window.confirm = () => true; window.alert = () => {}; window.__rej = []; window.addEventListener("unhandledrejection", (e) => window.__rej.push(String(e.reason && e.reason.message || e.reason))); })();`;
// faults: دالة (method, key, n) => null | {status} | {abort:true}
async function session(browser, opts = {}) {
  const data = opts.data || makeData(), posts = [], gets = [], external = [], errors = [];
  const counts = {};
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: opts.viewport || { width: 1280, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, deviceScaleFactor: opts.mobile ? 2 : 1 });
  const page = await ctx.newPage(); page.setDefaultTimeout(2000);
  await page.addInitScript(INIT);
  const S = { data, posts, gets, external, errors, faults: opts.faults || null, ctx, page };
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== "127.0.0.1") { external.push(u.href); return route.abort(); }
    if (u.pathname === "/.netlify/functions/data") {
      const req = route.request(), m = req.method();
      const key = m === "GET" ? u.searchParams.get("key") : JSON.parse(req.postData() || "{}").key;
      const n = (counts[m + key] = (counts[m + key] || 0) + 1);
      const f = S.faults && S.faults(m, key, n);
      if (f && f.abort) { posts.push({ method: m, key, faulted: "abort", n }); return route.abort(); }
      if (f) { if (m === "POST") posts.push({ method: m, key, faulted: f.status, n }); return route.fulfill({ status: f.status, contentType: "application/json", body: JSON.stringify({ error: "حقن عطل اختباري" }) }); }
      if (m === "GET") { gets.push(key); return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: data[key] || [], updated_at: "2026-12-05T09:00:00.000Z", fn_version: 3 }) }); }
      const b = JSON.parse(req.postData() || "{}"); data[b.key] = b.value; posts.push({ method: m, key: b.key, count: b.value.length, n });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, updated_at: "2026-12-05T10:00:00.000Z", count: b.value.length }) });
    }
    return route.continue();
  });
  page.on("pageerror", (e) => errors.push("pageerror:" + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console:" + m.text().slice(0, 160)); });
  return S;
}
const USERS = { sys: ["t_sys", "pw-sys"], mgr: ["t_mgr", "pw-mgr"], eng: ["t_eng", "pw-eng"], off: ["t_off", "pw-off"], sup: ["t_sup", "pw-sup"], tec: ["t_tec", "pw-tec"] };
async function login(S, who, u, p) {
  const { page } = S; await page.goto("http://127.0.0.1:8201/"); await page.waitForSelector("input[type=password]", { timeout: 20000 });
  const [un, pw] = who ? USERS[who] : [u, p];
  await page.fill("input:not([type=password])", un); await page.fill("input[type=password]", pw); await page.press("input[type=password]", "Enter"); await page.waitForTimeout(700);
}
const click = (page, sel, text, partial = true) => page.evaluate(([sel, t, part]) => { const n = (s) => s.replace(/\s+/g, " ").trim(); const b = [...document.querySelectorAll(sel)].find((x) => (part ? n(x.innerText).includes(t) : n(x.innerText) === t)); if (b) { b.click(); return true; } return false; }, [sel, text, partial]);
const tab = (page, t) => click(page, "button.tab", t);
const labels = (page) => page.evaluate(() => [...document.querySelectorAll("label")].map((l) => l.innerText.replace(/\s+/g, " ").trim()).filter(Boolean));
const btns = (page) => page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.innerText.replace(/\s+/g, " ").trim()).filter(Boolean));
module.exports = { chromium, serve, session, login, click, tab, labels, btns, makeData, USERS };
