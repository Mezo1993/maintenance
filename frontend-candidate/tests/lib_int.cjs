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
  const S = { data, posts, gets, external, errors, faults: null, ctx, page };
  const H = require("/home/claude/maintenance/server-auth-candidate/netlify/functions/lib/handlers.js"), { createStorage } = {};
  const ver = {}; const store = { async get(k) { return { list: JSON.parse(JSON.stringify(data[k] || [])), updatedAt: data[k] === undefined ? null : "v" + (ver[k] || 0) }; },
    async put(k, l, prev) { if (prev && prev !== "v" + (ver[k] || 0)) return false; data[k] = JSON.parse(JSON.stringify(l)); ver[k] = (ver[k] || 0) + 1; return true; } };
  S.clock = { t: opts.now || Date.parse("2026-12-05T10:00:00Z") };
  const ENV = { MAINTENANCE_ENV: "test", SUPABASE_URL: "https://fjmjvehivjcodevqhihe.supabase.co", SUPABASE_SERVICE_KEY: "k".repeat(30), SESSION_SECRET: "t".repeat(40), ALLOWED_ORIGIN: "http://127.0.0.1:8201" };
  S.dataH = H.createDataHandler({ env: ENV, storage: store, now: () => S.clock.t }); S.authH = H.createAuthHandler({ env: ENV, storage: store, now: () => S.clock.t }); S.pushH = H.createPushHandler({ env: ENV, storage: store, now: () => S.clock.t });
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== "127.0.0.1") { external.push(u.href); return route.abort(); }
    if (u.pathname === "/.netlify/functions/data" || u.pathname === "/.netlify/functions/auth" || u.pathname === "/.netlify/functions/push") {
      const req = route.request(), m = req.method(), isAuth = u.pathname.endsWith("/auth");
      const body = req.postData() || undefined;
      const event = { httpMethod: m, headers: req.headers(), queryStringParameters: Object.fromEntries(u.searchParams), body };
      const r = await (isAuth ? S.authH : u.pathname.endsWith("/push") ? S.pushH : S.dataH)(event);
      const key = m === "GET" ? u.searchParams.get("key") : (body ? (JSON.parse(body).key || "") : "");
      (S.log || (S.log = [])).push({ path: isAuth ? "auth" : "data", m, key, status: r.statusCode, n: (() => { try { const j = JSON.parse(r.body); return Array.isArray(j.value) ? j.value.length : undefined; } catch { return undefined; } })(), hasAuth: !!event.headers.authorization });
      return route.fulfill({ status: r.statusCode, headers: { "content-type": "application/json" }, body: r.body });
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
