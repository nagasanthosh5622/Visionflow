// Headless check of the app shell + stock workspace with Firebase stubbed and /api unavailable (so labelled fallback data is used).
// Usage: node tests/e2e-app.mjs <outdir>   (needs Playwright)
import pw from "playwright"; const { chromium } = pw;
import http from "http"; import fs from "fs"; import path from "path";
const root = new URL("../public", import.meta.url).pathname, out = process.argv[2] || ".";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".mjs": "text/javascript" };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.startsWith("/stock/")) p = "/stock.html"; if (p === "/") p = "/index.html"; if (!path.extname(p)) p += ".html"; const f = path.join(root, p); if (!fs.existsSync(f) || p.startsWith("/api")) { r.writeHead(404, { "content-type": "text/plain" }); return r.end("nf"); } r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f)); }).listen(0);
const base = `http://localhost:${srv.address().port}`;
const stub = (u) => u.includes("firebase-app") ? `export const initializeApp=()=>({});export const getApps=()=>[];`
  : u.includes("firebase-auth") ? `export const getAuth=()=>({});export const onAuthStateChanged=(a,cb)=>setTimeout(()=>cb({uid:"u1",email:"t@x.in",displayName:"Test User"}),0);export const signOut=async()=>{};`
  : u.includes("firebase-functions") ? `export const getFunctions=()=>({});export const httpsCallable=()=>async()=>({data:{text:"ok"}});`
  : `const M=(window.__mem=window.__mem||{});export const getFirestore=()=>({});export const collection=(db,...p)=>({path:p.join("/")});export const doc=(db,...p)=>({path:p.join("/")});
export const getDocs=async(c)=>({docs:Object.keys(M).filter(k=>k.startsWith(c.path+"/")).map(k=>({id:k.split("/").pop(),data:()=>M[k]}))});export const setDoc=async(d,v)=>{M[d.path]=v};export const deleteDoc=async(d)=>{delete M[d.path]};
export const addDoc=async()=>({});export const query=(c)=>c;export const where=()=>0;export const orderBy=()=>0;export const serverTimestamp=()=>Date.now();`;
const b = await chromium.launch(); const res = {}, errs = [];
const mkpage = async (vp, theme) => { const ctx = await b.newContext({ viewport: vp }); const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push("PAGEERR " + e.message)); pg.on("console", (m) => m.type() === "error" && !/fonts\.|ERR_FAILED|net::|status of 404/.test(m.text()) && errs.push("CONSOLE " + m.text()));
  await pg.route("https://fonts.*/**", (r) => r.fulfill({ body: "", contentType: "text/css" }));
  await pg.route("https://www.gstatic.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: stub(r.request().url()) }));
  await pg.route("https://cdn.jsdelivr.net/**", (r) => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(new URL("./fake-lwc.mjs", import.meta.url), "utf8") }));
  await pg.addInitScript((t) => { try { localStorage.setItem("ol-theme", t); } catch {} }, theme); return pg; };
const steps = process.argv[3] || "all";
{ const pg = await mkpage({ width: 390, height: 844 }, "dark"); await pg.goto(base + "/app"); await pg.waitForSelector(".row", { timeout: 8000 }); await pg.waitForTimeout(800);
  res.m_rows = await pg.locator(".row").count(); res.m_bottomNav = await pg.locator(".bn").isVisible(); res.m_sidebar = await pg.locator(".sb").isVisible(); res.m_hscroll = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  await pg.screenshot({ path: `${out}/app-mobile.png` }); await pg.click("#sbtn"); await pg.fill("#sq", "tata"); await pg.waitForTimeout(200); res.search = await pg.locator(".sr").count(); await pg.screenshot({ path: `${out}/app-search.png` }); await pg.keyboard.press("Escape"); await pg.close(); }
{ const pg = await mkpage({ width: 1440, height: 900 }, "dark"); await pg.goto(base + "/app"); await pg.waitForSelector(".row", { timeout: 8000 }); await pg.waitForTimeout(800);
  res.d_sidebar = await pg.locator(".sb").isVisible(); res.d_bottomNav = await pg.locator(".bn").isVisible(); await pg.screenshot({ path: `${out}/app-desktop.png` });
  for (const h of ["#/lists", "#/orders", "#/account", "#/tool/scan", "#/tool/ai", "#/tool/risk"]) { await pg.evaluate((x) => (location.hash = x), h); await pg.waitForTimeout(350); res["r_" + h] = (await pg.textContent("#view")).trim().slice(0, 40); }
  await pg.close(); }
{ const pg = await mkpage({ width: 1440, height: 900 }, "light"); await pg.goto(base + "/app"); await pg.waitForSelector(".row", { timeout: 8000 }); await pg.waitForTimeout(600); await pg.screenshot({ path: `${out}/app-light.png` }); await pg.close(); }

// ---- Stock workspace ----
for (const [vp, th, tag] of [[{ width: 390, height: 844 }, "dark", "m"], [{ width: 1440, height: 900 }, "light", "d"]]) {
  const pg = await mkpage(vp, th); await pg.goto(base + "/stock/TATAPOWER"); await pg.waitForSelector(".sx-tabs", { timeout: 8000 }); await pg.waitForFunction(() => document.querySelector("#px").textContent.includes("₹"), null, { timeout: 8000 });
  res[tag + "_stock_hscroll"] = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); res[tag + "_title"] = await pg.title();
  const tabs = ["Summary", "Market", "Charts", "Fundamentals", "Order Flow"];
  for (let i = 0; i < 5; i++) { await pg.click(`#tb [data-i="${i}"]`); await pg.waitForTimeout(700); res[`${tag}_tab_${tabs[i]}_len`] = (await pg.textContent("#body")).trim().length; if (tag === "m" || i === 2) await pg.screenshot({ path: `${out}/stock-${tag}-${i}-${th}.png` }); }
  if (tag === "d") { // charts tab detail: v5 series types, panes, indicator add/remove, persistence
    await pg.click('#tb [data-i="2"]'); await pg.waitForTimeout(600);
    res.lwc = await pg.evaluate(() => ({ charts: __lwc.charts, types: [...new Set(__lwc.series.map((s) => s.type))], maxPane: Math.max(...__lwc.series.map((s) => s.pane)) }));
    await pg.click("#fx"); await pg.click('[data-add="rsi"]'); await pg.waitForTimeout(400); await pg.click("#dx");
    res.after_rsi = await pg.evaluate(() => Math.max(...__lwc.series.map((s) => s.pane))); res.persisted = await pg.evaluate(() => JSON.parse(localStorage.getItem("ol:chart:v1")).ind.map((i) => i.name));
    await pg.click("#tf [data-t='1D']"); await pg.waitForTimeout(500); await pg.click("#ty [data-t='ha']"); await pg.waitForTimeout(400);
    await pg.click("#fsb"); res.fs = await pg.evaluate(() => document.querySelector("#box").classList.contains("fs")); await pg.keyboard.press("Escape");
    await pg.click('#tb [data-i="3"]'); await pg.waitForTimeout(500); res.fund_peers = await pg.$$eval("#pp button", (b) => b.map((x) => x.textContent)); res.fund_legend = (await pg.textContent("#body")).includes("Better in comparison");
    await pg.click("#fl"); await pg.waitForTimeout(300); res.following = await pg.textContent("#fl span");
  }
  await pg.close();
}

// ---- Lab hub ----
for (const [vp, th, tag] of [[{ width: 390, height: 844 }, "dark", "m"], [{ width: 1440, height: 900 }, "light", "d"]]) {
  const pg = await mkpage(vp, th); await pg.goto(base + "/lab?sym=TATAPOWER"); await pg.waitForSelector(".sx-tabs", { timeout: 8000 });
  for (const t of ["smart", "sector", "swing", "replay", "research"]) {
    await pg.click(`.sx-tabs [data-t="${t}"]`);
    if (t === "swing") { await pg.click("#go"); await pg.waitForSelector("#out table", { timeout: 20000 }); }
    else await pg.waitForTimeout(t === "sector" ? 2500 : 1200);
    res[`${tag}_lab_${t}`] = (await pg.textContent("#v")).trim().length; res[`${tag}_lab_${t}_hscroll`] = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    if (tag === "m" || t === "swing") await pg.screenshot({ path: `${out}/lab-${tag}-${t}-${th}.png`, fullPage: false });
  }
  if (tag === "d") { await pg.click('.sx-tabs [data-t="smart"]'); await pg.waitForTimeout(800); res.lab_markers = await pg.evaluate(() => __lwc.markers || 0); res.lab_series = await pg.evaluate(() => [...new Set(__lwc.series.map((s) => s.type))]);
    await pg.click('.sx-tabs [data-t="replay"]'); await pg.waitForTimeout(800); await pg.click("#pl"); await pg.waitForTimeout(1200); res.replay_time = await pg.textContent("#tm"); }
  await pg.close();
}
res.errs = errs; console.log(JSON.stringify(res, null, 1)); await b.close(); srv.close();
